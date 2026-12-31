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
pub struct Settings {
    colour: Option<String>,
    personality: Option<String>,
    size: Option<String>,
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

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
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
            quit_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
