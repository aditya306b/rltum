// Host side of the app: talks to Daily's REST API (so the API key never touches
// the webview's network layer) and replays remote mouse/keyboard events on this PC.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use enigo::{Axis, Button, Coordinate, Direction, Enigo, Key, Keyboard, Mouse, Settings};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::time::{SystemTime, UNIX_EPOCH};

const DAILY: &str = "https://api.daily.co/v1";
const ROOM_LIFETIME_SECS: u64 = 3600; // room and tokens expire after one hour

#[derive(Serialize)]
struct RoomInfo {
    url: String,
    host_token: String,
    controller_token: String,
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

async fn post(client: &reqwest::Client, key: &str, path: &str, body: serde_json::Value) -> Result<serde_json::Value, String> {
    let res = client
        .post(format!("{DAILY}{path}"))
        .bearer_auth(key)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("network error: {e}"))?;
    let status = res.status();
    let val: serde_json::Value = res.json().await.map_err(|e| format!("bad reply: {e}"))?;
    if !status.is_success() {
        return Err(format!("Daily said {status}: {val}"));
    }
    Ok(val)
}

/// Creates a private room (max 2 people, expires in 1 hour) and two tokens:
/// an owner token for the host and a normal token for the controller.
#[tauri::command]
async fn create_room(api_key: String) -> Result<RoomInfo, String> {
    if api_key.is_empty() {
        return Err("Enter your Daily API key first".into());
    }
    let exp = now() + ROOM_LIFETIME_SECS;
    let client = reqwest::Client::new();
    let room = post(&client, &api_key, "/rooms", json!({
        "privacy": "private",
        "properties": { "exp": exp, "max_participants": 2, "enable_screenshare": true }
    })).await?;
    let name = room["name"].as_str().ok_or("no room name in reply")?.to_string();
    let url = room["url"].as_str().ok_or("no room url in reply")?.to_string();
    let host = post(&client, &api_key, "/meeting-tokens", json!({
        "properties": { "room_name": name, "is_owner": true, "exp": exp }
    })).await?;
    let ctl = post(&client, &api_key, "/meeting-tokens", json!({
        "properties": { "room_name": name, "is_owner": false, "exp": exp }
    })).await?;
    Ok(RoomInfo {
        url,
        host_token: host["token"].as_str().ok_or("no host token")?.to_string(),
        controller_token: ctl["token"].as_str().ok_or("no controller token")?.to_string(),
    })
}

/// Size of the main display in pixels, so the webview can scale clicks.
#[tauri::command]
fn screen_size() -> Result<(i32, i32), String> {
    let enigo = Enigo::new(&Settings::default()).map_err(|e| e.to_string())?;
    enigo.main_display().map_err(|e| e.to_string())
}

#[derive(Deserialize)]
struct Ev {
    t: String,
    x: Option<f64>,
    y: Option<f64>,
    b: Option<u8>,
    dy: Option<f64>,
    k: Option<String>,
}

fn button(b: Option<u8>) -> Button {
    match b { Some(1) => Button::Middle, Some(2) => Button::Right, _ => Button::Left }
}

fn key(k: &str) -> Option<Key> {
    Some(match k {
        "Enter" => Key::Return, "Backspace" => Key::Backspace, "Tab" => Key::Tab, "Escape" => Key::Escape,
        "Delete" => Key::Delete, "Home" => Key::Home, "End" => Key::End, "PageUp" => Key::PageUp, "PageDown" => Key::PageDown,
        "ArrowUp" => Key::UpArrow, "ArrowDown" => Key::DownArrow, "ArrowLeft" => Key::LeftArrow, "ArrowRight" => Key::RightArrow,
        "Shift" => Key::Shift, "Control" => Key::Control, "Alt" => Key::Alt, "Meta" => Key::Meta,
        " " => Key::Space,
        "F1" => Key::F1, "F2" => Key::F2, "F3" => Key::F3, "F4" => Key::F4, "F5" => Key::F5, "F6" => Key::F6,
        "F7" => Key::F7, "F8" => Key::F8, "F9" => Key::F9, "F10" => Key::F10, "F11" => Key::F11, "F12" => Key::F12,
        s if s.chars().count() == 1 => Key::Unicode(s.chars().next()?),
        _ => return None, // media keys etc. are not mapped yet
    })
}

/// Replays one validated input event from the controller on this machine.
/// x and y arrive as fractions (0..1) of the shared screen.
#[tauri::command]
fn inject(ev: Ev) -> Result<(), String> {
    let mut enigo = Enigo::new(&Settings::default()).map_err(|e| e.to_string())?;
    let (w, h) = enigo.main_display().map_err(|e| e.to_string())?;
    let at = |ev: &Ev| -> (i32, i32) {
        let f = |v: Option<f64>, n: i32| (v.unwrap_or(0.0).clamp(0.0, 1.0) * (n - 1) as f64).round() as i32;
        (f(ev.x, w), f(ev.y, h))
    };
    let e = |r: Result<(), enigo::InputError>| r.map_err(|e| e.to_string());
    match ev.t.as_str() {
        "mv" => { let (x, y) = at(&ev); e(enigo.move_mouse(x, y, Coordinate::Abs)) }
        "dn" => { let (x, y) = at(&ev); e(enigo.move_mouse(x, y, Coordinate::Abs))?; e(enigo.button(button(ev.b), Direction::Press)) }
        "up" => { let (x, y) = at(&ev); e(enigo.move_mouse(x, y, Coordinate::Abs))?; e(enigo.button(button(ev.b), Direction::Release)) }
        "sc" => e(enigo.scroll(ev.dy.unwrap_or(0.0).signum() as i32, Axis::Vertical)),
        "kd" | "ku" => match ev.k.as_deref().and_then(key) {
            Some(k) => e(enigo.key(k, if ev.t == "kd" { Direction::Press } else { Direction::Release })),
            None => Ok(()),
        },
        _ => Ok(()),
    }
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![create_room, screen_size, inject])
        .run(tauri::generate_context!())
        .expect("error while running the app");
}
