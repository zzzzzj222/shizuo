use crate::catalog::{key, root_path, text};
use crate::native;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
};
pub const LIMIT: usize = 32 * 1024 * 1024;
const READ_ERROR: &str = "无法读取本地记录，请检查文件和访问权限。原记录已保留。";
const WRITE_ERROR: &str = "写入失败，请检查本机存储空间和权限";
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
}
pub fn profile_key(path: &str) -> String {
    key(&native::profile_tag(path))
}
fn load_optional(path: &Path) -> Result<Option<String>, String> {
    match fs::symlink_metadata(path) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Ok(meta) if meta.is_file() && meta.len() < LIMIT as u64 => fs::read_to_string(path)
            .map(Some)
            .map_err(|_| READ_ERROR.to_owned()),
        _ => Err(READ_ERROR.into()),
    }
}
fn validate(data: &str) -> Result<(), String> {
    if data.len() >= LIMIT {
        return Err("记录已满，请先复制文字，再整理本库记录".into());
    }
    let parsed: Value = serde_json::from_str(data).map_err(|_| READ_ERROR)?;
    if !parsed.is_object() {
        return Err(READ_ERROR.into());
    }
    for k in ["tray", "recents", "stars", "plans"] {
        if parsed.get(k).is_some_and(|v| !v.is_array()) {
            return Err(READ_ERROR.into());
        }
    }
    for k in ["versions", "references", "changes", "note", "covers"] {
        if parsed.get(k).is_some_and(|v| !v.is_object()) {
            return Err(READ_ERROR.into());
        }
    }
    if parsed.get("draft").is_some_and(|v| !v.is_string()) {
        return Err(READ_ERROR.into());
    }
    if let Some(plans) = parsed["plans"].as_array() {
        if plans
            .iter()
            .any(|p| !p["ids"].is_array() || !p["title"].is_string())
        {
            return Err(READ_ERROR.into());
        }
    }
    Ok(())
}
fn atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let parent = path.parent().unwrap();
    let mut dirs = fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        dirs.mode(0o700);
    }
    dirs.recursive(true).create(parent)?;
    let mut tmp = tempfile::NamedTempFile::new_in(parent)?;
    tmp.write_all(bytes)?;
    tmp.as_file().sync_all()?;
    tmp.persist(path).map_err(|e| e.error)?;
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
        })
    }
    fn path(&self, id: &str) -> PathBuf {
        self.data.join("Libraries").join(format!("{id}.json"))
    }
    pub fn load(&self, dir: &Path) -> Result<Value, String> {
        let path = text(dir)?;
        let id = profile_key(path);
        let stored = load_optional(&self.path(&id))?;
        let prefs = stored
            .as_deref()
            .or_else(|| {
                self.legacy_data
                    .as_deref()
                    .filter(|_| self.legacy.as_ref() == Some(&id))
            })
            .unwrap_or("{}");
        validate(prefs)?;
        Ok(
            json!({"path":path,"profile":id,"prefs":prefs,"limit":LIMIT,"isDefault":dir==self.default,
            "platform":std::env::consts::OS,"version":env!("CARGO_PKG_VERSION")}),
        )
    }
    pub fn select(&mut self, dir: PathBuf) -> Result<Value, String> {
        let dir = root_path(&dir)?;
        let value = self.load(&dir)?;
        let selection = Selection {
            root: (dir != self.default).then(|| dir.clone()),
            legacy: self.legacy.clone(),
        };
        let bytes = serde_json::to_vec(&selection).map_err(|_| WRITE_ERROR)?;
        atomic(&self.data.join("selection.json"), &bytes).map_err(|_| WRITE_ERROR)?;
        self.root = dir;
        Ok(value)
    }
    pub fn save(&self, id: &str, data: &str) -> Result<(), String> {
        if profile_key(text(&self.root)?) != id {
            return Err(SWITCHED.into());
        }
        validate(data)?;
        let path = self.path(id);
        // Never replace corrupted or unreadable data on startup.
        if !path.exists() && path.is_symlink() {
            return Err(READ_ERROR.into());
        }
        atomic(&path, data.as_bytes()).map_err(|_| WRITE_ERROR.into())
    }
}
