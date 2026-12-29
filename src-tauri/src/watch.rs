//! OS notifications are hints. Never use them to authorize a read or copy.
//! Swap out a batch before scanning so events during a scan survive for the next pass.
use crate::catalog;
use notify::{Config, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{Duration, Instant, SystemTime},
};

pub type Wake = Arc<dyn Fn() + Send + Sync>;
const VERIFY_INTERVAL: Duration = Duration::from_secs(300);
const MAX_PATHS: usize = 512;

#[derive(Default)]
struct Batch {
    paths: HashSet<PathBuf>,
    rescan: bool,
    broken: bool,
    metadata: bool,
}
impl Batch {
    fn dirty(&self) -> bool {
        self.rescan || self.broken || self.metadata || !self.paths.is_empty()
    }
    fn record(&mut self, result: notify::Result<Event>, root: &Path, default: bool) {
        let Ok(event) = result else {
            self.broken = true;
            return;
        };
        if event.need_rescan() || event.paths.is_empty() {
            self.rescan = true;
        }
        if self.rescan || self.broken || matches!(event.kind, EventKind::Access(_)) {
            return;
        }
        for path in event.paths {
            let Ok(rel) = path.strip_prefix(root) else {
                self.rescan = true;
                return;
            };
            if rel.as_os_str().is_empty() {
                self.rescan = true;
                return;
            }
            if default && !catalog::relevant(rel) {
                continue;
            }
            self.paths.insert(path);
            if self.paths.len() > MAX_PATHS {
                self.paths.clear();
                self.rescan = true;
                break;
            }
        }
    }
}

// These are just wakeups. Dropped metadata events cannot invalidate the output
// watcher. The next foreground check also verifies header and title stamps.
fn watch_links(codex: &Path, inbox: Arc<Mutex<Batch>>, wake: Wake) -> Option<RecommendedWatcher> {
    let mut watcher = RecommendedWatcher::new(
        move |event: notify::Result<Event>| {
            let Ok(event) = event else {
                return;
            };
            if matches!(event.kind, EventKind::Access(_)) {
                return;
            }
            // Avoid waking the whole window for every appended chat message.
            let relevant = event.paths.iter().any(|p| {
                let Some(name) = p.file_name().and_then(|s| s.to_str()) else {
                    return false;
                };
                name == "session_index.jsonl"
                    || (name.starts_with("rollout-")
                        && name.ends_with(".jsonl")
                        && !matches!(
                            event.kind,
                            EventKind::Modify(notify::event::ModifyKind::Data(_))
                        ))
            });
            if !relevant {
                return;
            }
            let Ok(mut pending) = inbox.lock() else {
                return;
            };
            let notify = !pending.dirty();
            pending.metadata = true;
            drop(pending);
            if notify {
                wake();
            }
        },
        Config::default().with_follow_symlinks(false),
    )
    .ok()?;
    let mut active = false;
    for (name, mode) in [
        ("sessions", RecursiveMode::Recursive),
        ("archived_sessions", RecursiveMode::Recursive),
        ("session_index.jsonl", RecursiveMode::NonRecursive),
    ] {
        let path = codex.join(name);
        if dunce::canonicalize(&path).as_ref().ok() == Some(&path)
            && watcher.watch(&path, mode).is_ok()
        {
            active = true;
        }
    }
    active.then_some(watcher)
}

pub struct Monitor {
    _watcher: RecommendedWatcher,
    _links: Option<RecommendedWatcher>,
    batch: Arc<Mutex<Batch>>,
    verified: Option<Instant>,
    created: Option<SystemTime>,
}
impl Monitor {
    pub fn new(root: &Path, default: bool, codex: &Path, wake: Option<Wake>) -> Option<Self> {
        let batch = Arc::new(Mutex::new(Batch::default()));
        let inbox = batch.clone();
        let links = if default {
            wake.clone()
                .and_then(|w| watch_links(codex, batch.clone(), w))
        } else {
            None
        };
        let base = root.to_owned();
        let mut watcher = RecommendedWatcher::new(
            move |event| {
                let notify = {
                    let Ok(mut pending) = inbox.lock() else {
                        return;
                    };
                    let dirty = pending.dirty();
                    pending.record(event, &base, default);
                    !dirty && pending.dirty()
                };
                if notify {
                    if let Some(wake) = &wake {
                        wake();
                    }
                }
            },
            Config::default().with_follow_symlinks(false),
        )
        .ok()?;
        watcher.watch(root, RecursiveMode::Recursive).ok()?;
        Some(Self {
            _watcher: watcher,
            _links: links,
            batch,
            verified: None,
            created: Self::created(root),
        })
    }
    fn created(root: &Path) -> Option<SystemTime> {
        fs::symlink_metadata(root).and_then(|m| m.created()).ok()
    }
    pub fn healthy(&self, root: &Path) -> bool {
        self.created == Self::created(root) && self.batch.lock().is_ok_and(|b| !b.broken)
    }
    /// None means a full scan is required. An empty set can reuse the current snapshot.
    pub fn take(&mut self) -> Option<HashSet<PathBuf>> {
        let batch = {
            let mut pending = self.batch.lock().ok()?;
            // A failure racing with the health check must remain sticky until
            // the stream is replaced, even after the fallback full pass.
            if pending.broken {
                return None;
            }
            std::mem::take(&mut *pending)
        };
        if batch.rescan || self.verified?.elapsed() >= VERIFY_INTERVAL {
            return None;
        }
        Some(batch.paths)
    }
    pub fn verified(&mut self) {
        self.verified = Some(Instant::now());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bounded_batches_ignore_work_and_recover_from_dropped_events() {
        let mut batch = Batch::default();
        let root = Path::new("Codex");
        let add = |p: &str| Ok(Event::new(EventKind::Any).add_path(root.join(p)));
        batch.record(add("2026-01-01/demo/work/image.tmp"), root, true);
        assert!(!batch.dirty());
        for i in 0..=MAX_PATHS {
            batch.record(add(&format!("2026-01-01/demo/outputs/{i}.md")), root, true);
        }
        assert!(batch.rescan && batch.paths.is_empty());
        let mut batch = Batch::default();
        batch.record(
            Ok(Event::new(EventKind::Other).set_flag(notify::event::Flag::Rescan)),
            root,
            true,
        );
        assert!(batch.rescan);
        batch.record(Err(notify::Error::generic("disconnected")), root, true);
        assert!(batch.broken);
    }
}

#[cfg(test)]
mod recovery {
    use super::*;
    #[test]
    fn expiry_missing_events_and_monitor_failure_force_full_verification() {
        let temp = tempfile::tempdir().unwrap();
        let root = dunce::canonicalize(temp.path()).unwrap();
        let mut monitor = Monitor::new(&root, true, &root, None).unwrap();
        assert!(monitor.take().is_none());
        monitor.verified();
        assert!(monitor.take().unwrap().is_empty());
        monitor.verified = Instant::now().checked_sub(VERIFY_INTERVAL);
        assert!(monitor.take().is_none());
        monitor.verified();
        std::fs::write(root.join("session_index.jsonl"), "title").unwrap();
        assert!(monitor.take().unwrap().is_empty());
        monitor.batch.lock().unwrap().broken = true;
        assert!(!monitor.healthy(&root));
        assert!(monitor.take().is_none());
        assert!(!monitor.healthy(&root));
    }
}
