#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder,
};

const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";

/// Fetch proxy for the chat reader (webview fetch is blocked by CORS). YouTube only.
#[tauri::command]
async fn http(url: String, body: Option<String>, client: tauri::State<'_, reqwest::Client>) -> Result<String, String> {
    if !url.starts_with("https://www.youtube.com/") {
        return Err("blocked url".into());
    }
    let req = match body {
        Some(b) => client.post(&url).header("content-type", "application/json").body(b),
        None => client.get(&url),
    };
    let res = req.send().await.map_err(|e| e.to_string())?;
    let status = res.status();
    if !status.is_success() {
        return Err(format!("HTTP {status}"));
    }
    res.text().await.map_err(|e| e.to_string())
}

#[tauri::command]
fn toggle_overlay(app: AppHandle) {
    if let Some(w) = app.get_webview_window("overlay") {
        let _ = if w.is_visible().unwrap_or(true) { w.hide() } else { w.show() };
    }
}

/// The settings window is destroyed on close (saves RAM) and rebuilt from the tray.
fn open_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        return;
    }
    let _ = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Chatlive")
        .inner_size(480.0, 720.0)
        .min_inner_size(440.0, 480.0)
        .decorations(false)
        .center()
        .content_protected(true)
        .build();
}

fn main() {
    tauri::Builder::default()
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::POSITION | tauri_plugin_window_state::StateFlags::SIZE,
                )
                .build(),
        )
        .manage(reqwest::Client::builder().user_agent(UA).build().expect("http client"))
        .invoke_handler(tauri::generate_handler![http, toggle_overlay])
        .setup(|app| {
            let menu = Menu::with_items(
                app,
                &[
                    &MenuItem::with_id(app, "settings", "ตั้งค่า", true, None::<&str>)?,
                    &MenuItem::with_id(app, "overlay", "แสดง / ซ่อนแชท", true, None::<&str>)?,
                    &MenuItem::with_id(app, "lock", "ล็อก / ปลดล็อกแชท", true, None::<&str>)?,
                    &MenuItem::with_id(app, "quit", "ออกจากโปรแกรม", true, None::<&str>)?,
                ],
            )?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Chatlive")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "settings" => open_main(app),
                    "overlay" => toggle_overlay(app.clone()),
                    "lock" => {
                        let _ = app.emit("toggle-lock", ());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, e| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                        open_main(tray.app_handle());
                    }
                })
                .build(app)?;
            open_main(app.handle());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Chatlive");
}
