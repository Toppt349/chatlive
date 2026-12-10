#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";

/// Fetch proxy for the chat reader (webview fetch is blocked by CORS). YouTube only.
#[tauri::command]
async fn http(
    url: String,
    body: Option<String>,
    client: tauri::State<'_, reqwest::Client>,
) -> Result<String, String> {
    if !url.starts_with("https://www.youtube.com/") {
        return Err("blocked url".into());
    }
    let req = match body {
        Some(b) => client
            .post(&url)
            .header("content-type", "application/json")
            .body(b),
        None => client.get(&url),
    };
    let res = req.send().await.map_err(|e| e.to_string())?;
    let status = res.status();
    if !status.is_success() {
        return Err(format!("HTTP {status}"));
    }
    res.text().await.map_err(|e| e.to_string())
}

/// Same for every window (they share one WebView2 environment). Keeps Tauri's defaults and lets the overlay play alert sounds without a click.
pub const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required";

#[tauri::command]
async fn check_update(app: AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let update = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    Ok(update.map(|u| u.version))
}

/// Downloads the signed installer, runs it and restarts into the new version.
#[tauri::command]
async fn install_update(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_updater::UpdaterExt;
    let update = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    if let Some(u) = update {
        u.download_and_install(|_, _| {}, || {})
            .await
            .map_err(|e| e.to_string())?;
        app.restart();
    }
    Ok(())
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> bool {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_autostart(app: AppHandle, on: bool) -> Result<(), String> {
    use tauri_plugin_autostart::ManagerExt;
    let l = app.autolaunch();
    if on { l.enable() } else { l.disable() }.map_err(|e| e.to_string())
}

#[tauri::command]
fn toggle_overlay(app: AppHandle) {
    if let Some(w) = app.get_webview_window("overlay") {
        let _ = if w.is_visible().unwrap_or(true) {
            w.hide()
        } else {
            w.show()
        };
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
    // Building a window inside an event handler can deadlock on Windows, so do it on its own thread.
    let app = app.clone();
    std::thread::spawn(move || {
        let _ = WebviewWindowBuilder::new(&app, "main", WebviewUrl::App("index.html".into()))
            .title("Chatlive")
            .inner_size(480.0, 720.0)
            .min_inner_size(440.0, 480.0)
            .decorations(false)
            .center()
            .content_protected(true)
            .additional_browser_args(BROWSER_ARGS)
            .build();
    });
}

fn main() {
    tauri::Builder::default()
        // must be the first plugin: a second launch only brings up the settings of the running app
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            open_main(app)
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::POSITION
                        | tauri_plugin_window_state::StateFlags::SIZE,
                )
                .build(),
        )
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .manage(
            reqwest::Client::builder()
                .user_agent(UA)
                .timeout(std::time::Duration::from_secs(20))
                .build()
                .expect("http client"),
        )
        .invoke_handler(tauri::generate_handler![
            http,
            toggle_overlay,
            check_update,
            install_update,
            get_autostart,
            set_autostart
        ])
        .setup(|app| {
            let menu = Menu::with_items(
                app,
                &[
                    &MenuItem::with_id(app, "settings", "ตั้งค่า", true, None::<&str>)?,
                    &MenuItem::with_id(
                        app,
                        "overlay",
                        "แสดง / ซ่อนแชท (Ctrl+Alt+H)",
                        true,
                        None::<&str>,
                    )?,
                    &MenuItem::with_id(
                        app,
                        "lock",
                        "ล็อก / ปลดล็อกแชท (Ctrl+Alt+L)",
                        true,
                        None::<&str>,
                    )?,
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
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = e
                    {
                        open_main(tray.app_handle());
                    }
                })
                .build(app)?;
            // ignored errors: another program already owns that hotkey; the tray menu still works
            let keys = app.global_shortcut();
            let _ = keys.on_shortcut("Ctrl+Alt+L", |app, _, e| {
                if e.state() == ShortcutState::Pressed {
                    let _ = app.emit("toggle-lock", ());
                }
            });
            let _ = keys.on_shortcut("Ctrl+Alt+H", |app, _, e| {
                if e.state() == ShortcutState::Pressed {
                    toggle_overlay(app.clone());
                }
            });
            // launched by Windows at sign-in: only the chat overlay, no settings window
            if !std::env::args().any(|a| a == "--autostart") {
                open_main(app.handle());
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Chatlive");
}
