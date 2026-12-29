//! The same inventory and matching rules on both systems. File contents are
//! read on demand. Session matching uses only the index and the first JSON line.
use crate::native::{self, Info};
use chrono::{DateTime, Local};
use regex::Regex;
use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::{BufRead, BufReader, Read},
    path::{Path, PathBuf},
    sync::LazyLock,
};

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Item {
    pub id: String,
    pub path: String,
    pub identity: Option<String>,
    pub name: String,
    pub project: String,
    pub title: String,
    pub page: String,
    pub day: String,
    pub thread: String,
    pub modified: f64,
    pub bytes: u64,
    pub ext: String,
    pub kind: &'static str,
    pub folder: bool,
    #[serde(skip)]
    pub local: bool,
}
pub fn key(text: &str) -> String {
    use std::fmt::Write;
    let mut hex = String::with_capacity(64);
    for byte in Sha256::digest(text.as_bytes()) {
        write!(hex, "{byte:02x}").unwrap();
    }
    hex
}
pub fn text(path: &Path) -> Result<&str, String> {
    path.to_str().ok_or_else(|| "路径包含无法显示的字符".into())
}
pub fn root_path(path: &Path) -> Result<PathBuf, String> {
    let absolute = dunce::canonicalize(path).map_err(|_| "无法访问所选文件夹，请重新选择")?;
    if !absolute.is_dir() || !absolute.is_absolute() {
        return Err("请选择一个本地文件夹".into());
    }
    text(&absolute)?;
    Ok(absolute)
}

static SENSITIVE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
    r"(?i)(^|[._ -])(id_(rsa|dsa|ecdsa|ed25519)|passwords?|passwds?|credentials?|secrets?|tokens?|auth|cookies?|keychains?|wallets?|private[_ -]?keys?|api[_ -]?keys?|access[_ -]?keys?|env|models_cache|session_index|rollout)([._ -]|$)|密码|密钥|私钥|口令|凭据|令牌|助记词|\.(pem|key|pfx|p12|kdbx?|keystore|jks|gpg|ovpn|mobileprovision|sqlite3?|db|log|jsonl|lnk|url|website|scf|search-ms|library-ms)$"
).unwrap()
});
static DATE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$").unwrap());
fn name(path: &Path) -> &str {
    path.file_name().and_then(|p| p.to_str()).unwrap_or("")
}
fn eligible(path: &Path) -> bool {
    let n = name(path).to_lowercase();
    !(n.is_empty()
        || n.starts_with('.')
        || n.starts_with("拾作")
        || n.starts_with("shizuo-")
        || n.starts_with("~$")
        || n.ends_with('~')
        || n.ends_with(".app")
        || matches!(
            n.as_str(),
            "node_modules" | "vendor" | "__pycache__" | "thumbs.db" | "desktop.ini" | "shizuo.exe"
        )
        || SENSITIVE.is_match(&n))
}
fn plain(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // Hidden, system and reparse points (including junctions).
        if meta.file_attributes() & (2 | 4 | 0x400) != 0 {
            return false;
        }
    }
    !meta.is_symlink() && (meta.is_file() || meta.is_dir())
}
fn directory(path: &Path) -> bool {
    !name(path).starts_with('.')
        && fs::symlink_metadata(path).is_ok_and(|m| plain(&m) && m.is_dir())
}
fn entries(path: &Path) -> std::io::Result<Vec<PathBuf>> {
    let mut result = fs::read_dir(path)?
        .flatten()
        .map(|e| e.path())
        .collect::<Vec<_>>();
    result.sort_unstable();
    Ok(result)
}
pub fn kind(ext: &str) -> &'static str {
    match ext {
        "jpg" | "jpeg" | "jfif" | "png" | "svg" | "webp" | "heif" | "heic" | "avif" | "gif"
        | "bmp" | "ico" | "tiff" | "tif" | "dng" | "apng" => "image",
        "mp4" | "mov" | "mkv" | "webm" | "avi" | "mpg" | "mpeg" | "m4v" | "flv" => "video",
        "html" | "htm" | "xhtml" => "web",
        "blend" | "glb" | "gltf" | "usdz" | "obj" | "fbx" | "3ds" | "stl" | "sketch" | "fig"
        | "psd" | "ai" | "aep" | "prproj" | "indd" | "eps" | "xcf" => "design",
        "pdf" | "doc" | "docx" | "md" | "markdown" | "txt" | "rtf" | "odt" | "pages" | "xls"
        | "xlsx" | "ods" | "numbers" | "csv" | "ppt" | "pptx" | "keynote" | "epub" => "doc",
        "mp3" | "wav" | "m4a" | "aac" | "flac" | "aiff" | "ogg" | "opus" => "audio",
        "js" | "ts" | "css" | "jsx" | "tsx" | "vue" | "svelte" | "rs" | "py" | "rb" | "php"
        | "lua" | "java" | "kt" | "swift" | "go" | "c" | "h" | "cpp" | "cs" | "sh" | "zsh"
        | "ps1" | "command" | "json" | "yaml" | "yml" | "toml" | "xml" | "patch" | "diff"
        | "ipynb" => "code",
        "zip" | "7z" | "rar" | "gz" | "bz2" | "xz" | "tgz" | "tar" | "dmg" | "iso" => "archive",
        _ => "other",
    }
}
fn extension(path: &Path) -> String {
    path.extension()
        .and_then(|p| p.to_str())
        .unwrap_or("")
        .to_lowercase()
}

pub fn current(item: &Item, root: &Path) -> bool {
    let path = Path::new(&item.path);
    let Ok(relative) = path.strip_prefix(root) else {
        return false;
    };
    let mut part = root.to_owned();
    if !fs::symlink_metadata(&part).is_ok_and(|m| plain(&m) && m.is_dir()) {
        return false;
    }
    for c in relative.components() {
        if !matches!(c, std::path::Component::Normal(_)) {
            return false;
        }
        part.push(c);
        if !fs::symlink_metadata(&part).is_ok_and(|m| plain(&m)) {
            return false;
        }
    }
    if dunce::canonicalize(root).as_deref().ok() != Some(root) {
        return false;
    }
    native::info(path, &native::profile_tag(root.to_str().unwrap_or(""))).is_some_and(|m| {
        m.folder == item.folder
            && m.modified == item.modified
            && m.bytes == item.bytes
            && m.identity == item.identity
            && m.local == item.local
    })
}

pub fn prefix(path: &Path, limit: u64) -> std::io::Result<Vec<u8>> {
    let mut out = vec![];
    fs::File::open(path)?.take(limit).read_to_end(&mut out)?;
    Ok(out)
}
fn page_title(path: &Path) -> Option<String> {
    static TITLE: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?is)<title(?:\s+[^>]*)?>([^<>]{1,256})</title\s*>").unwrap()
    });
    let data = prefix(path, 24_576).ok()?;
    let s = String::from_utf8_lossy(&data);
    let t = TITLE
        .captures(&s)?
        .get(1)?
        .as_str()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .replace("&amp;", "&")
        .replace("&quot;", "\"");
    (!t.is_empty()
        && t.chars().count() <= 55
        && !matches!(t.to_lowercase().as_str(), "document" | "untitled" | "index"))
    .then_some(t)
}
fn descriptive(files: &[(PathBuf, Info)]) -> String {
    static NUMBER: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^[0-9]+[-_ ]+").unwrap());
    let stems = files
        .iter()
        .map(|(p, _)| NUMBER.replace(p.file_stem().and_then(|v| v.to_str()).unwrap_or(""), ""))
        .collect::<Vec<_>>();
    if stems.iter().all(|s| s == &stems[0]) {
        return stems[0].replace(['-', '_'], " ");
    }
    let heads = stems
        .iter()
        .filter_map(|s| s.split(['-', '_', ' ']).find(|s| !s.is_empty()))
        .collect::<Vec<_>>();
    let mut counts = HashMap::new();
    for h in &heads {
        *counts.entry(h).or_insert(0usize) += 1;
    }
    if let Some(h) = heads
        .iter()
        .find(|h| h.chars().count() >= 3 && counts[h] * 2 >= stems.len())
    {
        return h.to_string();
    }
    stems.into_iter().take(3).collect::<Vec<_>>().join(" · ")
}
fn files_in(paths: Vec<PathBuf>, root: &str) -> Vec<(PathBuf, Info)> {
    paths
        .into_iter()
        .filter(|p| eligible(p) && p.to_str().is_some())
        .filter_map(|p| native::info(&p, root).map(|info| (p, info)))
        .collect()
}
struct Group {
    dir: PathBuf,
    day: String,
    files: Vec<(PathBuf, Info)>,
}
pub fn scan(root: &Path, default: bool, scope: &str, codex: &Path) -> Result<Vec<Item>, String> {
    let tag = &native::profile_tag(text(root)?);
    let bad = "无法读取资料库，请在设置中选择一个可访问的文件夹";
    if root_path(root)? != root {
        return Err(bad.into());
    }
    let children = entries(root).map_err(|_| bad)?;
    let mut groups = Vec::new();
    let mut structural = HashSet::new();
    if default || scope != "top" {
        for date in children
            .iter()
            .filter(|p| DATE.is_match(name(p)) && directory(p))
        {
            for dir in entries(date)
                .unwrap_or_default()
                .into_iter()
                .filter(|p| directory(p))
            {
                let out = dir.join("outputs");
                if !directory(&out) {
                    continue;
                }
                structural.insert(date);
                let files = files_in(entries(&out).unwrap_or_default(), tag);
                if !files.is_empty() {
                    groups.push(Group {
                        dir,
                        day: name(date).to_owned(),
                        files,
                    });
                }
            }
        }
    }
    if !default && scope != "outputs" {
        let paths = children
            .iter()
            .filter(|p| !structural.contains(p))
            .cloned()
            .collect();
        let files = files_in(paths, tag);
        if !files.is_empty() {
            groups.push(Group {
                dir: root.to_owned(),
                day: String::new(),
                files,
            });
        }
    }
    let sessions = if default && !groups.is_empty() {
        sessions(codex, &groups)
    } else {
        HashMap::new()
    };
    let mut result = Vec::new();
    for group in groups {
        let mut files = group.files;
        let mut pages = HashMap::new();
        for (p, v) in &files {
            if !v.folder && v.local && kind(&extension(p)) == "web" {
                if let Some(s) = page_title(p) {
                    pages.insert(p.clone(), s);
                }
            }
        }
        let (thread, title) = sessions.get(&group.dir).cloned().unwrap_or_default();
        let project = name(&group.dir).to_owned();
        let title = if !title.is_empty() {
            title
        } else if group.day.is_empty() {
            project.clone()
        } else if pages.len() == 1 {
            pages.values().next().unwrap().clone()
        } else {
            descriptive(&files)
        };
        if default {
            let mut extra = vec![];
            for (folder, meta) in &files {
                if !meta.folder {
                    continue;
                }
                let Ok(list) = entries(folder) else { continue };
                if list.iter().all(|p| {
                    name(p).starts_with('.')
                        || (matches!(kind(&extension(p)), "image" | "video")
                            && fs::symlink_metadata(p).is_ok_and(|m| plain(&m) && m.is_file()))
                }) {
                    extra.extend(files_in(list, tag));
                }
            }
            files.extend(extra);
        }
        for (path, meta) in files {
            let ext = if meta.folder {
                String::new()
            } else {
                extension(&path)
            };
            let day = if group.day.is_empty() {
                DateTime::from_timestamp(meta.modified.floor() as i64, 0)
                    .unwrap_or_default()
                    .with_timezone(&Local)
                    .format("%F")
                    .to_string()
            } else {
                group.day.clone()
            };
            let file = text(&path)?.to_owned();
            result.push(Item {
                id: key(&file),
                name: name(&path).to_owned(),
                path: file,
                identity: meta.identity,
                title: title.clone(),
                project: project.clone(),
                page: pages.remove(&path).unwrap_or_default(),
                thread: thread.clone(),
                day,
                modified: meta.modified,
                bytes: meta.bytes,
                kind: if meta.folder { "folder" } else { kind(&ext) },
                ext,
                folder: meta.folder,
                local: meta.local,
            });
        }
    }
    result.sort_by(|a, b| {
        b.modified
            .total_cmp(&a.modified)
            .then_with(|| a.path.cmp(&b.path))
    });
    Ok(result)
}

fn session_path(p: &Path, id: &str) -> Option<PathBuf> {
    if !fs::symlink_metadata(p).is_ok_and(|m| plain(&m) && m.is_file()) {
        return None;
    }
    let reader = BufReader::new(fs::File::open(p).ok()?.take(131_072));
    let first = reader.split(b'\n').next()?.ok()?;
    let data: Value = serde_json::from_slice(&first).ok()?;
    let body = &data["payload"];
    if data["type"] != "session_meta" || body["id"] != id || body["source"].as_str()? == "subagent"
    {
        return None;
    }
    let cwd = Path::new(body["cwd"].as_str()?);
    cwd.is_absolute().then(|| dunce::simplified(cwd).to_owned())
}
fn sessions(codex: &Path, groups: &[Group]) -> HashMap<PathBuf, (String, String)> {
    let mut titles = HashMap::new();
    let index = codex.join("session_index.jsonl");
    if fs::symlink_metadata(&index).is_ok_and(|m| plain(&m) && m.is_file() && m.len() <= 16_777_216)
    {
        if let Ok(bytes) = prefix(&index, 16_777_216) {
            for row in bytes.split(|&c| c == b'\n') {
                let Ok(v) = serde_json::from_slice::<Value>(row) else {
                    continue;
                };
                if let (Some(id), Some(t)) = (v["id"].as_str(), v["thread_name"].as_str()) {
                    if !t.trim().is_empty() {
                        titles.insert(id.to_owned(), t.trim().to_owned());
                    }
                }
            }
        }
    }
    let mut dirs = groups
        .iter()
        .map(|g| codex.join("sessions").join(g.day.replace('-', "/")))
        .collect::<HashSet<_>>();
    dirs.insert(codex.join("archived_sessions"));
    let mut by_dir: HashMap<PathBuf, HashSet<String>> = HashMap::new();
    for d in dirs {
        if !directory(&d) || dunce::canonicalize(&d).ok().as_ref() != Some(&d) {
            continue;
        }
        for p in entries(&d).unwrap_or_default() {
            if !name(&p).starts_with("rollout-") || extension(&p) != "jsonl" {
                continue;
            }
            let Some(stem) = p.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            let Some(id) = stem.get(stem.len().saturating_sub(36)..) else {
                continue;
            };
            if uuid::Uuid::parse_str(id).is_err() {
                continue;
            }
            if let Some(dir) = session_path(&p, id) {
                by_dir.entry(dir).or_default().insert(id.to_owned());
            }
        }
    }
    by_dir
        .into_iter()
        .filter_map(|(dir, ids)| {
            if ids.len() != 1 {
                return None;
            }
            let id = ids.into_iter().next()?;
            let title = titles.remove(&id).unwrap_or_default();
            Some((dir, (id, title)))
        })
        .collect()
}
