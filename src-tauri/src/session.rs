use crate::{
    catalog::{self, Item},
    media, native,
    profiles::Profiles,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex, MutexGuard,
    },
};

const CHANGED: &str = "文件已变动，已保留剪贴板，请核对后再复制";
const SWITCHED: &str = "资料库已变动，请刷新后再试";
#[derive(Default, Deserialize)]
#[serde(default)]
pub struct Request {
    pub op: String,
    pub id: String,
    pub ids: Vec<String>,
    pub text: String,
    pub data: String,
    pub profile: String,
    pub revision: String,
    pub scope: String,
    pub large: bool,
    pub reset: bool,
}
struct Snapshot {
    revision: String,
    items: Vec<Item>,
    by_id: HashMap<String, usize>,
}
impl Snapshot {
    fn get(&self, id: &str) -> Option<&Item> {
        self.items.get(*self.by_id.get(id)?)
    }
}
struct Book {
    profiles: Profiles,
    snapshot: Option<Arc<Snapshot>>,
    generation: u64,
}
pub struct Session {
    book: Mutex<Book>,
    copies: AtomicU64,
}
type Result<T> = std::result::Result<T, String>;
impl Session {
    pub fn new(profiles: Profiles) -> Self {
        Self {
            book: Mutex::new(Book {
                profiles,
                snapshot: None,
                generation: 0,
            }),
            copies: AtomicU64::new(0),
        }
    }
    fn lock(&self) -> Result<MutexGuard<'_, Book>> {
        self.book
            .lock()
            .map_err(|_| "本地记录暂时不可用，请重新启动拾作".into())
    }
    pub fn select(&self, choice: Option<PathBuf>) -> Result<Value> {
        let mut book = self.lock()?;
        let root = choice.unwrap_or_else(|| book.profiles.default.clone());
        let old = book.profiles.root.clone();
        let reply = book.profiles.select(root)?;
        if old != book.profiles.root {
            book.generation += 1;
            book.snapshot = None;
            self.copies.fetch_add(1, Ordering::SeqCst);
        }
        Ok(reply)
    }
    fn scan(&self, req: &Request) -> Result<Value> {
        let (root, default, codex, epoch) = {
            let mut b = self.lock()?;
            b.generation += 1;
            (
                b.profiles.root.clone(),
                b.profiles.root == b.profiles.default,
                b.profiles.codex.clone(),
                b.generation,
            )
        };
        let items = catalog::scan(&root, default, &req.scope, &codex)?;
        let mut b = self.lock()?;
        if b.generation != epoch {
            return Err(SWITCHED.into());
        }
        if b.snapshot
            .as_ref()
            .is_some_and(|s| s.revision == req.revision && s.items == items)
        {
            return Ok(json!({"unchanged":true}));
        }
        let by_id = items
            .iter()
            .enumerate()
            .map(|(i, f)| (f.id.clone(), i))
            .collect();
        let snapshot = Arc::new(Snapshot {
            revision: uuid::Uuid::new_v4().to_string(),
            items,
            by_id,
        });
        b.snapshot = Some(snapshot.clone());
        drop(b);
        let payload = serde_json::to_string(&snapshot.items).map_err(|_| "无法读取作品列表")?;
        Ok(json!({"path":root,"items":payload,"isDefault":default,"revision":snapshot.revision}))
    }
    fn snapshot(&self) -> Result<(PathBuf, Arc<Snapshot>)> {
        let b = self.lock()?;
        Ok((b.profiles.root.clone(), b.snapshot.clone().ok_or(SWITCHED)?))
    }
    fn copy(&self, req: &Request) -> Result<Value> {
        let seq = self.copies.fetch_add(1, Ordering::SeqCst) + 1;
        let version = native::clipboard_version();
        if req.op == "copyDraft" {
            if req.text.is_empty() || req.text.contains('\0') {
                return Err("没有可以复制的文字".into());
            }
            return commit_copy(version, &[], Some(&req.text));
        }
        let (root, snapshot) = self.snapshot()?;
        if req.revision != snapshot.revision || req.ids.is_empty() {
            return Err(CHANGED.into());
        }
        let mut paths = Vec::with_capacity(req.ids.len());
        for id in &req.ids {
            let file = snapshot.get(id).ok_or(CHANGED)?;
            if !catalog::current(file, &root) {
                return Err(CHANGED.into());
            }
            paths.push(file.path.clone());
        }
        let book = self.lock()?;
        if self.copies.load(Ordering::SeqCst) != seq
            || !book
                .snapshot
                .as_ref()
                .is_some_and(|s| Arc::ptr_eq(&snapshot, s))
        {
            return Err(CHANGED.into());
        }
        let text = if req.op == "text" {
            if req.text.is_empty() || req.text.contains('\0') {
                return Err("没有可以复制的文字".into());
            }
            Some(req.text.as_str())
        } else {
            None
        };
        commit_copy(version, &paths, text)
    }
    pub fn run(&self, req: Request) -> Result<Value> {
        match req.op.as_str() {
            "load" => {
                let book = self.lock()?;
                book.profiles.load(&book.profiles.root)
            }
            "save" => {
                self.lock()?.profiles.save(&req.profile, &req.data)?;
                Ok(json!(true))
            }
            "scan" => self.scan(&req),
            "copyDraft" | "files" | "text" => self.copy(&req),
            _ => {
                let (root, snapshot) = self.snapshot()?;
                let file = snapshot.get(&req.id).ok_or("找不到原文件，请刷新资料库")?;
                if !catalog::current(file, &root) {
                    return Err("文件已变动，请刷新资料库".into());
                }
                let result = match req.op.as_str() {
                    "excerpt" => media::excerpt(file),
                    "read" => media::read(file),
                    "thumb" => Value::String(media::thumbnail(file, req.large).unwrap_or_default()),
                    "thread" => {
                        let id = uuid::Uuid::parse_str(&file.thread).map_err(|_| "找不到原对话")?;
                        if !native::open(&format!("codex://threads/{id}"), false, false) {
                            return Err("无法打开 Codex，请在 Codex 中搜索作品标题".into());
                        }
                        json!(true)
                    }
                    "finder" | "quick" | "open" => {
                        let allowed = matches!(
                            file.kind,
                            "image" | "doc" | "video" | "web" | "audio" | "design" | "folder"
                        ) && !native::executable(file.path.as_ref());
                        let quick = req.op == "quick" && cfg!(target_os = "macos");
                        let reveal =
                            req.op == "finder" || (!quick && (!allowed || req.op == "quick"));
                        if !native::open(&file.path, reveal, quick) {
                            return Err("无法打开，请检查文件和默认应用".into());
                        }
                        json!(if reveal { "revealed" } else { "opened" })
                    }
                    _ => return Err("无法识别此操作".into()),
                };
                // Never return late thumbnails or text to a different library.
                if !self
                    .lock()?
                    .snapshot
                    .as_ref()
                    .is_some_and(|s| Arc::ptr_eq(s, &snapshot))
                {
                    return Err(SWITCHED.into());
                }
                Ok(result)
            }
        }
    }
}
fn commit_copy(version: i64, paths: &[String], text: Option<&str>) -> Result<Value> {
    if native::copy(version, paths, text) {
        Ok(json!(true))
    } else {
        Err("剪贴板已更新或暂时不可用，请重新复制".into())
    }
}
