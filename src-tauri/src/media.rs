use crate::{
    catalog::{prefix, Item},
    native,
};
use base64::{engine::general_purpose::STANDARD, Engine};
use regex::Regex;
use resvg::{tiny_skia, usvg};
use serde_json::{json, Value};
use std::{
    path::Path,
    sync::{Arc, LazyLock},
};

pub fn data_uri(mime: &str, data: &[u8]) -> String {
    format!("data:{mime};base64,{}", STANDARD.encode(data))
}

// Convert static vector artwork to pixels before it crosses the webview
// boundary. Neither HTML nor referenced images are ever loaded into a page.
fn vector(path: &Path, web: bool, edge: u32) -> Option<String> {
    let max = if web { 1_048_576 } else { 4_000_000 };
    let bytes = prefix(path, max + 1).ok()?;
    if bytes.len() > max as usize {
        return None;
    }
    let text = std::str::from_utf8(&bytes).ok()?;
    let svg = if web {
        let start = text.find("<svg")?;
        let end = text[start..].find("</svg>")? + start + 6;
        &text[start..end]
    } else {
        text
    };
    static BLOCKED: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?i)<!entity|<!doctype|<(?:script|foreignObject|image|style|filter|feImage|iframe)\b|@import").unwrap()
    });
    if BLOCKED.is_match(svg) {
        return None;
    }
    static FONTS: LazyLock<Arc<usvg::fontdb::Database>> = LazyLock::new(|| {
        let mut db = usvg::fontdb::Database::new();
        db.load_system_fonts();
        Arc::new(db)
    });
    let mut opt = usvg::Options {
        image_href_resolver: usvg::ImageHrefResolver {
            resolve_data: Box::new(|_, _, _| None),
            resolve_string: Box::new(|_, _| None),
        },
        ..Default::default()
    };
    if svg.contains("<text") {
        opt.fontdb = FONTS.clone();
    }
    let tree = usvg::Tree::from_str(svg, &opt).ok()?;
    let size = tree.size();
    let scale = (edge as f32) / size.width().max(size.height());
    if !(0.000_001..=100_000.).contains(&scale) {
        return None;
    }
    let mut map = tiny_skia::Pixmap::new(
        (size.width() * scale).round().max(1.) as u32,
        (size.height() * scale).round().max(1.) as u32,
    )?;
    resvg::render(
        &tree,
        tiny_skia::Transform::from_scale(scale, scale),
        &mut map.as_mut(),
    );
    if !map.data().as_chunks::<4>().0.iter().any(|p| p[3] > 0) {
        return None;
    }
    Some(data_uri("image/png", &map.encode_png().ok()?))
}
pub fn thumbnail(item: &Item, large: bool) -> Option<String> {
    if item.folder || !item.local || item.bytes == 0 {
        return None;
    }
    let path = Path::new(&item.path);
    let edge = if large { 1900 } else { 680 };
    match (item.kind, item.ext.as_str()) {
        ("web", _) | (_, "svg") => vector(path, item.kind == "web", edge),
        ("image" | "video", _) | (_, "pdf" | "psd") => native::preview(path, edge),
        _ => None,
    }
}
pub fn status(s: &str) -> Value {
    json!({"status":s,"text":""})
}
pub fn excerpt(item: &Item) -> Value {
    if !item.local || !matches!(item.kind, "doc" | "code") {
        return status("unsupported");
    }
    let Ok(data) = prefix(Path::new(&item.path), 65537) else {
        return status("failed");
    };
    if data.contains(&0) {
        return status("unsupported");
    }
    let cut = data.len() > 65536;
    let part = &data[..65536.min(data.len())];
    let text = match std::str::from_utf8(part) {
        Ok(t) => t,
        Err(e) if cut && e.error_len().is_none() => {
            std::str::from_utf8(&part[..e.valid_up_to()]).unwrap()
        }
        _ => return status("unsupported"),
    };
    json!({"status":if cut{"cut"}else if text.is_empty(){"empty"}else{"ok"},"text":text,"cut":cut})
}
pub fn read(item: &Item) -> Value {
    if !item.local {
        return status("failed");
    }
    if matches!(item.ext.as_str(), "md" | "markdown" | "csv" | "txt") {
        return excerpt(item);
    }
    if item.bytes > 96 * 1024 * 1024
        || item.ext == "svg"
        || !(item.kind == "image" || item.ext == "pdf")
    {
        return status("unsupported");
    }
    if item.bytes == 0 {
        return status("empty");
    }
    native::read(Path::new(&item.path)).unwrap_or_else(|| status("failed"))
}
