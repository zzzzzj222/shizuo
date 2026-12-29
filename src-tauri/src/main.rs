#![cfg_attr(
    all(not(debug_assertions), not(feature = "smoke")),
    windows_subsystem = "windows"
)]
mod catalog;
mod media;
mod native;
mod profiles;
mod session;
#[cfg(test)]
mod tests;
mod transfer;
mod watch;

use serde_json::{json, Value};
use session::{Request, Session};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use tauri::{
    AppHandle, Manager, RunEvent, State, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
#[cfg(feature = "smoke")]
use tauri_plugin_single_instance as _;

#[derive(Default)]
struct Lifecycle {
    ready: AtomicBool,
    closing: AtomicBool,
    allow_exit: AtomicBool,
}

fn trusted(url: &tauri::Url) -> bool {
    let local = match (url.scheme(), url.host_str()) {
        ("tauri", Some("localhost")) => cfg!(target_os = "macos"),
        ("http" | "https", Some("tauri.localhost")) => cfg!(windows),
        _ => false,
    };
    local && matches!(url.path(), "/" | "/index.html")
}
#[tauri::command]
async fn local(
    window: WebviewWindow,
    req: Request,
    session: State<'_, Arc<Session>>,
    life: State<'_, Lifecycle>,
) -> Result<Value, String> {
    if window.label() != "main" || !window.url().is_ok_and(|url| trusted(&url)) {
        return Err("无法识别此操作".into());
    }
    let session = session.inner().clone();
    match req.op.as_str() {
        "drag" => {
            window.start_dragging().map_err(|_| "无法拖动窗口")?;
            Ok(json!(true))
        }
        "load" => {
            session.on_change(move || {
                let _ = window.eval("window.libraryChanged?.()");
            });
            life.ready.store(true, Ordering::SeqCst);
            blocking(move || session.run(req)).await
        }
        "importPlan" | "exportPlan" => {
            let export = req.op == "exportPlan";
            let Some(path) = plan_path(&window, export).await else {
                return Ok(Value::Bool(false));
            };
            blocking(move || {
                if export {
                    transfer::write(&path, &req.data)
                } else {
                    transfer::read(&path)
                }
            })
            .await
        }
        "source" => {
            let folder = if req.reset {
                None
            } else {
                let file = rfd::AsyncFileDialog::new()
                    .set_parent(&window)
                    .set_title("选择作品资料库")
                    .pick_folder()
                    .await;
                let Some(file) = file else {
                    return Ok(Value::Bool(false));
                };
                Some(file.path().to_owned())
            };
            blocking(move || session.select(folder)).await
        }
        "finish" => {
            if !life.closing.load(Ordering::SeqCst) {
                return Err("没有待处理的退出请求".into());
            }
            let ok = req.data == "saved";
            if ok || discard_dialog(&window).await {
                life.allow_exit.store(true, Ordering::SeqCst);
                window.app_handle().exit(0);
            } else {
                life.closing.store(false, Ordering::SeqCst);
            }
            Ok(Value::Null)
        }
        #[cfg(feature = "smoke")]
        "smoke" => {
            eprintln!("SMOKE {}", req.data);
            if req.data == "Contrast mode" {
                return Ok(json!(
                    std::env::var("SHIZUO_TEST_CONTRAST").unwrap_or_default()
                ));
            }
            #[cfg(target_os = "macos")]
            if req.data == "Select All" {
                native::test_menu();
            }
            if req.data.starts_with("FAIL") {
                life.allow_exit.store(true, Ordering::SeqCst);
                window.app_handle().exit(1);
            } else if matches!(
                req.data.as_str(),
                "PASS create" | "PASS review" | "PASS erase"
            ) {
                window.close().map_err(|_| "无法关闭窗口")?;
            } else if req.data == "PASS reopen" || req.data.starts_with("PASS contrast ") {
                window.app_handle().exit(0);
            }
            // Never change a developer's system clipboard on Windows.
            Ok(json!(
                !cfg!(windows)
                    || std::env::var("RUNNER_ENVIRONMENT").as_deref() == Ok("github-hosted")
            ))
        }
        _ => blocking(move || session.run(req)).await,
    }
}
#[cfg(not(feature = "smoke"))]
async fn plan_path(window: &WebviewWindow, export: bool) -> Option<std::path::PathBuf> {
    let dialog = rfd::AsyncFileDialog::new()
        .set_parent(window)
        .add_filter("拾作方案", &["shizuo"]);
    let file = if export {
        dialog
            .set_title("导出方案到新文件")
            .set_file_name("拾作方案.shizuo")
            .save_file()
            .await
    } else {
        dialog.set_title("导入拾作方案").pick_file().await
    };
    file.map(|chosen| chosen.path().to_owned())
}

// Replace only the OS picker in isolated builds. Exercise the same native
// validation, on-disk format, relinking and persistence through the WebView.
#[cfg(feature = "smoke")]
async fn plan_path(_: &WebviewWindow, _: bool) -> Option<std::path::PathBuf> {
    let home = std::path::PathBuf::from(std::env::var_os("SHIZUO_SMOKE_HOME")?);
    home.join("fixture.marker")
        .is_file()
        .then(|| home.join("海岸线.shizuo"))
}
async fn blocking<F>(job: F) -> Result<Value, String>
where
    F: FnOnce() -> Result<Value, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(job)
        .await
        .map_err(|_| "无法读取此文件，请重试".to_owned())?
}
async fn discard_dialog(window: &WebviewWindow) -> bool {
    use rfd::{AsyncMessageDialog, MessageButtons, MessageDialogResult, MessageLevel};
    let result = AsyncMessageDialog::new()
        .set_parent(window)
        .set_title("还有本地记录未保存")
        .set_description("确定要放弃未保存的修改并退出吗？取消后可以返回拾作重试或复制文字。")
        .set_level(MessageLevel::Warning)
        .set_buttons(MessageButtons::YesNo)
        .show()
        .await;
    result == MessageDialogResult::Yes
}
fn request_close(app: &AppHandle) {
    let life = app.state::<Lifecycle>();
    if life.closing.swap(true, Ordering::SeqCst) {
        return;
    }
    if let Some(window) = app.get_webview_window("main") {
        if life.ready.load(Ordering::SeqCst) {
            if window.eval("window.shizuoClose()").is_err() {
                life.closing.store(false, Ordering::SeqCst);
            }
            return;
        }
    }
    life.allow_exit.store(true, Ordering::SeqCst);
    app.exit(0);
}
fn main() {
    let profiles = match profiles::Profiles::system() {
        Ok(p) => p,
        Err(error) => {
            eprintln!("{error}");
            #[cfg(not(feature = "smoke"))]
            rfd::MessageDialog::new()
                .set_title("无法打开拾作")
                .set_description(error)
                .set_level(rfd::MessageLevel::Error)
                .show();
            std::process::exit(1);
        }
    };
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.enable_macos_default_menu(false);
    #[cfg(not(feature = "smoke"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
        }
    }));
    let app = builder
        .manage(Arc::new(Session::new(profiles)))
        .manage(Lifecycle::default())
        .invoke_handler(tauri::generate_handler![local])
        .setup(|app| {
            let config = &app.config().app.windows[0];
            let mut builder =
                WebviewWindowBuilder::from_config(app, config)?.on_navigation(trusted);
            if let Some(monitor) = app.primary_monitor()? {
                let size = monitor
                    .work_area()
                    .size
                    .to_logical::<f64>(monitor.scale_factor());
                let top = if cfg!(windows) { 58. } else { 36. };
                builder = builder.inner_size(
                    (size.width - 40.).clamp(790., 1260.),
                    (size.height - top).clamp(535., 838.),
                );
            }
            #[cfg(windows)]
            let builder = builder.browser_accelerator_keys(false);
            let builder = builder.incognito(true);
            #[cfg(feature = "smoke")]
            let builder = builder.visible(false).on_page_load(|w, p| {
                if p.event() == tauri::webview::PageLoadEvent::Finished {
                    let _ = w.eval(include_str!("../../Tests/desktop-smoke.js"));
                }
            });
            let _window = builder.build()?;
            #[cfg(target_os = "macos")]
            native::attach(&_window)?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("无法初始化拾作");
    app.run(|app, event| match event {
        RunEvent::WindowEvent {
            event: WindowEvent::CloseRequested { api, .. },
            ..
        } => {
            api.prevent_close();
            request_close(app);
        }
        RunEvent::ExitRequested { api, .. }
            if !app.state::<Lifecycle>().allow_exit.load(Ordering::SeqCst) =>
        {
            api.prevent_exit();
            request_close(app);
        }
        _ => {}
    });
}
