use super::Info;
use serde_json::Value;
use std::{
    ffi::{c_char, CStr, CString},
    path::Path,
    process::Command,
};

extern "C" {
    fn shizuo_attach(pointer: *mut std::ffi::c_void);
    fn shizuo_quick_look(path: *const c_char);
    #[cfg(feature = "smoke")]
    fn shizuo_test_menu();
    fn shizuo_profile_tag(path: *const c_char) -> *mut c_char;
    fn shizuo_metadata(
        path: *const c_char,
        root: *const c_char,
        stamp: *mut f64,
        bytes: *mut i64,
        local: *mut bool,
    ) -> *mut c_char;
    fn shizuo_preview(path: *const c_char, edge: i32) -> *mut c_char;
    fn shizuo_read(path: *const c_char) -> *mut c_char;
    #[cfg(not(feature = "smoke"))]
    fn shizuo_legacy(key: *const c_char) -> *mut c_char;
    fn shizuo_free(value: *mut c_char);
    fn shizuo_clipboard_version() -> i64;
    fn shizuo_copy(expected: i64, data: *const c_char, files: bool) -> bool;
}

pub fn attach(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    window.with_webview(|view| unsafe { shizuo_attach(view.inner()) })
}
#[cfg(feature = "smoke")]
pub fn test_menu() {
    unsafe { shizuo_test_menu() }
}

// All strings returned by the Swift bridge are owned strdup allocations.
unsafe fn take(value: *mut c_char) -> Option<String> {
    if value.is_null() {
        return None;
    }
    let result = unsafe { CStr::from_ptr(value) }
        .to_str()
        .ok()
        .map(str::to_owned);
    unsafe { shizuo_free(value) };
    result
}

pub fn profile_tag(path: &str) -> String {
    CString::new(path)
        .ok()
        .and_then(|p| unsafe { take(shizuo_profile_tag(p.as_ptr())) })
        .unwrap_or_else(|| path.to_owned())
}
pub fn info(path: &Path, root: &str) -> Option<Info> {
    let path = CString::new(path.to_str()?).ok()?;
    let root = CString::new(root).ok()?;
    let (mut stamp, mut size, mut local) = (0.0, 0, false);
    let identity = unsafe {
        take(shizuo_metadata(
            path.as_ptr(),
            root.as_ptr(),
            &mut stamp,
            &mut size,
            &mut local,
        ))
    }?;
    Some(Info {
        folder: size < 0,
        modified: stamp,
        bytes: size.max(0) as u64,
        identity: (!identity.is_empty()).then_some(identity),
        local,
    })
}
#[cfg(not(feature = "smoke"))]
pub fn legacy(key: &str) -> Option<String> {
    let key = CString::new(key).ok()?;
    unsafe { take(shizuo_legacy(key.as_ptr())) }
}
pub fn preview(path: &Path, edge: u32) -> Option<String> {
    let path = CString::new(path.to_str()?).ok()?;
    unsafe { take(shizuo_preview(path.as_ptr(), edge as i32)) }
}
pub fn read(path: &Path) -> Option<Value> {
    let path = CString::new(path.to_str()?).ok()?;
    let data = unsafe { take(shizuo_read(path.as_ptr())) }?;
    serde_json::from_str(&data).ok()
}
pub fn clipboard_version() -> i64 {
    unsafe { shizuo_clipboard_version() }
}
pub fn copy(expected: i64, paths: &[String], text: Option<&str>) -> bool {
    let data = match text {
        Some(s) => s.to_owned(),
        None => serde_json::to_string(paths).unwrap(),
    };
    CString::new(data)
        .is_ok_and(|value| unsafe { shizuo_copy(expected, value.as_ptr(), text.is_none()) })
}
pub fn open(target: &str, reveal: bool, quick: bool) -> bool {
    if quick {
        return CString::new(target).is_ok_and(|path| {
            unsafe { shizuo_quick_look(path.as_ptr()) };
            true
        });
    }
    let mut command = Command::new("/usr/bin/open");
    if reveal {
        command.arg("-R");
    }
    command
        .arg(target)
        .status()
        .is_ok_and(|status| status.success())
}
pub fn executable(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    path.metadata()
        .is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
}
