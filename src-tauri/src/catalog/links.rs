//! Session metadata changes independently of output files. Cache only the
//! routing fields of a first line and titles that belong to this library.
use super::{directory, entries, extension, name, plain, prefix, Item};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::{BufRead, BufReader, Read},
    path::{Path, PathBuf},
    time::SystemTime,
};

type Stamp = (SystemTime, Option<SystemTime>, u64);
fn stamp(p: &Path, dir: bool) -> Option<Stamp> {
    let m = fs::symlink_metadata(p).ok()?;
    if !plain(&m) || m.is_dir() != dir {
        return None;
    }
    Some((m.modified().ok()?, m.created().ok(), m.len()))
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
const MAX_INDEX: u64 = 16_777_216;
#[derive(Default)]
struct Titles {
    stamp: Option<Stamp>,
    prefix: Option<(usize, [u8; 32])>,
    names: HashMap<String, String>,
}

impl Titles {
    // Check the old prefix before reusing parsed rows. A rewrite can be longer
    // than the original file, and a writer can leave an unfinished last row.
    fn update(&mut self, codex: &Path, links: &HashMap<PathBuf, String>, reset: bool) -> bool {
        if links.is_empty() {
            *self = Self::default();
            return reset;
        }
        let index = codex.join("session_index.jsonl");
        let state = stamp(&index, false).filter(|s| s.2 <= MAX_INDEX);
        if !reset && state == self.stamp {
            return false;
        }
        let Some(data) = state.and_then(|_| prefix(&index, MAX_INDEX).ok()) else {
            let changed = !self.names.is_empty();
            *self = Self::default();
            return changed;
        };
        let ids: HashSet<_> = links.values().map(String::as_str).collect();
        let prior = self.names.clone();
        let start = if !reset {
            self.prefix
                .and_then(|(n, digest)| {
                    let old = data.get(..n)?;
                    (<[u8; 32]>::from(Sha256::digest(old)) == digest).then_some(n)
                })
                .unwrap_or(0)
        } else {
            0
        };
        if start == 0 {
            self.names.clear();
        }
        for row in data[start..].split(|&c| c == b'\n') {
            let Ok(v) = serde_json::from_slice::<Value>(row) else {
                continue;
            };
            if let (Some(id), Some(t)) = (v["id"].as_str(), v["thread_name"].as_str()) {
                if ids.contains(id) && !t.trim().is_empty() {
                    self.names.insert(id.to_owned(), t.trim().to_owned());
                }
            }
        }
        self.stamp = state;
        self.prefix = data
            .ends_with(b"\n")
            .then(|| (data.len(), Sha256::digest(&data).into()));
        prior != self.names
    }
}

struct Header {
    state: Option<Stamp>,
    project: Option<PathBuf>,
    id: String,
}

#[derive(Default)]
pub struct Links {
    dirs: HashMap<PathBuf, Option<Stamp>>,
    projects: HashSet<PathBuf>,
    headers: HashMap<PathBuf, Header>,
    unique: HashMap<PathBuf, String>,
    titles: Titles,
}

impl Links {
    fn scope(&mut self, codex: &Path, items: &[Item]) {
        let mut days = HashSet::new();
        self.projects.clear();
        for item in items {
            if !self.projects.contains(&item.origin.dir) {
                self.projects.insert(item.origin.dir.clone());
                days.insert(item.day.as_str());
            }
        }
        let mut dirs = days
            .into_iter()
            .map(|day| codex.join("sessions").join(day.replace('-', "/")))
            .collect::<HashSet<_>>();
        if !self.projects.is_empty() {
            dirs.insert(codex.join("archived_sessions"));
        }
        self.dirs = dirs.into_iter().map(|d| (d, None)).collect();
    }

    // New or removed logs change the directory stamp. Track file stamps too:
    // notification of an empty file may precede the first session_meta record.
    fn sync_headers(&mut self, force: bool) -> bool {
        let mut changed = force;
        for (dir, old) in &mut self.dirs {
            let state = stamp(dir, true);
            if !force && *old == state {
                continue;
            }
            changed = true;
            *old = state;
            if !force {
                self.headers
                    .retain(|p, _| p.parent() != Some(dir.as_path()));
            }
            if state.is_none()
                || !directory(dir)
                || dunce::canonicalize(dir).ok().as_ref() != Some(dir)
            {
                continue;
            }
            let Ok(files) = entries(dir) else {
                *old = None;
                continue;
            };
            for p in files {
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
                let id = id.to_owned();
                self.headers.insert(
                    p,
                    Header {
                        state: None,
                        project: None,
                        id,
                    },
                );
            }
        }
        for (path, header) in &mut self.headers {
            let state = stamp(path, false);
            if header.state == state {
                continue;
            }
            header.state = state;
            let project = state
                .and_then(|_| session_path(path, &header.id))
                .filter(|dir| self.projects.contains(dir));
            changed |= header.project != project;
            header.project = project;
        }
        if changed {
            let mut by_dir: HashMap<&Path, HashSet<&str>> = HashMap::new();
            for header in self.headers.values() {
                if let Some(project) = &header.project {
                    by_dir.entry(project).or_default().insert(&header.id);
                }
            }
            let unique = by_dir
                .into_iter()
                .filter_map(|(dir, ids)| {
                    if ids.len() != 1 {
                        return None;
                    }
                    Some((dir.to_owned(), ids.into_iter().next()?.to_owned()))
                })
                .collect();
            if self.unique != unique {
                self.unique = unique;
                return true;
            }
        }
        false
    }

    pub fn regroup(&mut self, codex: &Path, items: &mut [Item]) {
        // Adding a file to an existing project does not change the set of
        // session directories. Its new items still need the cached titles.
        let projects: HashSet<_> = items.iter().map(|f| &f.origin.dir).collect();
        if projects.len() == self.projects.len()
            && projects.iter().all(|p| self.projects.contains(*p))
        {
            self.apply(items);
        } else {
            self.rebuild(codex, items);
        }
    }

    pub fn rebuild(&mut self, codex: &Path, items: &mut [Item]) {
        self.headers.clear();
        self.scope(codex, items);
        self.sync_headers(true);
        self.titles.update(codex, &self.unique, true);
        self.apply(items);
    }
    pub fn refresh(&mut self, codex: &Path) -> bool {
        let relink = self.sync_headers(false);
        self.titles.update(codex, &self.unique, relink) || relink
    }
    pub fn apply(&self, items: &mut [Item]) {
        for item in items {
            let id = self.unique.get(&item.origin.dir);
            let name = id
                .and_then(|i| self.titles.names.get(i))
                .unwrap_or(&item.origin.fallback);
            if let Some(id) = id {
                item.thread.clone_from(id);
            } else {
                item.thread.clear();
            }
            item.title.clone_from(name);
        }
    }
    // A click may race the next foreground scan. Never follow a cached link
    // when the header has disappeared or another main session now matches.
    pub fn current(codex: &Path, items: &[Item], item: &Item) -> bool {
        let mut fresh = Self::default();
        fresh.scope(codex, items);
        fresh.sync_headers(true);
        fresh.unique.get(&item.origin.dir) == Some(&item.thread)
    }
}
