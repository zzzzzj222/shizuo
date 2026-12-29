//! The same inventory and matching rules on both systems. File contents are
//! read on demand. Session matching uses only the index and the first JSON line.
use crate::native::{self, Info};
use chrono::{DateTime, Local};
use regex::Regex;
use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeSet, HashMap, HashSet},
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
    #[serde(skip)]
    named_thread: bool,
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
// Only the application's own archives are reserved. A title is not an installer.
static DISTRIBUTION: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
    r"^(?:拾作源码(?:\.zip)?|拾作-[0-9]+\.[0-9]+(?:\.[0-9]+)?-(?:验收|复评)(?:\.zip)?|(?:拾作|shizuo)(?:-v?[0-9]+\.[0-9]+(?:\.[0-9]+)?)?-(?:windows-x64(?:-setup\.exe|\.msi|\.zip)|macos-arm64\.zip)|拾作_[0-9]+\.[0-9]+\.[0-9]+_x64(?:-setup\.exe|(?:_[a-z-]+)?\.msi))$"
).unwrap()
});
fn eligible(path: &Path) -> bool {
    let n = name(path).to_lowercase();
    !(n.is_empty()
        || n.starts_with('.')
        || DISTRIBUTION.is_match(&n)
        || n.ends_with(".shizuo")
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
struct Group {
    dir: PathBuf,
    day: String,
    files: Vec<(PathBuf, Info)>,
}
#[derive(Default)]
pub struct Inventory {
    pub items: Vec<Item>,
    pub unreadable: BTreeSet<PathBuf>,
}
impl Inventory {
    fn list(&mut self, dir: &Path) -> Vec<PathBuf> {
        let mut result = Vec::new();
        match fs::read_dir(dir) {
            Ok(entries) => {
                for entry in entries {
                    match entry {
                        Ok(e) => result.push(e.path()),
                        Err(_) => {
                            self.unreadable.insert(dir.to_owned());
                        }
                    }
                }
            }
            Err(_) => {
                self.unreadable.insert(dir.to_owned());
            }
        }
        result.sort_unstable();
        result
    }
    fn directory(&mut self, dir: &Path) -> bool {
        if name(dir).starts_with('.') {
            return false;
        }
        match fs::symlink_metadata(dir) {
            Ok(meta) => plain(&meta) && meta.is_dir(),
            Err(err) => {
                if err.kind() != std::io::ErrorKind::NotFound {
                    self.unreadable.insert(dir.to_owned());
                }
                false
            }
        }
    }
    fn files_in(&mut self, paths: Vec<PathBuf>, tag: &str) -> Vec<(PathBuf, Info)> {
        let mut files = Vec::new();
        for path in paths
            .into_iter()
            .filter(|p| eligible(p) && p.to_str().is_some())
        {
            if let Some(info) = native::info(&path, tag) {
                files.push((path, info));
            } else if fs::symlink_metadata(&path)
                .is_err_and(|e| e.kind() != std::io::ErrorKind::NotFound)
            {
                // Listing a directory and reading its entries require distinct
                // permissions. Excluded packages and links are not errors.
                if let Some(parent) = path.parent() {
                    self.unreadable.insert(parent.to_owned());
                }
            }
        }
        files
    }
    fn collect(
        &mut self,
        dir: &Path,
        day: &str,
        paths: Vec<PathBuf>,
        tag: &str,
        groups: &mut Vec<Group>,
    ) {
        let files = self.files_in(paths, tag);
        if !files.is_empty() {
            groups.push(Group {
                dir: dir.to_owned(),
                day: day.to_owned(),
                files,
            });
        }
    }
}

pub fn check_root(root: &Path) -> Result<(), String> {
    if root_path(root)? != root || fs::read_dir(root).is_err() {
        return Err("无法读取资料库，请在设置中选择一个可访问的文件夹".into());
    }
    Ok(())
}

#[cfg(test)]
pub fn scan(root: &Path, default: bool, scope: &str, codex: &Path) -> Result<Vec<Item>, String> {
    Ok(inventory(root, default, scope, codex)?.items)
}

pub fn inventory(
    root: &Path,
    default: bool,
    scope: &str,
    codex: &Path,
) -> Result<Inventory, String> {
    check_root(root)?;
    let tag = &native::profile_tag(text(root)?);
    let mut inventory = Inventory::default();
    let children = inventory.list(root);
    if inventory.unreadable.contains(root) && children.is_empty() {
        return Err("无法读取资料库，请在设置中选择一个可访问的文件夹".into());
    }
    let mut groups = Vec::new();
    let mut structural = HashSet::new();
    if default || scope != "top" {
        for date in children.iter().filter(|p| DATE.is_match(name(p))) {
            if !inventory.directory(date) {
                continue;
            }
            for dir in inventory.list(date) {
                if !inventory.directory(&dir) {
                    continue;
                }
                let out = dir.join("outputs");
                if inventory.directory(&out) {
                    structural.insert(date);
                    let paths = inventory.list(&out);
                    inventory.collect(&dir, name(date), paths, tag, &mut groups);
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
        inventory.collect(root, "", paths, tag, &mut groups);
    }
    let links = if default && !groups.is_empty() {
        sessions(codex, &groups)
    } else {
        HashMap::new()
    };
    assemble(groups, links, default, tag, &mut inventory)?;
    Ok(inventory)
}

// In the default library, project workspaces and tool caches are out of scope.
pub fn relevant(relative: &Path) -> bool {
    let mut parts = relative.iter();
    let Some(first) = parts.next() else {
        return true;
    };
    if !DATE.is_match(&first.to_string_lossy()) {
        return false;
    }
    if parts
        .next()
        .is_some_and(|p| p.to_string_lossy().starts_with('.'))
    {
        return false;
    }
    parts
        .next()
        .is_none_or(|p| p.eq_ignore_ascii_case("outputs"))
}

/// Rescan an affected task together: its cover, HTML title and media albums
/// depend on its siblings. An ordinary folder only needs its changed entries.
/// A structural rename, unfamiliar path or large burst requests a full pass.
pub fn update(
    root: &Path,
    default: bool,
    scope: &str,
    codex: &Path,
    old: &[Item],
    paths: &HashSet<PathBuf>,
) -> Result<Option<Inventory>, String> {
    let mut projects = HashSet::new();
    let mut direct = HashSet::new();
    for path in paths {
        let Ok(rel) = path.strip_prefix(root) else {
            return Ok(None);
        };
        if rel
            .components()
            .any(|c| !matches!(c, std::path::Component::Normal(_)))
        {
            return Ok(None);
        }
        let mut parts = rel.iter();
        let Some(first) = parts.next() else {
            return Ok(None);
        };
        let day = root.join(first);
        if (default || scope != "top") && DATE.is_match(name(&day)) {
            let Some(project) = parts.next() else {
                return Ok(None);
            };
            if project.to_string_lossy().starts_with('.') {
                continue;
            }
            let Some(part) = parts.next() else {
                return Ok(None);
            };
            if !part.eq_ignore_ascii_case("outputs") {
                continue;
            }
            if !default && parts.next().is_none() {
                return Ok(None);
            }
            projects.insert(day.join(project));
        } else if !default && scope != "outputs" {
            direct.insert(day);
        }
    }
    if projects.len() > 64 || direct.len() > 256 {
        return Ok(None);
    }
    let tag = &native::profile_tag(text(root)?);
    let mut inventory = Inventory::default();
    let mut retained_links = HashMap::new();
    let mut known = HashSet::new();
    for f in old {
        let path = Path::new(&f.path);
        if direct.contains(path) {
            continue;
        }
        if !projects.is_empty() {
            if let Some(project) = path.ancestors().take(4).find(|p| projects.contains(*p)) {
                if known.insert(project.to_path_buf()) && !f.thread.is_empty() {
                    retained_links.insert(
                        project.to_path_buf(),
                        (
                            f.thread.clone(),
                            if f.named_thread {
                                f.title.clone()
                            } else {
                                String::new()
                            },
                        ),
                    );
                }
                continue;
            }
        }
        inventory.items.push(f.clone());
    }
    let mut groups = vec![];
    for dir in projects {
        let Some(date) = dir.parent() else {
            return Ok(None);
        };
        let out = dir.join("outputs");
        if !inventory.directory(date) || !inventory.directory(&dir) || !inventory.directory(&out) {
            return Ok(None);
        }
        let paths = inventory.list(&out);
        inventory.collect(&dir, name(date), paths, tag, &mut groups);
    }
    if groups.iter().any(|g| !known.contains(&g.dir)) {
        if default {
            retained_links = sessions(codex, &groups);
        } else if scope != "outputs" {
            // The first task in an ordinary date-named folder changes whether
            // the folder itself belongs in the top-level view.
            return Ok(None);
        }
    }
    if !direct.is_empty() {
        // Fall back to full enumeration on unexpected casing or indirection.
        let mut actual = Vec::new();
        for path in direct {
            match fs::symlink_metadata(&path) {
                Ok(info) if plain(&info) => {
                    if dunce::canonicalize(&path).ok().as_ref() != Some(&path) {
                        return Ok(None);
                    }
                    actual.push(path)
                }
                Ok(_) => (),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
                Err(_) => return Ok(None),
            }
        }
        inventory.collect(root, "", actual, tag, &mut groups);
    }
    assemble(groups, retained_links, default, tag, &mut inventory)?;
    Ok(Some(inventory))
}

fn assemble(
    groups: Vec<Group>,
    sessions: HashMap<PathBuf, (String, String)>,
    default: bool,
    tag: &str,
    inventory: &mut Inventory,
) -> Result<(), String> {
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
        let named_thread = !title.is_empty();
        let title = if named_thread {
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
                if !directory(folder) {
                    continue;
                }
                let list = inventory.list(folder);
                if list.iter().all(|p| {
                    name(p).starts_with('.')
                        || (matches!(kind(&extension(p)), "image" | "video")
                            && fs::symlink_metadata(p).is_ok_and(|m| plain(&m) && m.is_file()))
                }) {
                    extra.extend(inventory.files_in(list, tag));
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
            inventory.items.push(Item {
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
                named_thread,
            });
        }
    }
    inventory.items.sort_by(|a, b| {
        b.modified
            .total_cmp(&a.modified)
            .then_with(|| a.path.cmp(&b.path))
    });
    Ok(())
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
