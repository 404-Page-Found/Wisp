use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::Manager;

/// Where the window was left, in physical pixels.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct Position {
    x: i32,
    y: i32,
}

/// Everything Wisp remembers between launches. Kept deliberately small; the
/// frontend owns the meaning of each field (see `src/settings.ts`).
#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    colour: Option<String>,
    personality: Option<String>,
    size: Option<String>,
    /// How his bubble is painted.
    bubble: Option<String>,
    /// Light, dark, or whatever the system is doing.
    theme: Option<String>,
    /// True once the first-run personality question has been answered.
    picker_seen: Option<bool>,
    /// Read leniently: a position that is not two integers is dropped, rather
    /// than taking the whole settings file (colour, personality, size) with it.
    #[serde(default, deserialize_with = "lenient_position")]
    position: Option<Position>,
}

fn lenient_position<'de, D>(deserializer: D) -> Result<Option<Position>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    Ok(value.and_then(|value| serde_json::from_value(value).ok()))
}

fn settings_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|error| error.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir.join("settings.json"))
}

#[tauri::command]
fn load_settings(app: tauri::AppHandle) -> Result<Settings, String> {
    let path = settings_path(&app)?;
    match std::fs::read_to_string(path) {
        Ok(contents) => serde_json::from_str(&contents).map_err(|error| error.to_string()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Settings::default()),
        Err(error) => Err(error.to_string()),
    }
}

#[tauri::command]
fn save_settings(app: tauri::AppHandle, settings: Settings) -> Result<(), String> {
    let path = settings_path(&app)?;
    let contents = serde_json::to_string_pretty(&settings).map_err(|error| error.to_string())?;
    std::fs::write(path, contents).map_err(|error| error.to_string())
}

/// Bring the settings window back. It is created hidden and hidden again when
/// closed, so opening it a second time is instant and keeps its last state.
#[tauri::command]
fn open_settings(app: tauri::AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("settings")
        .ok_or_else(|| "the settings window is missing".to_string())?;
    window.show().map_err(|error| error.to_string())?;
    window.set_focus().map_err(|error| error.to_string())
}

/// The app Page is working in, by process name only.
///
/// No window titles, no file names, nothing that could be work content: this is
/// the cheapest rung of the roadmap's consent ladder. `None` means the platform
/// cannot answer, and the pet then never reacts to a window change.
#[tauri::command]
fn active_app() -> Option<String> {
    platform::active_app_name()
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

#[cfg(windows)]
mod platform {
    use std::ffi::c_void;

    /// Enough for any executable path Windows will hand back here.
    const MAX_PATH_UNITS: usize = 512;
    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;

    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetForegroundWindow() -> *mut c_void;
        fn GetWindowThreadProcessId(window: *mut c_void, process_id: *mut u32) -> u32;
    }

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn OpenProcess(access: u32, inherit: i32, process_id: u32) -> *mut c_void;
        fn QueryFullProcessImageNameW(
            process: *mut c_void,
            flags: u32,
            buffer: *mut u16,
            size: *mut u32,
        ) -> i32;
        fn CloseHandle(handle: *mut c_void) -> i32;
    }

    pub fn active_app_name() -> Option<String> {
        // Every call below either returns a value we check or leaves us with
        // nothing to report, which is the quiet answer rather than an error.
        unsafe {
            let window = GetForegroundWindow();
            if window.is_null() {
                return None;
            }
            let mut process_id = 0u32;
            GetWindowThreadProcessId(window, &mut process_id);
            if process_id == 0 {
                return None;
            }
            let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, process_id);
            if process.is_null() {
                return None;
            }
            let mut buffer = [0u16; MAX_PATH_UNITS];
            let mut length = buffer.len() as u32;
            let ok = QueryFullProcessImageNameW(process, 0, buffer.as_mut_ptr(), &mut length);
            CloseHandle(process);
            if ok == 0 || length == 0 {
                return None;
            }
            let path = String::from_utf16_lossy(&buffer[..length as usize]);
            app_name(&path)
        }
    }

    /// `C:\…\Code.exe` is `code`. The file stem is the app; nothing else of the
    /// path is kept.
    fn app_name(path: &str) -> Option<String> {
        let stem = std::path::Path::new(path)
            .file_stem()?
            .to_string_lossy()
            .to_lowercase();
        if stem.is_empty() { None } else { Some(stem) }
    }
}

#[cfg(not(windows))]
mod platform {
    /// No foreground-app read on this platform yet, so he never reacts to one.
    pub fn active_app_name() -> Option<String> {
        None
    }
}

pub fn run() {
    tauri::Builder::default()
        // Start-at-login is owned by the OS (a Run key on Windows, a LaunchAgent
        // on macOS, an autostart entry on Linux), so the plugin writes and reads
        // that entry rather than Wisp keeping a copy that could drift from it.
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            load_settings,
            save_settings,
            open_settings,
            active_app,
            quit_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
