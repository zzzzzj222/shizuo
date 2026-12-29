//! A portable plan is untrusted data, never a list of paths to open.
//! Only native file dialogs provide the import/export destination.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{fs, io::Write, path::Path};

const LIMIT: usize = 4 * 1024 * 1024;
const INVALID: &str = "方案格式不正确或版本不受支持，请选择拾作导出的 .shizuo 文件";
const LARGE: &str = "方案超过 4 MB 或 10,000 份引用，请拆分后再试";
const WRITE: &str = "无法写入方案，请检查目标位置和访问权限";

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Slot {
    name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    note: Option<String>,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Plan {
    format: String,
    version: u32,
    title: String,
    draft: String,
    files: Vec<Slot>,
}
fn valid_text(s: &str, limit: usize) -> bool {
    !s.contains('\0') && s.encode_utf16().count() <= limit
}
fn parse(bytes: &[u8]) -> Result<Plan, String> {
    if bytes.len() > LIMIT {
        return Err(LARGE.into());
    }
    let plan: Plan = serde_json::from_slice(bytes).map_err(|_| INVALID)?;
    if plan.files.len() > 10_000 {
        return Err(LARGE.into());
    }
    if plan.format != "shizuo.plan"
        || plan.version != 1
        || plan.files.is_empty()
        || plan.title.trim().is_empty()
        || !valid_text(&plan.title, 60)
        || plan.title.chars().any(char::is_control)
        || !valid_text(&plan.draft, 3000)
    {
        return Err(INVALID.into());
    }
    for slot in &plan.files {
        let name = &slot.name;
        if name.trim().is_empty()
            || matches!(name.as_str(), "." | "..")
            || name.contains(['/', '\\', ':'])
            || name.chars().any(char::is_control)
            || !valid_text(name, 512)
            || slot
                .note
                .as_ref()
                .is_some_and(|note| !valid_text(note, 600))
        {
            return Err("方案中的文件名或备注无效，请检查是否含有路径或超长文字".into());
        }
    }
    Ok(plan)
}
fn check_extension(path: &Path) -> Result<(), String> {
    if path
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("shizuo"))
    {
        Ok(())
    } else {
        Err("请选择以 .shizuo 结尾的方案文件".into())
    }
}
pub fn read(path: &Path) -> Result<Value, String> {
    check_extension(path)?;
    let error = "无法读取方案，请选择本地的普通文件";
    let meta = fs::symlink_metadata(path).map_err(|_| error)?;
    if !meta.is_file() {
        return Err(error.into());
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return Err(error.into());
        }
    }
    let bytes = crate::catalog::prefix(path, LIMIT as u64 + 1).map_err(|_| error)?;
    Ok(json!(parse(&bytes)?))
}
pub fn write(path: &Path, data: &str) -> Result<Value, String> {
    check_extension(path)?;
    let plan = parse(data.as_bytes())?;
    let bytes = serde_json::to_vec(&plan).map_err(|_| INVALID)?;
    if bytes.len() > LIMIT {
        return Err(LARGE.into());
    }
    let mut tmp =
        tempfile::NamedTempFile::new_in(path.parent().ok_or(WRITE)?).map_err(|_| WRITE)?;
    tmp.write_all(&bytes)
        .and_then(|_| tmp.as_file().sync_all())
        .map_err(|_| WRITE)?;
    tmp.persist_noclobber(path).map_err(|e| {
        if e.error.kind() == std::io::ErrorKind::AlreadyExists {
            "已有同名文件，原文件已保留，请换个名称"
        } else {
            WRITE
        }
    })?;
    Ok(Value::Bool(true))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn round_trip_preserves_numbering_without_copying_local_metadata() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("作品.shizuo");
        let plan = json!({"format":"shizuo.plan","version":1,"title":"春季","draft":"第一份保持不变\n参考第二份","files":[{"name":"海报.png"},{"name":"海报.png","note":"青绿"}]});
        assert_eq!(write(&path, &plan.to_string()).unwrap(), true);
        assert_eq!(read(&path).unwrap(), plan);
        let mut changed = plan.clone();
        changed["draft"] = json!("覆盖");
        assert!(write(&path, &changed.to_string()).is_err());
        assert_eq!(read(&path).unwrap(), plan);
        assert!(write(&path.with_extension("txt"), &plan.to_string()).is_err());
        #[cfg(unix)]
        {
            let link = temp.path().join("link.shizuo");
            std::os::unix::fs::symlink(&path, &link).unwrap();
            assert!(read(&link).is_err());
        }
    }
    #[test]
    fn malformed_oversized_or_path_carrying_plans_are_rejected() {
        let plan = json!({"format":"shizuo.plan","version":1,"title":"作品","draft":"","files":[{"name":"海报.png"}]});
        for invalid in [
            json!({"name":"x","path":"/Users/name"}),
            json!({"name":"C:\\Users\\a.jpg"}),
            json!({"name":"absolute/file"}),
            json!({"name":".."}),
            json!({"name":"x","note":"🙂".repeat(301)}),
            json!({"name":"x","identity":"local"}),
            json!("x"),
            json!({"name":"bad\nname"}),
        ] {
            let mut data = plan.clone();
            data["files"][0] = invalid;
            assert!(parse(data.to_string().as_bytes()).is_err());
        }
        for (key, v) in [
            ("version", json!(2)),
            ("extra", json!("untrusted")),
            ("files", json!([])),
            ("draft", json!("x".repeat(3001))),
        ] {
            let mut data = plan.clone();
            data[key] = v;
            assert!(parse(data.to_string().as_bytes()).is_err());
        }
        assert!(parse(b"{").is_err());
        assert!(parse(&vec![0u8; LIMIT + 1]).is_err());
    }
}
