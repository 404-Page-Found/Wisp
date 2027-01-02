use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager};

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
    /// The window-titles rung of the consent ladder. Off unless Page says so.
    window_titles: Option<bool>,
    /// The deeper rung: what is in his files. Off unless Page says so.
    file_contents: Option<bool>,
    /// The one master switch: whether he may do things at all.
    allow_actions: Option<bool>,
    /// Shows the diagnostics panel. Off unless Page turns it on.
    developer_mode: Option<bool>,
    /// How the character is drawn: classic or glass.
    skin: Option<String>,
    /// Bring-your-own-key model for the words and for doing what Page asks.
    ai_provider: Option<String>,
    ai_base_url: Option<String>,
    ai_model: Option<String>,
    ai_key: Option<String>,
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

/// One thing he noticed: when, and the app that was in front of Page.
///
/// Deliberately the smallest useful record. The title is only ever filled in when
/// the window-titles rung is switched on, and nothing here is sent anywhere: the
/// file is a line per change, in the app's own data directory.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Observation {
    /// Unix milliseconds.
    at: u64,
    app: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    title: Option<String>,
}

/// How long he keeps what he notices.
const RETENTION_DAYS: u64 = 30;
const DAY_MS: u64 = 24 * 60 * 60 * 1000;

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|since| since.as_millis() as u64)
        .unwrap_or(0)
}

/// Standard base64, so a PNG can ride in JSON without a dependency.
fn base64(data: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((data.len() + 2) / 3 * 4);
    for chunk in data.chunks(3) {
        let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
        out.push(TABLE[(b[0] >> 2) as usize] as char);
        out.push(TABLE[(((b[0] & 0x03) << 4) | (b[1] >> 4)) as usize] as char);
        out.push(if chunk.len() > 1 { TABLE[(((b[1] & 0x0f) << 2) | (b[2] >> 6)) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { TABLE[(b[2] & 0x3f) as usize] as char } else { '=' });
    }
    out
}

fn observations_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|error| error.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir.join("observations.jsonl"))
}

/// Every line he has kept, oldest first. A line that will not parse is skipped
/// rather than taking the rest of the file with it: a half-written last line
/// should cost one observation, not the month.
fn read_observations(path: &Path) -> Vec<Observation> {
    let file = match std::fs::File::open(path) {
        Ok(file) => file,
        Err(_) => return Vec::new(),
    };
    BufReader::new(file)
        .lines()
        .map_while(Result::ok)
        .filter_map(|line| serde_json::from_str::<Observation>(&line).ok())
        .collect()
}

/// Drop anything past the retention window, and rewrite the file only when there
/// was something to drop.
fn prune_observations(path: &Path, now: u64) -> Result<(), String> {
    let kept: Vec<Observation> = read_observations(path)
        .into_iter()
        .filter(|observation| observation.at + RETENTION_DAYS * DAY_MS >= now)
        .collect();
    let total = std::fs::read_to_string(path)
        .map(|contents| contents.lines().filter(|line| !line.is_empty()).count())
        .unwrap_or(0);
    if kept.len() == total {
        return Ok(());
    }
    let mut contents = String::new();
    for observation in &kept {
        contents.push_str(&serde_json::to_string(observation).map_err(|error| error.to_string())?);
        contents.push('\n');
    }
    std::fs::write(path, contents).map_err(|error| error.to_string())
}

#[tauri::command]
fn record_observation(
    app: tauri::AppHandle,
    app_name: String,
    title: Option<String>,
) -> Result<(), String> {
    let path = observations_path(&app)?;
    let at = now_ms();
    let mut line = serde_json::to_string(&Observation {
        at,
        app: app_name,
        title,
    })
    .map_err(|error| error.to_string())?;
    line.push('\n');
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|error| error.to_string())?;
    file.write_all(line.as_bytes())
        .map_err(|error| error.to_string())?;
    prune_observations(&path, at)
}

#[tauri::command]
fn load_observations(app: tauri::AppHandle) -> Result<Vec<Observation>, String> {
    let path = observations_path(&app)?;
    // Pruned on the way out, so the page can never show something he promised to
    // have forgotten.
    prune_observations(&path, now_ms())?;
    Ok(read_observations(&path))
}

#[tauri::command]
fn forget_observations(app: tauri::AppHandle) -> Result<(), String> {
    let path = observations_path(&app)?;
    match std::fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}

/// One thing he is holding for Page: a reminder or a timer, due at an instant.
///
/// The kind is a plain string rather than an enum so a kind added later reads as
/// an unknown kind in an older build instead of failing the whole file.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HeldTask {
    id: String,
    kind: String,
    text: String,
    /// Unix milliseconds.
    due_at: f64,
}

/// A path he keeps an eye on. Only the stamp of the last look is kept: the size
/// and the modification time, never the contents.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Watched {
    id: String,
    path: String,
    name: String,
    #[serde(default)]
    stamp: Option<String>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskFile {
    #[serde(default)]
    held: Vec<HeldTask>,
    #[serde(default)]
    watches: Vec<Watched>,
}

/// What one look at a path found.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileStamp {
    exists: bool,
    modified_ms: u64,
    size: u64,
    /// The last part of the path, which is what he calls it when he speaks.
    name: String,
}

fn tasks_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|error| error.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir.join("tasks.json"))
}

#[tauri::command]
fn load_tasks(app: tauri::AppHandle) -> Result<TaskFile, String> {
    let path = tasks_path(&app)?;
    match std::fs::read_to_string(path) {
        Ok(contents) => serde_json::from_str(&contents).map_err(|error| error.to_string()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(TaskFile::default()),
        Err(error) => Err(error.to_string()),
    }
}

#[tauri::command]
fn save_tasks(app: tauri::AppHandle, tasks: TaskFile) -> Result<(), String> {
    let path = tasks_path(&app)?;
    let contents = serde_json::to_string_pretty(&tasks).map_err(|error| error.to_string())?;
    std::fs::write(path, contents).map_err(|error| error.to_string())
}

/// Look at one path without opening it.
///
/// A watch only has to answer "has this changed?", so this reads the size and
/// the modification time and nothing else. A path that is not there is an
/// answer, not an error: the frontend keeps watching it in case it comes back.
#[tauri::command]
fn file_stamp(path: String) -> FileStamp {
    let named = Path::new(&path);
    let name = named
        .file_name()
        .map(|part| part.to_string_lossy().to_string())
        .filter(|part| !part.is_empty())
        .unwrap_or_else(|| path.clone());
    match std::fs::metadata(named) {
        Ok(metadata) => {
            let modified_ms = metadata
                .modified()
                .ok()
                .and_then(|at| at.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|since| since.as_millis() as u64)
                .unwrap_or(0);
            FileStamp {
                exists: true,
                modified_ms,
                size: metadata.len(),
                name,
            }
        }
        Err(_) => FileStamp {
            exists: false,
            modified_ms: 0,
            size: 0,
            name,
        },
    }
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

/// The page the settings window should open on, when it has been asked for
/// before its page was ready to hear the event.
#[derive(Default)]
struct StartTab(Mutex<Option<String>>);

/// The event the tray uses to send the settings window to a page.
const TAB_EVENT: &str = "wisp:show-tab";

/// Bring the settings window back. It is created hidden and hidden again when
/// closed, so opening it a second time is instant and keeps its last state.
#[tauri::command]
fn open_settings(app: tauri::AppHandle) -> Result<(), String> {
    show_settings(&app, None);
    Ok(())
}

/// The page the tray asked for before this window was listening, taken once.
#[tauri::command]
fn take_start_tab(state: tauri::State<'_, StartTab>) -> Option<String> {
    state.0.lock().ok().and_then(|mut slot| slot.take())
}

/// Show the settings window, on a page if one was named.
///
/// A window that is already up has its page loaded and hears the event. A window
/// that has never been shown may still be loading, so the page waits in state
/// for it to ask on the way up instead.
fn show_settings(app: &tauri::AppHandle, tab: Option<&str>) {
    let Some(window) = app.get_webview_window("settings") else {
        return;
    };
    if let Some(tab) = tab {
        let showing = window.is_visible().unwrap_or(false);
        if showing {
            let _ = window.emit(TAB_EVENT, tab);
        } else if let Some(state) = app.try_state::<StartTab>() {
            if let Ok(mut slot) = state.0.lock() {
                *slot = Some(tab.to_string());
            }
        }
    }
    let _ = window.show();
    let _ = window.set_focus();
}

/// The tray icon: the way back to him.
///
/// A desktop pet has no taskbar entry and can be off the edge of the screen, so
/// without this the only way to quit him would be Task Manager. The tray is the
/// small door that is always there: the settings window, either page, and Quit.
fn build_tray(app: &tauri::AppHandle) -> tauri::Result<()> {
    let settings = MenuItemBuilder::with_id("tray-settings", "Settings\u{2026}").build(app)?;
    let knows = MenuItemBuilder::with_id("tray-knows", "What Wisp knows").build(app)?;
    let reminders = MenuItemBuilder::with_id("tray-reminders", "Reminders").build(app)?;
    let stop = MenuItemBuilder::with_id("tray-stop", "Stop").build(app)?;
    let quit = MenuItemBuilder::with_id("tray-quit", "Quit Wisp").build(app)?;

    let menu = MenuBuilder::new(app)
        .item(&settings)
        .item(&knows)
        .item(&reminders)
        .separator()
        .item(&stop)
        .item(&quit)
        .build()?;

    let mut builder = TrayIconBuilder::with_id("wisp-tray")
        .tooltip("Wisp")
        .menu(&menu)
        // The menu belongs to the right button, which is where a tray menu is
        // expected; a left click is "where are you?" and brings the window up.
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "tray-settings" => show_settings(app, Some("settings")),
            "tray-knows" => show_settings(app, Some("knows")),
            "tray-reminders" => show_settings(app, Some("reminders")),
            "tray-stop" => {
                let _ = app.emit("wisp:stop", ());
            }
            "tray-quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_settings(tray.app_handle(), None);
            }
        });

    // The app's own icon, so the tray shows the same thing the taskbar would.
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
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

/// The front window's title, which is only asked for when the window-titles rung
/// is switched on. `None` means the platform cannot answer.
#[tauri::command]
fn active_title() -> Option<String> {
    platform::active_window_title()
}

/// One thing he did, for the record Page can read back.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActionRecord {
    /// Unix milliseconds.
    at: u64,
    action: String,
    detail: String,
}

fn actions_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|error| error.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir.join("actions.jsonl"))
}

fn read_actions(path: &Path) -> Vec<ActionRecord> {
    let file = match std::fs::File::open(path) {
        Ok(file) => file,
        Err(_) => return Vec::new(),
    };
    BufReader::new(file)
        .lines()
        .map_while(Result::ok)
        .filter_map(|line| serde_json::from_str::<ActionRecord>(&line).ok())
        .collect()
}

/// Append one action to the record, pruned to the same thirty days as the rest.
#[tauri::command]
fn record_action(app: tauri::AppHandle, action: String, detail: String) -> Result<(), String> {
    let path = actions_path(&app)?;
    let at = now_ms();
    let mut line = serde_json::to_string(&ActionRecord { at, action, detail })
        .map_err(|error| error.to_string())?;
    line.push('\n');
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|error| error.to_string())?;
    file.write_all(line.as_bytes())
        .map_err(|error| error.to_string())?;

    let kept: Vec<ActionRecord> = read_actions(&path)
        .into_iter()
        .filter(|record| record.at + RETENTION_DAYS * DAY_MS >= at)
        .collect();
    let mut contents = String::new();
    for record in &kept {
        contents.push_str(&serde_json::to_string(record).map_err(|error| error.to_string())?);
        contents.push('\n');
    }
    std::fs::write(&path, contents).map_err(|error| error.to_string())
}

#[tauri::command]
fn load_actions(app: tauri::AppHandle) -> Result<Vec<ActionRecord>, String> {
    let path = actions_path(&app)?;
    Ok(read_actions(&path))
}

/// Do one named thing, and answer with a short sentence saying what was done.
///
/// The catalogue is deliberately tiny and every arm is a fixed operation: no
/// coordinates, no screen reading, nothing decided here. The action came from
/// the catalogue in the settings window, and the caller has already checked that
/// Page switched it on.
#[tauri::command]
fn perform_action(action: String, target: Option<String>) -> Result<String, String> {
    platform::perform(&action, target.as_deref())
}

/// One model call, bring your own key.
///
/// The request shape is the one each provider publishes: OpenAI-compatible chat
/// completions (OpenAI, OpenRouter, most local servers), Anthropic's messages
/// API, and Google's generateContent. Images ride along as base64 data URLs for
/// the providers that take them that way. The answer is the assistant's text
/// and any tool calls it asked for, as JSON, untouched.
/// One model call, bring your own key.
///
/// Messages and tools arrive in the OpenAI chat shape (the one every provider's
/// docs map to) and are converted here for Anthropic and Google. The answer is
/// normalised to `{ text, toolCalls: [{ id, name, arguments }] }` so the loop on
/// the other side only ever speaks one shape.
#[tauri::command]
fn ai_complete(
    provider: String,
    base_url: Option<String>,
    model: String,
    key: String,
    messages: serde_json::Value,
    tools: Option<serde_json::Value>,
) -> Result<serde_json::Value, String> {
    let provider = provider.to_lowercase();
    let messages = messages.as_array().cloned().unwrap_or_default();
    let tools = tools.unwrap_or(serde_json::Value::Null);
    let base = base_url.filter(|u| !u.trim().is_empty());

    match provider.as_str() {
        "anthropic" => {
            let base = base.unwrap_or_else(|| "https://api.anthropic.com".to_string());
            let url = format!("{}/v1/messages", base.trim_end_matches('/'));
            let mut system = String::new();
            let mut converted = Vec::new();
            for message in &messages {
                let role = message["role"].as_str().unwrap_or("user");
                match role {
                    "system" => system.push_str(message["content"].as_str().unwrap_or("")),
                    "user" => converted.push(serde_json::json!({"role": "user", "content": anthropic_content(&message["content"])})),
                    "assistant" => converted.push(serde_json::json!({"role": "assistant", "content": anthropic_content(&message["content"])})),
                    "tool" => converted.push(serde_json::json!({
                        "role": "user",
                        "content": [{"type": "tool_result", "tool_use_id": message["tool_call_id"], "content": message["content"].as_str().unwrap_or("")}],
                    })),
                    _ => {}
                }
            }
            let mut body = serde_json::json!({
                "model": model,
                "max_tokens": 1024,
                "messages": converted,
            });
            if !system.is_empty() { body["system"] = serde_json::json!(system); }
            if tools.is_array() {
                let list: Vec<serde_json::Value> = tools.as_array().unwrap().iter().map(|tool| serde_json::json!({
                    "name": tool["name"],
                    "description": tool["description"],
                    "input_schema": tool["parameters"],
                })).collect();
                body["tools"] = serde_json::json!(list);
            }
            let response = post_json(&url, &[("x-api-key", key.as_str()), ("anthropic-version", "2023-06-01")], &body)?;
            let mut text = String::new();
            let mut calls = Vec::new();
            for block in response["content"].as_array().cloned().unwrap_or_default() {
                match block["type"].as_str().unwrap_or("") {
                    "text" => text.push_str(block["text"].as_str().unwrap_or("")),
                    "tool_use" => calls.push(serde_json::json!({
                        "id": block["id"],
                        "name": block["name"],
                        "arguments": block["input"],
                    })),
                    _ => {}
                }
            }
            Ok(serde_json::json!({ "text": text, "toolCalls": calls }))
        }
        "google" | "gemini" => {
            let base = base.unwrap_or_else(|| "https://generativelanguage.googleapis.com".to_string());
            let url = format!("{}/v1beta/models/{}:generateContent?key={}", base.trim_end_matches('/'), model, key);
            let mut system = String::new();
            let mut contents = Vec::new();
            for message in &messages {
                let role = message["role"].as_str().unwrap_or("user");
                match role {
                    "system" => system.push_str(message["content"].as_str().unwrap_or("")),
                    "user" => contents.push(serde_json::json!({"role": "user", "parts": google_parts(&message["content"])})),
                    "assistant" => contents.push(serde_json::json!({"role": "model", "parts": google_parts(&message["content"])})),
                    "tool" => contents.push(serde_json::json!({"role": "user", "parts": [{
                        "functionResponse": {"name": message["name"].as_str().unwrap_or("tool"), "response": {"result": message["content"].as_str().unwrap_or("")}}
                    }]})),
                    _ => {}
                }
            }
            let mut body = serde_json::json!({ "contents": contents });
            if !system.is_empty() { body["systemInstruction"] = serde_json::json!({"parts": [{"text": system}]}); }
            if tools.is_array() {
                let list: Vec<serde_json::Value> = tools.as_array().unwrap().iter().map(|tool| serde_json::json!({
                    "name": tool["name"],
                    "description": tool["description"],
                    "parameters": tool["parameters"],
                })).collect();
                body["tools"] = serde_json::json!([{ "functionDeclarations": list }]);
            }
            let response = post_json(&url, &[], &body)?;
            let mut text = String::new();
            let mut calls = Vec::new();
            for part in response["candidates"][0]["content"]["parts"].as_array().cloned().unwrap_or_default() {
                if let Some(value) = part["text"].as_str() { text.push_str(value); }
                if part["functionCall"].is_object() {
                    calls.push(serde_json::json!({
                        "id": format!("call-{}", now_ms()),
                        "name": part["functionCall"]["name"],
                        "arguments": part["functionCall"]["args"],
                    }));
                }
            }
            Ok(serde_json::json!({ "text": text, "toolCalls": calls }))
        }
        _ => {
            let base = base.unwrap_or_else(|| "https://api.openai.com/v1".to_string());
            let url = format!("{}/chat/completions", base.trim_end_matches('/'));
            let mut body = serde_json::json!({ "model": model, "messages": messages });
            if tools.is_array() {
                let list: Vec<serde_json::Value> = tools.as_array().unwrap().iter().map(|tool| serde_json::json!({
                    "type": "function",
                    "function": { "name": tool["name"], "description": tool["description"], "parameters": tool["parameters"] },
                })).collect();
                body["tools"] = serde_json::json!(list);
            }
            // A local Custom endpoint may have no key at all.
            let auth = format!("Bearer {key}");
            let headers: Vec<(&str, &str)> = if key.trim().is_empty() {
                Vec::new()
            } else {
                vec![("Authorization", auth.as_str())]
            };
            let response = post_json(&url, &headers, &body)?;
            let message = &response["choices"][0]["message"];
            let mut text = message["content"].as_str().unwrap_or("").to_string();
            if text.is_empty() {
                if let Some(parts) = message["content"].as_array() {
                    for part in parts {
                        if let Some(value) = part["text"].as_str() { text.push_str(value); }
                    }
                }
            }
            let mut calls = Vec::new();
            for call in message["tool_calls"].as_array().cloned().unwrap_or_default() {
                let arguments = call["function"]["arguments"].as_str()
                    .and_then(|raw| serde_json::from_str::<serde_json::Value>(raw).ok())
                    .unwrap_or_else(|| serde_json::json!({}));
                calls.push(serde_json::json!({
                    "id": call["id"],
                    "name": call["function"]["name"],
                    "arguments": arguments,
                }));
            }
            Ok(serde_json::json!({ "text": text, "toolCalls": calls }))
        }
    }
}

fn post_json(url: &str, headers: &[(&str, &str)], body: &serde_json::Value) -> Result<serde_json::Value, String> {
    let mut request = ureq::post(url).set("Content-Type", "application/json");
    for (name, value) in headers {
        request = request.set(name, value);
    }
    let response = request.send_json(body.clone()).map_err(|error| match error {
        ureq::Error::Status(code, response) => {
            let text = response.into_string().unwrap_or_default();
            let short: String = text.chars().take(300).collect();
            if short.is_empty() { format!("the model refused with HTTP {code}") } else { format!("HTTP {code}: {short}") }
        }
        ureq::Error::Transport(error) => format!("could not reach the model: {error}"),
    })?;
    response.into_json::<serde_json::Value>().map_err(|error| format!("the model's answer was not JSON: {error}"))
}

/// A user or assistant message in the shape Anthropic expects: text and images.
fn anthropic_content(content: &serde_json::Value) -> serde_json::Value {
    if let Some(text) = content.as_str() {
        return serde_json::json!([{ "type": "text", "text": text }]);
    }
    let mut blocks = Vec::new();
    for part in content.as_array().cloned().unwrap_or_default() {
        match part["type"].as_str().unwrap_or("") {
            "text" => blocks.push(serde_json::json!({"type": "text", "text": part["text"]})),
            "image_url" => {
                let url = part["image_url"]["url"].as_str().unwrap_or("");
                if let Some(data) = url.strip_prefix("data:image/png;base64,") {
                    blocks.push(serde_json::json!({
                        "type": "image",
                        "source": { "type": "base64", "media_type": "image/png", "data": data }
                    }));
                }
            }
            _ => {}
        }
    }
    serde_json::Value::Array(blocks)
}

fn google_parts(content: &serde_json::Value) -> serde_json::Value {
    if let Some(text) = content.as_str() {
        return serde_json::json!([{ "text": text }]);
    }
    let mut parts = Vec::new();
    for part in content.as_array().cloned().unwrap_or_default() {
        match part["type"].as_str().unwrap_or("") {
            "text" => parts.push(serde_json::json!({"text": part["text"]})),
            "image_url" => {
                let url = part["image_url"]["url"].as_str().unwrap_or("");
                if let Some(data) = url.strip_prefix("data:image/png;base64,") {
                    parts.push(serde_json::json!({"inline_data": {"mime_type": "image/png", "data": data}}));
                }
            }
            _ => {}
        }
    }
    serde_json::Value::Array(parts)
}

#[tauri::command]
fn screen_png() -> Result<String, String> {
    platform::screen_png()
}

/// One left click at a point on the primary screen, in physical pixels.
#[tauri::command]
fn input_click(x: i32, y: i32) -> Result<(), String> {
    platform::input_click(x, y)
}

/// Type text into whatever has focus.
#[tauri::command]
fn input_type(text: String) -> Result<(), String> {
    platform::input_type(&text)
}

/// Press one key or a chord like "ctrl+l".
#[tauri::command]
fn input_key(key: String) -> Result<(), String> {
    platform::input_key(&key)
}

/// Scroll at a point: positive is up, negative is down, one notch is 120.
#[tauri::command]
fn input_scroll(x: i32, y: i32, delta: i32) -> Result<(), String> {
    platform::input_scroll(x, y, delta)
}

/// Open the request popover just above him, centred on his window.
#[tauri::command]
fn show_ask(app: tauri::AppHandle) -> Result<(), String> {
    let ask = app
        .get_webview_window("ask")
        .ok_or_else(|| "the request bubble is missing".to_string())?;
    if let Some(main) = app.get_webview_window("main") {
        if let (Ok(position), Ok(size), Ok(ask_size)) =
            (main.outer_position(), main.outer_size(), ask.outer_size())
        {
            let x = position.x + (size.width as i32 - ask_size.width as i32) / 2;
            let y = position.y - ask_size.height as i32 + 4;
            let _ = ask.set_position(tauri::PhysicalPosition::new(x, y));
        }
    }
    ask.show().map_err(|error| error.to_string())?;
    ask.set_focus().map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
fn hide_ask(app: tauri::AppHandle) {
    if let Some(ask) = app.get_webview_window("ask") {
        let _ = ask.hide();
    }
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
        fn GetWindowTextW(window: *mut c_void, buffer: *mut u16, size: i32) -> i32;
        fn keybd_event(key: u8, scan: u8, flags: u32, extra: usize);
    }

    #[link(name = "shell32")]
    unsafe extern "system" {
        fn ShellExecuteW(
            window: *mut c_void,
            operation: *const u16,
            file: *const u16,
            parameters: *const u16,
            directory: *const u16,
            show: i32,
        ) -> *mut c_void;
    }

    const KEYEVENTF_KEYUP: u32 = 0x0002;
    const VK_MEDIA_PLAY_PAUSE: u8 = 0xB3;
    const VK_VOLUME_MUTE: u8 = 0xAD;
    const VK_VOLUME_DOWN: u8 = 0xAE;
    const VK_VOLUME_UP: u8 = 0xAF;

    /// One named action, and a sentence saying what happened.
    pub fn perform(action: &str, target: Option<&str>) -> Result<String, String> {
        match action {
            "open" => {
                let path = target.ok_or_else(|| "there was nothing to open".to_string())?;
                let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
                let verb: Vec<u16> = "open".encode_utf16().chain(std::iter::once(0)).collect();
                let opened = unsafe {
                    ShellExecuteW(
                        std::ptr::null_mut(),
                        verb.as_ptr(),
                        wide.as_ptr(),
                        std::ptr::null(),
                        std::ptr::null(),
                        1,
                    )
                } as isize;
                // ShellExecuteW answers with a value above 32 when it worked.
                if opened <= 32 {
                    Err(format!("Windows would not open {path}"))
                } else {
                    Ok(format!("opened {path}"))
                }
            }
            "media" => {
                tap(VK_MEDIA_PLAY_PAUSE);
                Ok("sent play/pause".to_string())
            }
            "volume-up" => {
                tap(VK_VOLUME_UP);
                Ok("turned the volume up".to_string())
            }
            "volume-down" => {
                tap(VK_VOLUME_DOWN);
                Ok("turned the volume down".to_string())
            }
            "volume-mute" => {
                tap(VK_VOLUME_MUTE);
                Ok("muted it".to_string())
            }
            "screenshot" => screenshot(),
            other => Err(format!("{other} is not one of his actions")),
        }
    }

    /// A press and release of one of the system's own keys.
    fn tap(key: u8) {
        unsafe {
            keybd_event(key, 0, 0, 0);
            keybd_event(key, 0, KEYEVENTF_KEYUP, 0);
        }
    }

    /// A screenshot of the primary screen, saved to Pictures.
    ///
    /// PowerShell is part of Windows, so this needs no dependency and adds no
    /// network code. The script is deliberately defensive, because every way it
    /// can fail has to come back as a sentence Page can read rather than as a
    /// silent nothing: the folder Windows says is Pictures is created if it is
    /// missing (a redirected OneDrive Pictures that was never created is the
    /// usual culprit), and temp is only used when that folder cannot be made,
    /// the image format is stated rather than guessed from the extension, and
    /// the file is checked for afterwards.
    fn screenshot() -> Result<String, String> {
        let script = concat!(
            "$ErrorActionPreference = 'Stop'; ",
            "Add-Type -AssemblyName System.Windows.Forms; ",
            "Add-Type -AssemblyName System.Drawing; ",
            // Windows' own answer for where Pictures is, which is the OneDrive
            // path when Pictures is redirected there.
            "$dir = [Environment]::GetFolderPath('MyPictures'); ",
            "if ([string]::IsNullOrWhiteSpace($dir)) { $dir = Join-Path $env:USERPROFILE 'Pictures' } ",
            // A redirected folder that was never created is the usual reason it
            // is not there: make it, and only fall back to temp when it cannot
            // be made at all.
            "if (-not (Test-Path -LiteralPath $dir)) { ",
            "  try { New-Item -ItemType Directory -Path $dir -Force | Out-Null } catch { } ",
            "} ",
            "if (-not (Test-Path -LiteralPath $dir)) { $dir = $env:TEMP } ",
            "if (-not (Test-Path -LiteralPath $dir)) { throw 'no folder to save into' } ",
            "$file = Join-Path $dir ('wisp-' + (Get-Date -Format yyyyMMdd-HHmmss) + '.png'); ",
            "$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; ",
            "if ($bounds.Width -le 0 -or $bounds.Height -le 0) { throw 'the screen would not say how big it is' } ",
            "$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height; ",
            "$graphics = [System.Drawing.Graphics]::FromImage($bmp); ",
            "try { ",
            "  $graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size); ",
            "  $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png) ",
            "} finally { ",
            "  $graphics.Dispose(); $bmp.Dispose() ",
            "} ",
            "if (-not (Test-Path -LiteralPath $file)) { throw 'the image was not written' } ",
            "Write-Output $file"
        );

        let output = hidden_powershell(script)
            .output()
            .map_err(|error| format!("PowerShell would not start: {error}"))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let reason = first_useful_line(&stderr);
            return Err(if reason.is_empty() {
                "the screenshot failed and said nothing about why".to_string()
            } else {
                reason
            });
        }

        // PowerShell writes warnings and progress to stdout too, so the path is
        // the last line that looks like one rather than the whole of stdout.
        let stdout = String::from_utf8_lossy(&output.stdout);
        let path = stdout
            .lines()
            .rev()
            .map(str::trim)
            .find(|line| line.to_ascii_lowercase().ends_with(".png"))
            .unwrap_or("")
            .to_string();

        if path.is_empty() {
            return Err("the screenshot ran but did not say where it went".to_string());
        }
        if !std::path::Path::new(&path).exists() {
            return Err(format!("the screenshot said it saved {path} but it is not there"));
        }
        Ok(format!("saved a screenshot to {path}"))
    }

    /// The first line of an error that says something, without the PowerShell
    /// noise of position markers and empty lines around it.
    fn first_useful_line(text: &str) -> String {
        text.lines()
            .map(str::trim)
            .find(|line| {
                !line.is_empty() && !line.starts_with('+') && !line.starts_with("At line:")
            })
            .unwrap_or("")
            .trim_start_matches("Exception: ")
            .to_string()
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

    pub fn active_window_title() -> Option<String> {
        unsafe {
            let window = GetForegroundWindow();
            if window.is_null() {
                return None;
            }
            let mut buffer = [0u16; MAX_PATH_UNITS];
            let length = GetWindowTextW(window, buffer.as_mut_ptr(), buffer.len() as i32);
            if length <= 0 {
                return None;
            }
            let title = String::from_utf16_lossy(&buffer[..length as usize]);
            let trimmed = title.trim();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            }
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

    /// A PNG of the primary screen as base64, straight out of PowerShell.
    pub fn screen_png() -> Result<String, String> {
        let script = concat!(
            "$ErrorActionPreference = 'Stop'; ",
            "Add-Type -AssemblyName System.Windows.Forms; ",
            "Add-Type -AssemblyName System.Drawing; ",
            "$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; ",
            "$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height; ",
            "$g = [System.Drawing.Graphics]::FromImage($bmp); ",
            "$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); ",
            "$ms = New-Object System.IO.MemoryStream; ",
            "$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); ",
            "$g.Dispose(); $bmp.Dispose(); ",
            "[Convert]::ToBase64String($ms.ToArray())"
        );
        let out = powershell(script)?;
        let b64 = out.trim().to_string();
        if b64.is_empty() { Err("the screen capture came back empty".to_string()) } else { Ok(b64) }
    }

    pub fn input_click(x: i32, y: i32) -> Result<(), String> {
        let script = format!(
            concat!(
                "Add-Type 'using System; using System.Runtime.InteropServices; public class M {{ ",
                "[DllImport(\"user32.dll\")] public static extern bool SetCursorPos(int x, int y); ",
                "[DllImport(\"user32.dll\")] public static extern void mouse_event(uint f, uint dx, uint dy, int data, UIntPtr extra); }}'; ",
                "[M]::SetCursorPos({x}, {y}) | Out-Null; Start-Sleep -Milliseconds 40; ",
                "[M]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); [M]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)"
            ),
            x = x,
            y = y
        );
        powershell(&script).map(|_| ())
    }

    pub fn input_type(text: &str) -> Result<(), String> {
        let script = format!(
            "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('{}')",
            sendkeys_escape(text)
        );
        powershell(&script).map(|_| ())
    }

    pub fn input_key(key: &str) -> Result<(), String> {
        let chord = sendkeys_chord(key)?;
        let script = format!(
            "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('{chord}')"
        );
        powershell(&script).map(|_| ())
    }

    pub fn input_scroll(x: i32, y: i32, delta: i32) -> Result<(), String> {
        let script = format!(
            concat!(
                "Add-Type 'using System; using System.Runtime.InteropServices; public class M2 {{ ",
                "[DllImport(\"user32.dll\")] public static extern bool SetCursorPos(int x, int y); ",
                "[DllImport(\"user32.dll\")] public static extern void mouse_event(uint f, uint dx, uint dy, int data, UIntPtr extra); }}'; ",
                "[M2]::SetCursorPos({x}, {y}) | Out-Null; ",
                "[M2]::mouse_event(2048, 0, 0, {delta}, [UIntPtr]::Zero)"
            ),
            x = x,
            y = y,
            delta = delta
        );
        powershell(&script).map(|_| ())
    }

    fn powershell(script: &str) -> Result<String, String> {
        let output = hidden_powershell(script)
            .output()
            .map_err(|error| format!("PowerShell would not start: {error}"))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let reason = first_useful_line(&stderr);
            return Err(if reason.is_empty() { "the input did nothing and said nothing".to_string() } else { reason });
        }
        Ok(String::from_utf8_lossy(&output.stdout).to_string())
    }

    /// A PowerShell child with no console window at all.
    ///
    /// `-WindowStyle Hidden` hides the window after Windows has already made
    /// one, so a console flashed on screen and ended up in his own screenshots.
    /// CREATE_NO_WINDOW (0x08000000) means the console is never created.
    fn hidden_powershell(script: &str) -> std::process::Command {
        use std::os::windows::process::CommandExt;
        let mut command = std::process::Command::new("powershell");
        command.args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-Command",
            script,
        ]);
        command.creation_flags(0x0800_0000);
        command
    }

    /// SendKeys reads + ^ % ~ ( ) { } [ ] as instructions, so every one of them
    /// is wrapped in braces to arrive as the character itself.
    fn sendkeys_escape(text: &str) -> String {
        let mut out = String::new();
        for ch in text.chars() {
            match ch {
                '+' | '^' | '%' | '~' | '(' | ')' | '{' | '}' | '[' | ']' => {
                    out.push('{');
                    out.push(ch);
                    out.push('}');
                }
                '\n' => out.push_str("{ENTER}"),
                '\r' => {}
                other => out.push(other),
            }
        }
        out
    }

    /// "ctrl+l" is ^l, "alt+tab" is %{TAB}, "enter" is {ENTER}.
    fn sendkeys_chord(key: &str) -> Result<String, String> {
        let parts: Vec<String> = key.split('+').map(|part| part.trim().to_lowercase()).collect();
        let mut prefix = String::new();
        let mut main = String::new();
        for part in &parts {
            match part.as_str() {
                "ctrl" | "control" => prefix.push('^'),
                "alt" => prefix.push('%'),
                "shift" => prefix.push('+'),
                "cmd" | "win" | "meta" => prefix.push('^'),
                other => main = sendkeys_named(other).unwrap_or_else(|| other.to_string()),
            }
        }
        if main.is_empty() { return Err(format!("{key} is not a key I know")); }
        Ok(format!("{prefix}{main}"))
    }

    fn sendkeys_named(name: &str) -> Option<String> {
        let named = match name {
            "enter" | "return" => "{ENTER}",
            "tab" => "{TAB}",
            "esc" | "escape" => "{ESC}",
            "space" => " ",
            "backspace" => "{BACKSPACE}",
            "delete" | "del" => "{DELETE}",
            "up" => "{UP}",
            "down" => "{DOWN}",
            "left" => "{LEFT}",
            "right" => "{RIGHT}",
            "home" => "{HOME}",
            "end" => "{END}",
            "pageup" => "{PGUP}",
            "pagedown" => "{PGDN}",
            _ => return None,
        };
        Some(named.to_string())
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use objc2_app_kit::NSWorkspace;

    /// The app in front, by the name macOS gives it.
    ///
    /// AppKit answers this without any accessibility permission: it is the
    /// system's own idea of the frontmost application, which is the same rung as
    /// the process name on Windows. `None` means the system would not say, and
    /// he then never reacts to a window change.
    pub fn active_app_name() -> Option<String> {
        let workspace = unsafe { NSWorkspace::sharedWorkspace() };
        let app = unsafe { workspace.frontmostApplication() }?;
        let name = unsafe { app.localizedName() }?;
        let name = name.to_string().trim().to_lowercase();
        if name.is_empty() { None } else { Some(name) }
    }

    /// No title read on macOS yet. The accessibility API that would answer it
    /// needs a permission prompt of its own, so he stays quiet rather than
    /// guessing at the window in front.
    pub fn active_window_title() -> Option<String> {
        None
    }

    /// The same named actions, through the tools macOS already has.
    ///
    /// `open` and `screencapture` are part of the system, and the volume is one
    /// AppleScript line. Media keys are the one action not wired up: they need an
    /// app-specific command or a private API, and a key that silently does
    /// nothing is worse than saying so.
    pub fn perform(action: &str, target: Option<&str>) -> Result<String, String> {
        match action {
            "open" => {
                let path = target.ok_or_else(|| "there was nothing to open".to_string())?;
                run("open", &[path])?;
                Ok(format!("opened {path}"))
            }
            "media" => {
                tap_media()?;
                Ok("sent play/pause".to_string())
            }
            "volume-up" => {
                run(
                    "osascript",
                    &[
                        "-e",
                        "set volume output volume ((output volume of (get volume settings)) + 10)",
                    ],
                )?;
                Ok("turned the volume up".to_string())
            }
            "volume-down" => {
                run(
                    "osascript",
                    &[
                        "-e",
                        "set volume output volume ((output volume of (get volume settings)) - 10)",
                    ],
                )?;
                Ok("turned the volume down".to_string())
            }
            "volume-mute" => {
                run(
                    "osascript",
                    &[
                        "-e",
                        "set volume output muted (not (output muted of (get volume settings)))",
                    ],
                )?;
                Ok("muted it".to_string())
            }
            "screenshot" => {
                let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".to_string());
                let path = format!("{home}/Pictures/wisp-{}.png", super::now_ms());
                run("screencapture", &["-x", &path])?;
                Ok(format!("saved a screenshot to {path}"))
            }
            other => Err(format!("{other} is not one of his actions")),
        }
    }

    /// A press and release of the play/pause key, as a system-defined event.
    ///
    /// Posting one is the same thing the keyboard does; macOS only lets an app
    /// post it with Accessibility permission granted to Wisp, and without that
    /// the event is dropped.
    fn tap_media() -> Result<(), String> {
        use std::ffi::c_void;
        #[link(name = "CoreGraphics", kind = "framework")]
        unsafe extern "C" {
            fn CGEventCreate(source: *const c_void) -> *mut c_void;
            fn CGEventSetType(event: *mut c_void, kind: u32);
            fn CGEventSetIntegerValueField(event: *mut c_void, field: u32, value: i64);
            fn CGEventPost(tap: u32, event: *mut c_void);
        }
        #[link(name = "CoreFoundation", kind = "framework")]
        unsafe extern "C" {
            fn CFRelease(value: *const c_void);
        }
        // From IOKit's ev_keymap.h: a system-defined event carrying the play
        // key's type, then down and up.
        const NX_SYSDEFINED: u32 = 14;
        const NX_KEYTYPE_FIELD: u32 = 0;
        const NX_KEYDOWN_FIELD: u32 = 1;
        const NX_KEYTYPE_PLAY: i64 = 16;
        const K_CG_HID_EVENT_TAP: u32 = 0;
        unsafe {
            for down in [1_i64, 0_i64] {
                let event = CGEventCreate(std::ptr::null());
                if event.is_null() {
                    return Err("macOS would not make the key event".to_string());
                }
                CGEventSetType(event, NX_SYSDEFINED);
                CGEventSetIntegerValueField(event, NX_KEYTYPE_FIELD, NX_KEYTYPE_PLAY);
                CGEventSetIntegerValueField(event, NX_KEYDOWN_FIELD, down);
                CGEventPost(K_CG_HID_EVENT_TAP, event);
                CFRelease(event);
            }
        }
        Ok(())
    }

    fn run(program: &str, args: &[&str]) -> Result<(), String> {
        let output = std::process::Command::new(program)
            .args(args)
            .output()
            .map_err(|error| error.to_string())?;
        if output.status.success() {
            Ok(())
        } else {
            let reason = String::from_utf8_lossy(&output.stderr).trim().to_string();
            Err(if reason.is_empty() {
                format!("{program} failed")
            } else {
                reason
            })
        }
    }

    pub fn screen_png() -> Result<String, String> {
        let path = std::env::temp_dir().join(format!("wisp-look-{}.png", super::now_ms()));
        let path_text = path.to_string_lossy().to_string();
        run("screencapture", &["-x", "-t", "png", &path_text])?;
        let bytes = std::fs::read(&path).map_err(|error| error.to_string())?;
        let _ = std::fs::remove_file(&path);
        Ok(super::base64(&bytes))
    }

    pub fn input_click(x: i32, y: i32) -> Result<(), String> {
        use std::ffi::c_void;
        #[repr(C)]
        struct Point { x: f64, y: f64 }
        #[link(name = "CoreGraphics", kind = "framework")]
        unsafe extern "C" {
            fn CGEventCreateMouseEvent(source: *const c_void, kind: u32, point: Point, button: u32) -> *mut c_void;
            fn CGEventPost(tap: u32, event: *mut c_void);
        }
        #[link(name = "CoreFoundation", kind = "framework")]
        unsafe extern "C" {
            fn CFRelease(value: *const c_void);
        }
        unsafe {
            for kind in [1_u32, 2_u32] {
                let event = CGEventCreateMouseEvent(std::ptr::null(), kind, Point { x: x as f64, y: y as f64 }, 0);
                if event.is_null() { return Err("macOS would not make the click".to_string()); }
                CGEventPost(0, event);
                CFRelease(event);
            }
        }
        Ok(())
    }

    pub fn input_type(text: &str) -> Result<(), String> {
        // Through System Events, which needs Accessibility permission for Wisp.
        run(
            "osascript",
            &[
                "-e",
                "on run argv",
                "-e",
                "tell application \"System Events\" to keystroke (item 1 of argv)",
                "-e",
                "end run",
                text,
            ],
        )
    }

    pub fn input_key(key: &str) -> Result<(), String> {
        let parts: Vec<String> = key.split('+').map(|part| part.trim().to_lowercase()).collect();
        let mut modifiers: Vec<&str> = Vec::new();
        let mut name = String::new();
        for part in &parts {
            match part.as_str() {
                "cmd" | "command" | "meta" => modifiers.push("command down"),
                "ctrl" | "control" => modifiers.push("control down"),
                "alt" | "option" => modifiers.push("option down"),
                "shift" => modifiers.push("shift down"),
                other => name = other.to_string(),
            }
        }
        let code = mac_key_code(&name).ok_or_else(|| format!("{key} is not a key I know"))?;
        let script = if modifiers.is_empty() {
            format!("tell application \"System Events\" to key code {code}")
        } else {
            format!("tell application \"System Events\" to key code {code} using {{{}}}", modifiers.join(", "))
        };
        run("osascript", &["-e", &script])
    }

    pub fn input_scroll(x: i32, y: i32, delta: i32) -> Result<(), String> {
        use std::ffi::c_void;
        #[link(name = "CoreGraphics", kind = "framework")]
        unsafe extern "C" {
            fn CGEventCreateScrollWheelEvent(source: *const c_void, units: u32, count: u32, wheel1: i32, ...) -> *mut c_void;
            fn CGEventSetLocation(event: *mut c_void, point: [f64; 2]);
            fn CGEventPost(tap: u32, event: *mut c_void);
        }
        #[link(name = "CoreFoundation", kind = "framework")]
        unsafe extern "C" {
            fn CFRelease(value: *const c_void);
        }
        unsafe {
            let event = CGEventCreateScrollWheelEvent(std::ptr::null(), 0, 1, delta / 120);
            if event.is_null() { return Err("macOS would not make the scroll".to_string()); }
            CGEventSetLocation(event, [x as f64, y as f64]);
            CGEventPost(0, event);
            CFRelease(event);
        }
        Ok(())
    }

    fn mac_key_code(name: &str) -> Option<u32> {
        let code = match name {
            "a" => 0, "s" => 1, "d" => 2, "f" => 3, "h" => 4, "g" => 5, "z" => 6, "x" => 7,
            "c" => 8, "v" => 9, "b" => 11, "q" => 12, "w" => 13, "e" => 14, "r" => 15,
            "y" => 16, "t" => 17, "1" => 18, "2" => 19, "3" => 20, "4" => 21, "6" => 22,
            "5" => 23, "9" => 25, "7" => 26, "8" => 28, "0" => 29, "o" => 31, "u" => 32,
            "i" => 34, "p" => 35, "l" => 37, "j" => 38, "k" => 40, "n" => 45, "m" => 46,
            "enter" | "return" => 36, "tab" => 48, "space" => 49, "backspace" => 51,
            "esc" | "escape" => 53, "delete" | "del" => 117, "left" => 123, "right" => 124,
            "down" => 125, "up" => 126, "home" => 115, "end" => 119, "pageup" => 116,
            "pagedown" => 121, "-" => 27, "=" => 24, "," => 43, "." => 47, "/" => 44,
            _ => return None,
        };
        Some(code)
    }
}

#[cfg(target_os = "linux")]
mod platform {
    use std::process::Command;

    /// The app in front, by the window class X11 reports for the active window.
    ///
    /// xprop is part of every X11 desktop's base tools. Wayland does not let one
    /// app ask what another has focused, so there this answers None and he
    /// simply never reacts to a window change.
    pub fn active_app_name() -> Option<String> {
        let id = active_window_id()?;
        let out = Command::new("xprop")
            .args(["-id", &id, "-notype", "WM_CLASS"])
            .output()
            .ok()?;
        let text = String::from_utf8_lossy(&out.stdout);
        // WM_CLASS(STRING) = "firefox", "Firefox"
        let last = text.split('=').nth(1)?.split(',').last()?;
        let name = last.trim().trim_matches('"').trim().to_lowercase();
        if name.is_empty() { None } else { Some(name) }
    }

    /// The active window's title, which is only asked for when the
    /// window-titles rung is switched on. X11 only, like the app read.
    pub fn active_window_title() -> Option<String> {
        let id = active_window_id()?;
        let out = Command::new("xprop")
            .args(["-id", &id, "-notype", "_NET_WM_NAME"])
            .output()
            .ok()?;
        let text = String::from_utf8_lossy(&out.stdout);
        let value = text.split('=').nth(1)?.trim().trim_matches('"').to_string();
        if value.is_empty() { None } else { Some(value) }
    }

    fn active_window_id() -> Option<String> {
        let out = Command::new("xprop")
            .args(["-root", "-notype", "_NET_ACTIVE_WINDOW"])
            .output()
            .ok()?;
        let text = String::from_utf8_lossy(&out.stdout);
        let id = text.split('#').nth(1)?.trim().to_string();
        if id.starts_with("0x") { Some(id) } else { None }
    }

    /// The same named actions, through the tools a Linux desktop already has:
    /// xdg-open, playerctl for the media key, wpctl or pactl or amixer for the
    /// volume, and grim or ImageMagick or gnome-screenshot for the capture.
    /// Each one says what is missing rather than pretending it worked.
    pub fn perform(action: &str, target: Option<&str>) -> Result<String, String> {
        match action {
            "open" => {
                let path = target.ok_or_else(|| "there was nothing to open".to_string())?;
                run("xdg-open", &[path])?;
                Ok(format!("opened {path}"))
            }
            "media" => {
                run("playerctl", &["play-pause"])
                    .map_err(|_| "no media player answered (playerctl is how Linux controls one)".to_string())?;
                Ok("sent play/pause".to_string())
            }
            "volume-up" => {
                volume("5%+", "+5%", "5%+")?;
                Ok("turned the volume up".to_string())
            }
            "volume-down" => {
                volume("5%-", "-5%", "5%-")?;
                Ok("turned the volume down".to_string())
            }
            "volume-mute" => {
                mute()?;
                Ok("muted it".to_string())
            }
            "screenshot" => screenshot(),
            other => Err(format!("{other} is not one of his actions")),
        }
    }

    fn volume(wpctl: &str, pactl: &str, amixer: &str) -> Result<(), String> {
        if run("wpctl", &["set-volume", "@DEFAULT_AUDIO_SINK@", wpctl]).is_ok() {
            return Ok(());
        }
        if run("pactl", &["set-sink-volume", "@DEFAULT_SINK@", pactl]).is_ok() {
            return Ok(());
        }
        run("amixer", &["-q", "sset", "Master", amixer])
            .map_err(|_| "no volume control answered (wpctl, pactl or amixer)".to_string())
    }

    fn mute() -> Result<(), String> {
        if run("wpctl", &["set-mute", "@DEFAULT_AUDIO_SINK@", "toggle"]).is_ok() {
            return Ok(());
        }
        if run("pactl", &["set-sink-mute", "@DEFAULT_SINK@", "toggle"]).is_ok() {
            return Ok(());
        }
        run("amixer", &["-q", "sset", "Master", "toggle"])
            .map_err(|_| "no volume control answered (wpctl, pactl or amixer)".to_string())
    }

    fn screenshot() -> Result<String, String> {
        let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".to_string());
        let dir = format!("{home}/Pictures");
        let _ = std::fs::create_dir_all(&dir);
        let path = format!("{dir}/wisp-{}.png", super::now_ms());
        // Wayland first, then X11 through ImageMagick, then GNOME's own tool.
        let attempts: [(&str, Vec<&str>); 3] = [
            ("grim", vec![path.as_str()]),
            ("import", vec!["-window", "root", path.as_str()]),
            ("gnome-screenshot", vec!["-f", path.as_str()]),
        ];
        let mut last = "no screenshot tool was available (grim, ImageMagick import or gnome-screenshot)".to_string();
        for (program, args) in attempts {
            match run(program, &args) {
                Ok(()) => {
                    if std::path::Path::new(&path).exists() {
                        return Ok(format!("saved a screenshot to {path}"));
                    }
                    last = format!("{program} ran but wrote no file");
                }
                Err(reason) => last = reason,
            }
        }
        Err(last)
    }

    fn run(program: &str, args: &[&str]) -> Result<(), String> {
        let output = Command::new(program)
            .args(args)
            .output()
            .map_err(|error| error.to_string())?;
        if output.status.success() {
            Ok(())
        } else {
            let reason = String::from_utf8_lossy(&output.stderr).trim().to_string();
            Err(if reason.is_empty() {
                format!("{program} failed")
            } else {
                reason
            })
        }
    }

    pub fn screen_png() -> Result<String, String> {
        let path = std::env::temp_dir().join(format!("wisp-look-{}.png", super::now_ms()));
        let path_text = path.to_string_lossy().to_string();
        let attempts: [(&str, Vec<&str>); 3] = [
            ("grim", vec![path_text.as_str()]),
            ("import", vec!["-window", "root", path_text.as_str()]),
            ("gnome-screenshot", vec!["-f", path_text.as_str()]),
        ];
        let mut last = "no screenshot tool was available (grim, ImageMagick import or gnome-screenshot)".to_string();
        for (program, args) in attempts {
            match run(program, &args) {
                Ok(()) => {
                    if let Ok(bytes) = std::fs::read(&path) {
                        let _ = std::fs::remove_file(&path);
                        return Ok(super::base64(&bytes));
                    }
                    last = format!("{program} ran but wrote no file");
                }
                Err(reason) => last = reason,
            }
        }
        Err(last)
    }

    pub fn input_click(x: i32, y: i32) -> Result<(), String> {
        let position = format!("{x},{y}");
        run("xdotool", &["mousemove", &position, "click", "1"])
    }

    pub fn input_type(text: &str) -> Result<(), String> {
        run("xdotool", &["type", "--delay", "12", "--", text])
    }

    pub fn input_key(key: &str) -> Result<(), String> {
        let chord = key
            .split('+')
            .map(|part| match part.trim().to_lowercase().as_str() {
                "ctrl" | "control" => "ctrl".to_string(),
                "alt" | "option" => "alt".to_string(),
                "shift" => "shift".to_string(),
                "cmd" | "win" | "meta" => "super".to_string(),
                "esc" | "escape" => "Escape".to_string(),
                "enter" | "return" => "Return".to_string(),
                "tab" => "Tab".to_string(),
                "space" => "space".to_string(),
                "backspace" => "BackSpace".to_string(),
                "delete" | "del" => "Delete".to_string(),
                "up" => "Up".to_string(),
                "down" => "Down".to_string(),
                "left" => "Left".to_string(),
                "right" => "Right".to_string(),
                other => other.to_string(),
            })
            .collect::<Vec<String>>()
            .join("+");
        run("xdotool", &["key", &chord])
    }

    pub fn input_scroll(x: i32, y: i32, delta: i32) -> Result<(), String> {
        let position = format!("{x},{y}");
        // One wheel notch is 120; xdotool's button 4 is up and 5 is down.
        let button = if delta >= 0 { "4" } else { "5" };
        let notches = (delta.abs() / 120).max(1);
        run("xdotool", &["mousemove", &position])?;
        for _ in 0..notches {
            run("xdotool", &["click", button])?;
        }
        Ok(())
    }
}

#[cfg(not(any(windows, target_os = "macos", target_os = "linux")))]
mod platform {
    /// No foreground-app read on this platform, so he never reacts to one.
    pub fn active_app_name() -> Option<String> {
        None
    }

    /// Nor a title, which would only be a guess at the window in front.
    pub fn active_window_title() -> Option<String> {
        None
    }

    /// And no actions: a clear answer is better than half an action.
    pub fn perform(_action: &str, _target: Option<&str>) -> Result<String, String> {
        Err("he cannot do things on this platform yet".to_string())
    }

    pub fn screen_png() -> Result<String, String> {
        Err("no screen capture on this platform".to_string())
    }

    pub fn input_click(_x: i32, _y: i32) -> Result<(), String> {
        Err("no input on this platform".to_string())
    }

    pub fn input_type(_text: &str) -> Result<(), String> {
        Err("no input on this platform".to_string())
    }

    pub fn input_key(_key: &str) -> Result<(), String> {
        Err("no input on this platform".to_string())
    }

    pub fn input_scroll(_x: i32, _y: i32, _delta: i32) -> Result<(), String> {
        Err("no input on this platform".to_string())
    }
}

pub fn run() {
    tauri::Builder::default()
        // Start-at-login is owned by the OS (a Run key on Windows, a LaunchAgent
        // on macOS, an autostart entry on Linux), so the plugin writes and reads
        // that entry rather than Wisp keeping a copy that could drift from it.
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .manage(StartTab::default())
        .setup(|app| {
            build_tray(app.handle())?;
            #[cfg(target_os = "macos")]
            {
                // The Dock is the macOS taskbar, and a desktop pet should not sit
                // in it: an accessory app keeps the tray icon and his windows and
                // nothing else. It is the same decision as skipTaskbar on Windows.
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
                // And he follows Page across Spaces rather than living on one.
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.set_visible_on_all_workspaces(true);
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_settings,
            save_settings,
            open_settings,
            active_app,
            active_title,
            record_observation,
            load_observations,
            forget_observations,
            load_tasks,
            save_tasks,
            file_stamp,
            take_start_tab,
            record_action,
            load_actions,
            perform_action,
            ai_complete,
            screen_png,
            input_click,
            input_type,
            input_key,
            input_scroll,
            show_ask,
            hide_ask,
            quit_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
