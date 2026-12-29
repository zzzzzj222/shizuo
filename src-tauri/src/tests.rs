use super::{
    catalog, media,
    profiles::{profile_key, Profiles, LIMIT},
    session::{Request, Session},
};
use serde_json::{json, Value};
use std::{fs, path::PathBuf};

struct Fixture {
    _temp: tempfile::TempDir,
    home: PathBuf,
    root: PathBuf,
    codex: PathBuf,
}
impl Fixture {
    fn new() -> Self {
        let temp = tempfile::tempdir().unwrap();
        let home = dunce::canonicalize(temp.path()).unwrap();
        let root = home.join("Documents/Codex");
        fs::create_dir_all(&root).unwrap();
        Self {
            _temp: temp,
            root,
            codex: home.join(".codex"),
            home,
        }
    }
    fn file(&self, rel: &str, text: &str) -> PathBuf {
        let path = self.root.join(rel);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, text).unwrap();
        path
    }
    fn profile(&self) -> Profiles {
        Profiles::new(
            self.home.join("data"),
            self.root.clone(),
            self.codex.clone(),
            None,
            None,
            None,
        )
        .unwrap()
    }
}
#[test]
fn mixed_views_keep_direct_files_and_never_duplicate_output() {
    let f = Fixture::new();
    f.file("顶层文件.md", "first");
    f.file("secret.txt", "not shown");
    f.file(".hidden.txt", "not shown");
    f.file("拾作源码.zip", "not shown");
    f.file("quick.lnk", "not shown");
    f.file("test.app/Contents/Info.plist", "not shown");
    fs::create_dir_all(f.root.join("2026-05-03/海报/outputs")).unwrap();
    let check = |scope| catalog::scan(&f.root, false, scope, &f.codex).unwrap();
    assert_eq!(check("both").len(), 1);
    f.file("2026-05-03/海报/outputs/新版.txt", "output");
    f.file("2026-05-03/海报/work/cache.txt", "excluded");
    assert_eq!(check("both").len(), 2);
    assert_eq!(check("outputs")[0].name, "新版.txt");
    assert!(!check("top").iter().any(|item| item.name == "新版.txt"));
    assert_eq!(
        catalog::scan(&f.root, true, "both", &f.codex)
            .unwrap()
            .len(),
        1
    );
}
#[test]
fn unique_headers_only_subagents_and_ambiguous_matches_are_excluded() {
    let f = Fixture::new();
    let dir = f.root.join("2026-11-01/demo");
    f.file(
        "2026-11-01/demo/outputs/site.html",
        "<title>海平面</title><script>alert(1)</script>",
    );
    let logs = f.codex.join("sessions/2026/11/01");
    fs::create_dir_all(&logs).unwrap();
    let add = |src: &str| {
        let id = uuid::Uuid::new_v4().to_string();
        let header =
            json!({"type":"session_meta","payload":{"source":src,"cwd":dir,"id":id}}).to_string();
        fs::write(
            logs.join(format!("rollout-{id}.jsonl")),
            format!("{header}\nnot JSON"),
        )
        .unwrap();
        id
    };
    let id = add("cli");
    add("subagent");
    fs::write(
        f.codex.join("session_index.jsonl"),
        json!({"id":id,"thread_name":"设计手记"}).to_string(),
    )
    .unwrap();
    let scan = || {
        catalog::scan(&f.root, true, "outputs", &f.codex)
            .unwrap()
            .remove(0)
    };
    assert_eq!(scan().title, "设计手记");
    assert_eq!(scan().page, "海平面");
    assert_eq!(scan().thread, id);
    add("desktop");
    assert!(scan().thread.is_empty());
    assert_eq!(scan().title, "海平面");
}
#[test]
fn renamed_files_keep_identity_and_replacements_fail_validation() {
    let f = Fixture::new();
    let p = f.file("原件.md", "123");
    let scan = || catalog::scan(&f.root, false, "both", &f.codex).unwrap();
    let old = scan().remove(0);
    assert!(old.identity.is_some());
    assert!(catalog::current(&old, &f.root));
    let next = f.root.join("新名字.md");
    fs::rename(&p, &next).unwrap();
    let renamed = scan().remove(0);
    assert_ne!(old.id, renamed.id);
    assert_eq!(old.identity, renamed.identity);
    fs::write(&p, "abc").unwrap();
    assert!(!catalog::current(&old, &f.root));
    let new = scan().into_iter().find(|i| i.name == old.name).unwrap();
    assert_ne!(old.identity, new.identity);
    fs::write(&p, "more data").unwrap();
    assert!(!catalog::current(&new, &f.root));
    fs::hard_link(&next, f.root.join("linked.md")).unwrap();
    assert!(scan()
        .iter()
        .filter(|i| i.id != new.id)
        .all(|i| i.identity.is_none()));
}
#[cfg(unix)]
#[test]
fn symlinks_and_redirected_parent_are_not_followed() {
    use std::os::unix::fs::symlink;
    let f = Fixture::new();
    let p = f.file("2026-01-01/work/outputs/doc.txt", "hello");
    symlink(&p, p.with_file_name("link.txt")).unwrap();
    let a = catalog::scan(&f.root, true, "both", &f.codex).unwrap();
    assert_eq!(a.len(), 1);
    let src = p.parent().unwrap();
    let dst = f.home.join("other");
    fs::rename(src, &dst).unwrap();
    symlink(&dst, src).unwrap();
    assert!(!catalog::current(&a[0], &f.root));
    assert!(catalog::scan(&f.root, true, "both", &f.codex)
        .unwrap()
        .is_empty());
}
#[test]
fn isolated_upgrade_and_atomic_profiles_preserve_the_last_good_write() {
    let f = Fixture::new();
    let data = f.home.join("data");
    let old = json!({"draft":"来自旧版"}).to_string();
    let create = || {
        Profiles::new(
            data.clone(),
            f.root.clone(),
            f.codex.clone(),
            None,
            None,
            Some(old.clone()),
        )
        .unwrap()
    };
    let mut profiles = create();
    let first = profiles.load().unwrap();
    assert_eq!(first["prefs"], old);
    let id = first["profile"].as_str().unwrap();
    let new = json!({"draft":"最后一个字","note":{"id":"海".repeat(700000)}}).to_string();
    profiles.save(id, &new).unwrap();
    assert!(profiles.save(id, "[]").is_err());
    assert!(profiles.save(id, &" ".repeat(LIMIT)).is_err());
    let other = f.home.join("乙资料库");
    fs::create_dir(&other).unwrap();
    assert_eq!(profiles.select(other.clone()).unwrap()["prefs"], "{}");
    assert!(profiles.save(id, "{}").is_err());
    let mut restart = create();
    assert_eq!(restart.root, other);
    assert_eq!(restart.select(f.root.clone()).unwrap()["prefs"], new);
    let other_record = data
        .join("Libraries")
        .join(format!("{}.json", profile_key(other.to_str().unwrap())));
    fs::write(&other_record, "{").unwrap();
    assert!(restart.select(other).is_err());
    assert_eq!(restart.root, f.root);
    assert_eq!(fs::read_to_string(other_record).unwrap(), "{");
}
#[test]
fn bounded_unicode_excerpts_and_nonexecuting_web_previews() {
    let f = Fixture::new();
    f.file("稿件.md", &"齐".repeat(22_000));
    f.file("raw.txt", "x\0y");
    f.file("empty.txt", "");
    f.file("code.js", "not indexed");
    f.file("poster.html",r#"<title>风</title><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 50"><rect width="80" height="50" fill="green"/></svg>"#);
    f.file("other.html",r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 50"><image href="file:///no-such-image"/></svg>"#);
    let list = catalog::scan(&f.root, false, "both", &f.codex).unwrap();
    let get = |n: &str| list.iter().find(|i| i.name == n).unwrap();
    let long = media::read(get("稿件.md"));
    assert_eq!(long["status"], "cut");
    assert_eq!(long["text"].as_str().unwrap().len(), 65535);
    assert_eq!(media::read(get("raw.txt"))["status"], "unsupported");
    assert_eq!(media::read(get("empty.txt"))["status"], "empty");
    assert_eq!(media::read(get("code.js"))["status"], "unsupported");
    assert!(media::thumbnail(get("poster.html"), false)
        .unwrap()
        .starts_with("data:image/png"));
    assert!(media::thumbnail(get("other.html"), true).is_none());
}
#[test]
fn unchanged_scans_skip_transfer_and_invalid_ids_cannot_open_paths() {
    let f = Fixture::new();
    f.file("2026-12-03/task/outputs/示例.md", "示例");
    let s = Session::new(f.profile());
    let run = |v: Value| s.run(serde_json::from_value::<Request>(v).unwrap());
    let first = run(json!({"op":"scan"})).unwrap();
    assert!(!first["revision"].as_str().unwrap().is_empty());
    assert_eq!(
        run(json!({"op":"scan","revision":first["revision"]})).unwrap()["unchanged"],
        true
    );
    assert!(run(json!({"op":"read","id":"../outside.md"})).is_err());
    let files: Value = serde_json::from_str(first["items"].as_str().unwrap()).unwrap();
    assert_eq!(
        run(json!({"op":"read","id":files[0]["id"]})).unwrap()["text"],
        "示例"
    );
    let alt = f.home.join("other");
    fs::create_dir(&alt).unwrap();
    s.select(Some(alt)).unwrap();
    assert!(run(json!({"op":"read","id":files[0]["id"]})).is_err());
}

#[test]
fn native_png_and_searchable_pdf_render_without_opening_another_app() {
    use std::fmt::Write;
    let f = Fixture::new();
    fs::write(
        f.root.join("图标 01.png"),
        include_bytes!("../icons/icon.png"),
    )
    .unwrap();
    let content = "BT /F1 21 Tf 20 80 Td (SHIZUO 2026) Tj ET\n";
    let stream = format!(
        "<< /Length {} >>\nstream\n{content}endstream",
        content.len()
    );
    let objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 300 160] /Contents 5 0 R >>",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
        &stream,
    ];
    let mut pdf = String::from("%PDF-1.4\n");
    let mut offsets = String::from("xref\n0 6\n0000000000 65535 f \n");
    for (i, obj) in objects.iter().enumerate() {
        writeln!(offsets, "{:010} 00000 n ", pdf.len()).unwrap();
        writeln!(pdf, "{} 0 obj\n{obj}\nendobj", i + 1).unwrap();
    }
    let pos = pdf.len();
    writeln!(
        pdf,
        "{offsets}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{pos}\n%%EOF"
    )
    .unwrap();
    f.file("示例 02.pdf", &pdf);
    let files = catalog::scan(&f.root, false, "both", &f.codex).unwrap();
    assert_eq!(files.len(), 2);
    for item in &files {
        assert!(
            media::thumbnail(item, false).is_some_and(|v| v.starts_with("data:image/")),
            "{}",
            item.ext
        );
        if item.ext == "pdf" {
            let result = media::read(item);
            assert_eq!(result["status"], "ok");
            assert!(result["text"].as_str().unwrap().contains("SHIZUO 2026"));
        }
    }
}

#[test]
fn records_changed_outside_the_app_and_malformed_notes_are_preserved() {
    let f = Fixture::new();
    let mut a = f.profile();
    let mut b = f.profile();
    let start = a.load().unwrap();
    let id = start["profile"].as_str().unwrap();
    let stored = f.home.join("data/Libraries").join(format!("{id}.json"));
    b.load().unwrap();
    a.save(id, r#"{"draft":"新版草稿"}"#).unwrap();
    assert!(b.save(id, "{}").is_err());
    assert!(b.select(f.root.clone()).is_err());
    assert_eq!(
        fs::read_to_string(&stored).unwrap(),
        r#"{"draft":"新版草稿"}"#
    );
    let invalid = r#"{"draft":"保留手写笔记","note":{"invalid":12}}"#;
    fs::write(&stored, invalid).unwrap();
    assert!(a.save(id, "{}").is_err());
    let mut restart = f.profile();
    assert!(restart.load().is_err());
    assert!(restart.save(id, "{}").is_err());
    assert_eq!(fs::read_to_string(&stored).unwrap(), invalid);
}

#[cfg(windows)]
#[test]
fn mixed_windows_separators_and_drive_case_share_one_profile() {
    let f = Fixture::new();
    let mut profiles = f.profile();
    let record = profiles.load().unwrap();
    let id = record["profile"].as_str().unwrap();
    let root = f.root.to_str().unwrap();
    let mut alternate = root.replace('\\', "/");
    alternate[..1].make_ascii_lowercase();
    assert_eq!(profile_key(root), id);
    assert_eq!(profile_key(&alternate), id);
    profiles
        .save(id, r#"{"draft":"不同分隔符，同一个库"}"#)
        .unwrap();
    assert_eq!(
        profiles.select(PathBuf::from(alternate)).unwrap()["prefs"],
        r#"{"draft":"不同分隔符，同一个库"}"#
    );
}

#[test]
fn only_distribution_names_are_hidden() {
    let f = Fixture::new();
    for n in [
        "拾作使用心得.md",
        "拾作人像.png",
        "shizuo-notes.md",
        "拾作-2026年春季画册.zip",
        "拾作源码.zip",
        "拾作-Windows-x64-Setup.exe",
        "Shizuo-2.2.0-Windows-x64.msi",
        "拾作-macOS-arm64.zip",
        "Shizuo-2.2.0-Windows-x64.zip",
        "私钥.txt",
        "session_index.jsonl",
        "拾作-2.0-验收.zip",
        "拾作-2.0-复评.zip",
        "Shizuo.exe",
        "拾作.app/Contents/test",
    ] {
        f.file(n, "synthetic");
    }
    let files = catalog::scan(&f.root, false, "both", &f.codex).unwrap();
    let names = files
        .iter()
        .map(|i| i.name.as_str())
        .collect::<std::collections::BTreeSet<_>>();
    assert_eq!(
        names,
        [
            "拾作使用心得.md",
            "拾作人像.png",
            "shizuo-notes.md",
            "拾作-2026年春季画册.zip"
        ]
        .into()
    );
}

#[cfg(unix)]
#[test]
fn unreadable_output_is_reported_and_recovered() {
    use std::os::unix::fs::PermissionsExt;
    let f = Fixture::new();
    let p = f.file("2026-02-11/甲/outputs/暂时不可读.md", "a");
    f.file("2026-02-11/乙/outputs/可见.md", "b");
    let dir = p.parent().unwrap();
    let s = Session::new(f.profile());
    let run = |v| {
        s.run(serde_json::from_value::<Request>(v).unwrap())
            .unwrap()
    };
    let before = run(json!({"op":"scan","delta":true}));
    let original = fs::metadata(dir).unwrap().permissions();
    fs::set_permissions(dir, fs::Permissions::from_mode(0o000)).unwrap();
    let denied = fs::read_dir(dir).is_err();
    let lost = run(json!({"op":"scan","full":true,"delta":true,"revision":before["revision"]}));
    fs::set_permissions(dir, original).unwrap();
    if !denied {
        return;
    } // A privileged test account can still read mode 000.
    assert_eq!(lost["unreadable"], 1);
    assert_eq!(lost["examples"][0], "2026-02-11/甲/outputs");
    assert_eq!(lost["removed"].as_array().unwrap().len(), 1);
    let restored = run(json!({"op":"scan","full":true,"delta":true,"revision":lost["revision"]}));
    assert_eq!(restored["unreadable"], 0);
    assert_eq!(restored["updated"][0]["name"], "暂时不可读.md");
}

#[test]
fn changed_files_use_deltas_and_stale_clients_get_complete_lists() {
    let f = Fixture::new();
    let dir = "2026-05-03/蓝调/outputs";
    let p = f.file(&format!("{dir}/1.md"), "1");
    f.file(&format!("{dir}/2.md"), "2");
    let s = Session::new(f.profile());
    let run = |v| {
        s.run(serde_json::from_value::<Request>(v).unwrap())
            .unwrap()
    };
    let first = run(json!({"op":"scan","delta":true}));
    let original: Vec<Value> = serde_json::from_str(first["items"].as_str().unwrap()).unwrap();
    let id = &original.iter().find(|x| x["name"] == "1.md").unwrap()["id"];
    fs::write(&p, "12345").unwrap();
    let delta = run(json!({"op":"scan","delta":true,"full":true,"revision":first["revision"]}));
    assert_eq!(delta["updated"].as_array().unwrap().len(), 1);
    assert_eq!(delta["updated"][0]["bytes"], 5);
    assert_eq!(&delta["updated"][0]["id"], id);
    assert_eq!(delta["base"], first["revision"]);
    assert!(delta.get("items").is_none());
    fs::remove_file(&p).unwrap();
    let next = run(json!({"op":"scan","full":true,"delta":true,"revision":delta["revision"]}));
    assert_eq!(&next["removed"][0], id);
    assert!(s
        .run(serde_json::from_value(json!({"op":"open","id":id})).unwrap())
        .is_err());
    let stale = run(json!({"op":"scan","delta":true,"revision":first["revision"]}));
    assert!(stale.get("base").is_none());
    assert_eq!(
        serde_json::from_str::<Vec<Value>>(stale["items"].as_str().unwrap())
            .unwrap()
            .len(),
        1
    );
}

#[test]
fn incremental_groups_stay_identical_to_full_scans() {
    let f = Fixture::new();
    let day = "2026-12-01";
    let out = "2026-12-01/春/outputs";
    let page = f.file(&format!("{out}/index.html"), "<title>春</title>");
    f.file(&format!("{out}/相册/图.png"), "a");
    let other = f.file("2026-12-01/夏/outputs/夏.md", "b");
    let scan = || catalog::scan(&f.root, true, "both", &f.codex).unwrap();
    let mut old = scan();
    let mut compare = |paths: Vec<PathBuf>| {
        let next = catalog::update(&f.root, true, "both", &old, &paths.into_iter().collect())
            .unwrap()
            .expect("incremental pass");
        assert!(next.unreadable.is_empty());
        assert_eq!(next.items, scan());
        old = next.items;
    };
    fs::write(&page, "<title>山中游记</title>").unwrap();
    compare(vec![page.clone()]);
    let extra = f.file(&format!("{out}/相册/不能展开.txt"), "x");
    compare(vec![extra.clone()]);
    fs::remove_file(&extra).unwrap();
    compare(vec![extra]);
    let renamed = page.with_file_name("新页面.html");
    fs::rename(&page, &renamed).unwrap();
    fs::remove_file(&other).unwrap();
    compare(vec![page, renamed, other]);
    let new = f.file("2026-12-02/秋/outputs/第一版.txt", "first");
    compare(vec![new]);
    assert!(catalog::update(
        &f.root,
        true,
        "both",
        &old,
        &[f.root.join(day).join("春")].into()
    )
    .unwrap()
    .is_none());
    assert!(catalog::update(
        &f.root,
        true,
        "both",
        &old,
        &[f.home.join("outside")].into()
    )
    .unwrap()
    .is_none());
    let scan = || catalog::scan(&f.root, false, "both", &f.codex).unwrap();
    let old = scan();
    let new = f.file("新的作品.md", "top");
    let next = catalog::update(&f.root, false, "both", &old, &[new].into())
        .unwrap()
        .unwrap();
    assert_eq!(next.items, scan());
}

#[test]
fn live_watcher_updates_without_polling_and_reconnects() {
    use std::{
        sync::mpsc,
        time::{Duration, Instant},
    };
    let f = Fixture::new();
    let path = f.file("2026-11-30/春日/outputs/读我.md", "abc");
    let s = Session::new(f.profile());
    let (tx, rx) = mpsc::channel();
    s.on_change(move || {
        let _ = tx.send(());
    });
    let run = |rev: &Value| {
        s.run(serde_json::from_value(json!({"op":"scan","delta":true,"revision":rev})).unwrap())
    };
    let mut rev = run(&json!("")).unwrap()["revision"].clone();
    assert_eq!(run(&rev).unwrap()["unchanged"], true);
    let changed = |rev: &Value| {
        let deadline = Instant::now() + Duration::from_secs(10);
        loop {
            rx.recv_timeout(deadline.saturating_duration_since(Instant::now()))
                .expect("notification");
            let data = run(rev).unwrap();
            if data["unchanged"] != true {
                break data;
            }
        }
    };
    fs::write(&path, "brand new").unwrap();
    let updated = changed(&rev);
    assert_eq!(updated["updated"][0]["bytes"], 9);
    rev = updated["revision"].clone();
    let source = f.root.join("2026-11-30/春日");
    fs::rename(&source, source.with_file_name("雨天")).unwrap();
    let moved = changed(&rev);
    assert_eq!(moved["updated"][0]["project"], "雨天");
    assert_eq!(moved["removed"][0], updated["updated"][0]["id"]);
    rev = moved["revision"].clone();
    let offline = f.home.join("offline");
    fs::rename(&f.root, &offline).unwrap();
    assert!(run(&rev).is_err());
    fs::write(
        offline.join("2026-11-30/雨天/outputs/读我.md"),
        "reconnected",
    )
    .unwrap();
    fs::rename(&offline, &f.root).unwrap();
    let reconnected = run(&rev).unwrap();
    assert_eq!(reconnected["updated"][0]["bytes"], 11);
    for i in 0..520 {
        f.file(&format!("2026-11-30/雨天/outputs/导入-{i}.md"), "x");
    }
    let large = s
        .run(
            serde_json::from_value(
                json!({"op":"scan","delta":true,"full":true,"revision":reconnected["revision"]}),
            )
            .unwrap(),
        )
        .unwrap();
    assert_eq!(
        serde_json::from_str::<Vec<Value>>(large["items"].as_str().unwrap())
            .unwrap()
            .len(),
        521
    );
}

#[test]
#[ignore = "release benchmark using temporary files and actual OS notifications"]
fn benchmark_live_updates() {
    use std::{
        sync::mpsc,
        time::{Duration, Instant},
    };
    for count in [2000usize, 10000] {
        let f = Fixture::new();
        let s = Session::new(f.profile());
        let (tx, rx) = mpsc::channel();
        s.on_change(move || {
            let _ = tx.send(Instant::now());
        });
        let run = |rev: &Value| {
            s.run(serde_json::from_value(json!({"op":"scan","delta":true,"revision":rev})).unwrap())
                .unwrap()
        };
        let name = |i: usize| {
            format!(
                "2026-12-{:02}/海岸 {:04}/outputs/画册 {:05}.md",
                (i / 20) % 20 + 1,
                i / 20,
                i
            )
        };
        for i in 0..count {
            f.file(&name(i), "本地样本：归档的海报和修改说明");
        }
        let start = Instant::now();
        let first = run(&json!(""));
        let ms = start.elapsed().as_secs_f64() * 1000.;
        assert_eq!(
            serde_json::from_str::<Vec<Value>>(first["items"].as_str().unwrap())
                .unwrap()
                .len(),
            count
        );
        let mut rev = first["revision"].clone();
        let mut samples = vec![];
        for n in 0..32 {
            let now = Instant::now();
            let same = run(&rev);
            let check = now.elapsed();
            assert_eq!(same["unchanged"], true);
            let start = Instant::now();
            f.file(&name(count / 2), &"x".repeat(n + 1));
            let (changed, notified, processing) = loop {
                let wait = Duration::from_secs(10).saturating_sub(start.elapsed());
                let notified = rx.recv_timeout(wait).expect("OS notification");
                let t = Instant::now();
                let fresh = run(&rev);
                if fresh["unchanged"] != true {
                    break (
                        fresh,
                        notified.saturating_duration_since(start),
                        t.elapsed(),
                    );
                }
            };
            let elapsed = start.elapsed();
            assert_eq!(changed["updated"].as_array().unwrap().len(), 1);
            assert_eq!(changed["updated"][0]["bytes"], n + 1);
            rev = changed["revision"].clone();
            if n >= 2 {
                let ms = |t: Duration| t.as_secs_f64() * 1000.;
                samples.push(
                    json!({"check_ms":ms(check),"notify_ms":ms(notified),"scan_ms":ms(processing),
                    "total_ms":ms(elapsed),"bytes":changed.to_string().len()}),
                );
            }
        }
        println!(
            "BENCH {}",
            json!({"items":count,"first_ms":ms,"first_bytes":first["items"].as_str().unwrap().len(),"samples":samples})
        );
    }
}

#[test]
fn a_plan_can_only_be_confirmed_with_current_local_references() {
    let f = Fixture::new();
    let file = f.file("2026-01-02/甲/outputs/一.txt", "one");
    let session = Session::new(f.profile());
    let run = |v| session.run(serde_json::from_value::<Request>(v).unwrap());
    let scan = run(json!({"op":"scan"})).unwrap();
    // Use the exact ID delivered to the UI. The fixture accepts '/' on Windows,
    // while the inventory derives IDs from native directory entries.
    let items: Vec<Value> = serde_json::from_str(scan["items"].as_str().unwrap()).unwrap();
    assert_eq!(items.len(), 1);
    assert_eq!(
        PathBuf::from(items[0]["path"].as_str().unwrap()),
        dunce::canonicalize(&file).unwrap()
    );
    let id = items[0]["id"].as_str().unwrap();
    let confirm = json!({"op":"confirmPlan","revision":scan["revision"],"ids":[id]});
    assert_eq!(run(confirm.clone()).unwrap(), true);
    assert!(
        run(json!({"op":"confirmPlan","revision":scan["revision"],"ids":["unknown"]})).is_err()
    );
    assert!(run(json!({"op":"confirmPlan","revision":"expired","ids":[id]})).is_err());
    fs::write(&file, "edited").unwrap();
    assert!(run(confirm).is_err());
}

#[test]
fn first_task_reclassifies_a_date_folder_and_scope_change_never_returns_a_delta() {
    let f = Fixture::new();
    f.file("2026-12-03/普通文件.md", "a");
    let previous = catalog::scan(&f.root, false, "both", &f.codex).unwrap();
    assert_eq!(previous.len(), 1);
    let item = f.file("2026-12-03/第一稿/outputs/月亮.jpg", "b");
    let next = catalog::update(&f.root, false, "both", &previous, &[item].into()).unwrap();
    assert!(next.is_none());
    let next = catalog::scan(&f.root, false, "both", &f.codex).unwrap();
    assert_eq!(next.len(), 1);
    assert_eq!(next[0].name, "月亮.jpg");
    let s = Session::new(f.profile());
    let run = |v| {
        s.run(serde_json::from_value::<Request>(v).unwrap())
            .unwrap()
    };
    let first = run(json!({"op":"scan","scope":"both","delta":true}));
    let fresh =
        run(json!({"op":"scan","scope":"outputs","delta":true,"revision":first["revision"]}));
    assert!(fresh.get("items").is_some());
    assert!(fresh.get("base").is_none());
}

fn session_header(f: &Fixture, id: &str, source: &str) -> PathBuf {
    let folder = f.codex.join("sessions/2026/11/01");
    fs::create_dir_all(&folder).unwrap();
    let path = folder.join(format!("rollout-{id}.jsonl"));
    let data = json!({"type":"session_meta","payload":{
        "id":id, "source":source, "cwd":f.root.join("2026-11-01/demo")
    }});
    fs::write(&path, format!("{data}\nignored body\n")).unwrap();
    path
}

fn delta(s: &Session, revision: &Value) -> Value {
    s.run(
        serde_json::from_value(
            json!({"op":"scan","scope":"both","delta":true,"revision":revision}),
        )
        .unwrap(),
    )
    .unwrap()
}

// A watcher can deliver trailing notifications for fixture creation after the
// first scan. Finish startup before measuring an isolated metadata change.
fn stable_revision(s: &Session, first: &Value) -> Value {
    use std::time::{Duration, Instant};

    let revision = first["revision"].clone();
    assert_eq!(first["unreadable"], 0, "{first}");
    // One empty batch can precede several delayed directory notifications on
    // Windows. Wait for a quiet interval, never retry the measured operation.
    let start = Instant::now();
    let mut quiet = start;
    catalog::take_info_calls();
    while quiet.elapsed() < Duration::from_millis(250) {
        assert!(
            start.elapsed() < Duration::from_secs(5),
            "fixture still busy"
        );
        std::thread::sleep(Duration::from_millis(50));
        assert_eq!(delta(s, &revision)["unchanged"], true);
        if catalog::take_info_calls() != 0 {
            quiet = Instant::now();
        }
    }
    revision
}

#[test]
fn live_metadata_detects_first_header_ambiguity_archive_and_removal() {
    let f = Fixture::new();
    f.file("2026-11-01/demo/outputs/site.html", "<title>海平面</title>");
    let s = Session::new(f.profile());
    let first = delta(&s, &json!(""));
    let initial: Vec<Value> = serde_json::from_str(first["items"].as_str().unwrap()).unwrap();
    assert_eq!(initial[0]["thread"], "");
    let mut rev = stable_revision(&s, &first);
    let mut check = |expected: &str, changed: bool| {
        catalog::take_info_calls();
        let reply = delta(&s, &rev);
        assert_eq!(
            catalog::take_info_calls(),
            0,
            "metadata must not rescan output files"
        );
        if changed {
            assert_eq!(reply["updated"][0]["thread"], expected, "{reply}");
            assert_eq!(reply["updated"][0]["title"], "海平面");
            rev = reply["revision"].clone();
        } else {
            assert_eq!(reply["unchanged"], true);
        }
        assert_eq!(
            catalog::scan(&f.root, true, "both", &f.codex).unwrap()[0].thread,
            expected
        );
    };
    let a = uuid::Uuid::new_v4().to_string();
    let b = uuid::Uuid::new_v4().to_string();
    let one = session_header(&f, &a, "desktop");
    check(&a, true);
    session_header(&f, &uuid::Uuid::new_v4().to_string(), "subagent");
    check(&a, false);
    let two = session_header(&f, &b, "cli");
    check("", true);
    let archive = f.codex.join("archived_sessions");
    fs::create_dir(&archive).unwrap();
    let saved = archive.join(one.file_name().unwrap());
    fs::rename(&one, &saved).unwrap();
    check("", false);
    fs::remove_file(two).unwrap();
    check(&a, true);
    fs::remove_file(saved).unwrap();
    check("", true);
    // The directory entry can arrive before the first line is written.
    fs::write(&one, "").unwrap();
    check("", false);
    session_header(&f, &a, "desktop");
    check(&a, true);
}

#[test]
fn live_metadata_titles_are_independent_of_file_reads() {
    use std::io::Write;
    let f = Fixture::new();
    f.file("2026-11-01/demo/outputs/site.html", "<title>海平面</title>");
    f.file("2026-11-01/demo/outputs/图集/one.jpg", "a");
    f.file("2026-11-02/别处/outputs/no.md", "b");
    let id = uuid::Uuid::new_v4().to_string();
    session_header(&f, &id, "desktop");
    let index = f.codex.join("session_index.jsonl");
    let row = |title: &str| json!({"id":id,"thread_name":title}).to_string();
    fs::write(&index, row("画册")).unwrap();
    let s = Session::new(f.profile());
    let mut rev = stable_revision(&s, &delta(&s, &json!("")));
    let mut check = |name: Option<&str>| {
        catalog::take_info_calls();
        let reply = delta(&s, &rev);
        assert_eq!(
            catalog::take_info_calls(),
            0,
            "title change {name:?}: {reply}"
        );
        if let Some(name) = name {
            let items = reply["updated"].as_array().unwrap();
            assert_eq!(items.len(), 3);
            assert!(items
                .iter()
                .all(|v| v["title"] == name && v["thread"] == id));
            rev = reply["revision"].clone();
        } else {
            assert_eq!(reply["unchanged"], true);
        }
    };
    let append = |text: &str| {
        fs::OpenOptions::new()
            .append(true)
            .open(&index)
            .unwrap()
            .write_all(text.as_bytes())
            .unwrap()
    };
    append(&format!(
        "\n{}\n",
        json!({"id":uuid::Uuid::new_v4().to_string(),"thread_name":"无关"})
    ));
    check(None);
    let title = row("新题");
    let end = title.len() - 1;
    append(&title[..end]);
    check(None);
    append(&title[end..]);
    check(Some("新题"));
    let new = f.codex.join("new.jsonl");
    fs::write(
        &new,
        format!("{}\n{}\n", row("重写"), row("本次重写的标题")),
    )
    .unwrap();
    fs::remove_file(&index).unwrap();
    fs::rename(&new, &index).unwrap();
    check(Some("本次重写的标题"));
    fs::remove_file(&index).unwrap();
    check(Some("海平面"));
}

#[test]
fn live_metadata_plain_edit_reads_only_touched_files() {
    let f = Fixture::new();
    let files: Vec<_> = (0..120)
        .map(|i| f.file(&format!("2026-11-01/demo/outputs/{i}.md"), "旧"))
        .collect();
    let scan = || catalog::scan(&f.root, true, "both", &f.codex).unwrap();
    let old = scan();
    let paths = [files[0].clone(), files[119].clone()];
    for path in &paths {
        fs::write(path, "已编辑").unwrap();
    }
    catalog::take_info_calls();
    let next = catalog::update(&f.root, true, "both", &old, &paths.clone().into())
        .unwrap()
        .unwrap();
    assert_eq!(
        catalog::take_info_calls(),
        paths.len(),
        "in-place file updates"
    );
    #[cfg(windows)]
    {
        // Exercise the opposite spelling to the watcher as well as mixed input.
        let alternate = paths
            .iter()
            .map(|path| PathBuf::from(path.to_str().unwrap().replace('\\', "/")))
            .collect();
        let again = catalog::update(&f.root, true, "both", &old, &alternate)
            .unwrap()
            .unwrap();
        assert_eq!(catalog::take_info_calls(), paths.len());
        assert_eq!(again.items, next.items);
    }
    assert_eq!(next.items, scan());
    // A replaced file needs the conservative project path, even with the same name.
    let other = f.file("replacement.md", "替换");
    fs::remove_file(&files[0]).unwrap();
    fs::rename(&other, &files[0]).unwrap();
    catalog::take_info_calls();
    let latest = catalog::update(
        &f.root,
        true,
        "both",
        &next.items,
        &[files[0].clone()].into(),
    )
    .unwrap()
    .unwrap();
    assert!(catalog::take_info_calls() >= files.len());
    assert_eq!(latest.items, scan());
}

#[test]
fn live_metadata_wakes_the_view_and_rejects_an_outdated_conversation() {
    use std::{
        sync::mpsc,
        time::{Duration, Instant},
    };
    let f = Fixture::new();
    f.file("2026-11-01/demo/outputs/story.txt", "海岸");
    let first = uuid::Uuid::new_v4().to_string();
    session_header(&f, &first, "desktop");
    let s = Session::new(f.profile());
    let (tx, rx) = mpsc::channel();
    s.on_change(move || {
        let _ = tx.send(());
    });
    let start = delta(&s, &json!(""));
    let items = catalog::scan(&f.root, true, "both", &f.codex).unwrap();
    assert!(catalog::Links::current(&f.codex, &items, &items[0]));
    session_header(&f, &uuid::Uuid::new_v4().to_string(), "cli");
    assert!(!catalog::Links::current(&f.codex, &items, &items[0]));
    let deadline = Instant::now() + Duration::from_secs(8);
    loop {
        rx.recv_timeout(deadline.saturating_duration_since(Instant::now()))
            .expect("session notification");
        let reply = delta(&s, &start["revision"]);
        if reply["unchanged"] != true {
            assert_eq!(reply["updated"][0]["thread"], "");
            break;
        }
    }
}
