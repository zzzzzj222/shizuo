use crate::catalog::{key, root_path, text};
use crate::native;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
    time::SystemTime,
};
pub const LIMIT: usize = 32 * 1024 * 1024;
const READ_ERROR: &str = "无法读取本地记录，请检查文件和访问权限。原记录已保留。";
const WRITE_ERROR: &str = "写入失败，请检查本机存储空间和权限";
const EDITED: &str = "本地记录已在其他位置修改。请先复制未保存的文字，再重新打开拾作。";
const SWITCHED: &str = "资料库已切换，请重新打开后再保存";

#[derive(Clone, Default, Serialize, Deserialize)]
struct Selection {
    root: Option<PathBuf>,
    legacy: Option<String>,
}
pub struct Profiles {
    data: PathBuf,
    pub default: PathBuf,
    pub root: PathBuf,
    pub codex: PathBuf,
    legacy: Option<String>,
    legacy_data: Option<String>,
    revision: Option<RecordVersion>,
}
pub fn profile_key(path: &str) -> String {
    key(&native::profile_tag(path))
}
// The 1.2 Mac host and 2.0 use the same record. Detect a restore or a
// concurrent writer before overwriting an external edit with a stale draft.
#[derive(Clone, Copy, PartialEq)]
enum RecordVersion {
    Missing,
    File {
        bytes: u64,
        modified: SystemTime,
        created: Option<SystemTime>,
    },
}
fn version(path: &Path) -> Result<RecordVersion, String> {
    match fs::symlink_metadata(path) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(RecordVersion::Missing),
        Ok(meta) if meta.is_file() && meta.len() < LIMIT as u64 => Ok(RecordVersion::File {
            bytes: meta.len(),
            modified: meta.modified().map_err(|_| READ_ERROR)?,
            created: meta.created().ok(),
        }),
        _ => Err(READ_ERROR.into()),
    }
}
fn load_optional(path: &Path) -> Result<(Option<String>, RecordVersion), String> {
    let before = version(path)?;
    if before == RecordVersion::Missing {
        return Ok((None, before));
    }
    let mut record = String::new();
    fs::File::open(path)
        .and_then(|file| file.take(LIMIT as u64).read_to_string(&mut record))
        .map_err(|_| READ_ERROR)?;
    if record.len() >= LIMIT || before != version(path)? {
        return Err(READ_ERROR.into());
    }
    Ok((Some(record), before))
}
fn string_list(value: &Value) -> bool {
    value
        .as_array()
        .is_some_and(|items| items.iter().all(Value::is_string))
}
fn validate(data: &str) -> Result<(), String> {
    if data.len() >= LIMIT {
        return Err("记录已满，请先复制文字，再整理本库记录".into());
    }
    let parsed: Value = serde_json::from_str(data).map_err(|_| READ_ERROR)?;
    if !parsed.is_object() {
        return Err(READ_ERROR.into());
    }
    for k in ["tray", "recents", "stars"] {
        if parsed.get(k).is_some_and(|v| !string_list(v)) {
            return Err(READ_ERROR.into());
        }
    }
    for k in ["versions", "references", "changes", "note", "covers"] {
        if parsed.get(k).is_some_and(|v| !v.is_object()) {
            return Err(READ_ERROR.into());
        }
    }
    if parsed.get("draft").is_some_and(|v| !v.is_string())
        || parsed.get("planTitle").is_some_and(|v| !v.is_string())
        || parsed.get("plans").is_some_and(|v| !v.is_array())
        || parsed["note"]
            .as_object()
            .is_some_and(|notes| notes.values().any(|v| !v.is_string()))
        || !parsed["previousOrder"].is_null() && !string_list(&parsed["previousOrder"])
    {
        return Err(READ_ERROR.into());
    }
    if let Some(plans) = parsed["plans"].as_array() {
        if plans.iter().any(|p| {
            !string_list(&p["ids"])
                || !p["title"].is_string()
                || p.get("draft").is_some_and(|v| !v.is_string())
        }) {
            return Err(READ_ERROR.into());
        }
    }
    Ok(())
}
fn atomic(path: &Path, bytes: &[u8], expected: Option<RecordVersion>) -> Result<(), String> {
    let parent = path.parent().unwrap();
    let mut dirs = fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        dirs.mode(0o700);
    }
    dirs.recursive(true)
        .create(parent)
        .map_err(|_| WRITE_ERROR)?;
    let mut tmp = tempfile::NamedTempFile::new_in(parent).map_err(|_| WRITE_ERROR)?;
    tmp.write_all(bytes)
        .and_then(|_| tmp.as_file().sync_all())
        .map_err(|_| WRITE_ERROR)?;
    if let Some(expected) = expected {
        if version(path)? != expected {
            return Err(EDITED.into());
        }
    }
    tmp.persist(path).map_err(|_| WRITE_ERROR)?;
    Ok(())
}
impl Profiles {
    pub fn system() -> Result<Self, String> {
        #[cfg(feature = "smoke")]
        {
            let temp =
                PathBuf::from(std::env::var_os("SHIZUO_SMOKE_HOME").ok_or("缺少隔离测试目录")?);
            if !temp.join("fixture.marker").is_file() {
                return Err("测试标记缺失".into());
            }
            Self::new(
                temp.join(if cfg!(target_os = "macos") {
                    "Library/Application Support/local.shizuo.mac"
                } else {
                    "data"
                }),
                temp.join("Documents/Codex"),
                temp.join(".codex"),
                None,
                None,
                None,
            )
        }
        #[cfg(not(feature = "smoke"))]
        {
            let home = dirs::home_dir().ok_or("无法读取主目录")?;
            let id = if cfg!(windows) {
                "local.shizuo.desktop"
            } else {
                "local.shizuo.mac"
            };
            let data = dirs::data_local_dir()
                .ok_or("无法读取本地记录目录")?
                .join(id);
            let docs = if cfg!(windows) {
                dirs::document_dir().unwrap_or_else(|| home.join("Documents"))
            } else {
                home.join("Documents")
            };
            let default = docs.join("Codex");
            let old_root = native::legacy("sourcePath").map(PathBuf::from);
            Self::new(
                data,
                default,
                home.join(".codex"),
                old_root,
                native::legacy("legacyProfile"),
                native::legacy("libraryState"),
            )
        }
    }
    pub fn new(
        data: PathBuf,
        default: PathBuf,
        codex: PathBuf,
        old_root: Option<PathBuf>,
        old_id: Option<String>,
        old_data: Option<String>,
    ) -> Result<Self, String> {
        let chosen = load_optional(&data.join("selection.json"))?
            .0
            .map(|data| serde_json::from_str::<Selection>(&data))
            .transpose()
            .map_err(|_| READ_ERROR)?;
        let default = root_path(&default).unwrap_or(default);
        let (root, legacy) = match chosen {
            Some(s) => (s.root.unwrap_or_else(|| default.clone()), s.legacy),
            None => (old_root.unwrap_or_else(|| default.clone()), old_id),
        };
        if !root.is_absolute() {
            return Err(READ_ERROR.into());
        }
        let root = root_path(&root).unwrap_or(root);
        let legacy = legacy.or_else(|| {
            old_data
                .as_ref()
                .map(|_| profile_key(root.to_str().unwrap_or_default()))
        });
        Ok(Self {
            data,
            default,
            root,
            codex,
            legacy,
            legacy_data: old_data,
            revision: None,
        })
    }
    fn path(&self, id: &str) -> PathBuf {
        self.data.join("Libraries").join(format!("{id}.json"))
    }
    pub fn load(&mut self) -> Result<Value, String> {
        let (profile, revision) = self.read(&self.root)?;
        self.revision = Some(revision);
        Ok(profile)
    }
    fn read(&self, dir: &Path) -> Result<(Value, RecordVersion), String> {
        let path = text(dir)?;
        let id = profile_key(path);
        let (stored, revision) = load_optional(&self.path(&id))?;
        let prefs = stored
            .as_deref()
            .or_else(|| {
                self.legacy_data
                    .as_deref()
                    .filter(|_| self.legacy.as_ref() == Some(&id))
            })
            .unwrap_or("{}");
        validate(prefs)?;
        Ok((
            json!({"path":path,"profile":id,"prefs":prefs,"limit":LIMIT,"isDefault":dir==self.default,
            "platform":std::env::consts::OS,"version":env!("CARGO_PKG_VERSION")}),
            revision,
        ))
    }
    pub fn select(&mut self, dir: PathBuf) -> Result<Value, String> {
        let dir = root_path(&dir)?;
        let (value, revision) = self.read(&dir)?;
        if dir == self.root && self.revision.is_some_and(|active| active != revision) {
            return Err(EDITED.into());
        }
        let selection = Selection {
            root: (dir != self.default).then(|| dir.clone()),
            legacy: self.legacy.clone(),
        };
        let bytes = serde_json::to_vec(&selection).map_err(|_| WRITE_ERROR)?;
        atomic(&self.data.join("selection.json"), &bytes, None)?;
        self.revision = Some(revision);
        self.root = dir;
        Ok(value)
    }
    pub fn save(&mut self, id: &str, data: &str) -> Result<(), String> {
        if profile_key(text(&self.root)?) != id {
            return Err(SWITCHED.into());
        }
        validate(data)?;
        let path = self.path(id);
        let expected = self.revision.ok_or(READ_ERROR)?;
        atomic(&path, data.as_bytes(), Some(expected))?;
        self.revision = Some(version(&path)?);
        Ok(())
    }
}
