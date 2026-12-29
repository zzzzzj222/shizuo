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
