# rltum: remote desktop over Daily (Tauri + Rust)

An AnyDesk-style app. The **host** shares their screen. The **controller** joins with a room code, watches live, and controls the host's mouse and keyboard.

> **Status: first basic version.** The web part builds and its coordinate maths is checked (`pnpm build`, `pnpm check`). The Rust (Tauri) side **compiles** (`cargo check`, Rust 1.100.1, Ubuntu 22.04 with webkit2gtk 4.1), but the app has **not been run** (no display on the dev machine) and nothing has been tested end to end against a real Daily account. Treat it as a starting point.

## How it works

```
 Controller                         Daily (WebRTC)                         Host
 ----------                         --------------                         ----
 paste code ──── join room ───────►  signalling, STUN/TURN  ◄──── join ──── create room + tokens (Rust, REST)
                                      relays video                          share screen (getDisplayMedia)
 sees screen  ◄────── screen video ───────────────────────────────────────  
 click/key ──► app message {t:"dn",x,y} ──────────────────────────────────►  validate ► Rust `inject` ► enigo ► OS
```

1. **Host** pastes their own Daily API key. The Rust backend calls Daily's REST API to create a **private room** (2 people max, expires in 1 hour) plus two **meeting tokens** (one owner token for the host, one normal token for the controller). The key is cleared from the input and is never put in the room code.
2. The host starts a **screen share** through the Daily JS SDK in the webview.
3. The app shows a **room code**: base64 of `{room url, controller token}`. The host sends it to the controller.
4. **Controller** pastes the code and joins. Daily delivers the host's screen video.
5. The controller sends `{t:"req"}`. The host sees a **confirm dialog**. Only after "Allow" does the host accept input, and only from that one controller.
6. Mouse and keyboard events go as small JSON **app messages** (a data channel, not chat). Positions are fractions (0 to 1) of the video, so different screen sizes work. The host turns fractions into real pixels and replays them with the [`enigo`](https://crates.io/crates/enigo) crate.

### Message format (`src/protocol.js`)

| Direction | Message | Meaning |
|---|---|---|
| controller → host | `{t:"req"}` | ask for control |
| controller → host | `{t:"mv",x,y}` | mouse move |
| controller → host | `{t:"dn"/"up",x,y,b}` | mouse button down/up (`b`: 0 left, 1 middle, 2 right) |
| controller → host | `{t:"sc",dy}` | scroll |
| controller → host | `{t:"kd"/"ku",k}` | key down/up (`k` = `KeyboardEvent.key`) |
| host → controller | `{t:"grant"}` `{t:"deny"}` `{t:"end"}` | approval result / session ended |

## Safety built in

- Private room, 2 participants, **1 hour expiry** for room and tokens.
- **Host approval** before any input is accepted; one controller at a time.
- A red **"YOUR SCREEN IS BEING CONTROLLED"** banner while control is active; the host can press Stop at any time.
- The host ignores input from anyone except the approved session id, validates every message, and **rate-limits to 120 events per second**.
- The Daily API key stays on the host machine, is not stored, and is not sent to the controller.

## Run it

You need: Node 20+, [pnpm](https://pnpm.io), [Rust](https://rustup.rs), the [Tauri v2 prerequisites](https://tauri.app/start/prerequisites/) for your OS (on Ubuntu: `libwebkit2gtk-4.1-dev` and friends), and a free [Daily](https://dashboard.daily.co) account (Developers page → API key).

```bash
pnpm install
pnpm check          # coordinate maths and code format
pnpm build          # web part only
pnpm tauri dev      # full app: needs Rust + OS libraries
```

Run the app on both machines. On the host: paste your Daily API key → **Create room and share** → send the code. On the controller: paste the code → **Join and request control**.

## Platform notes

- **Linux:** works on **X11**. **Wayland** blocks screen capture and input injection for normal apps; log in with an X11 session on the host.
- **macOS:** the host must grant *Screen Recording* and *Accessibility* permissions.
- **Windows:** works without extra permissions (some elevated windows cannot be controlled unless the app runs as administrator).

## Cost

Daily's free tier gives 10,000 participant minutes a month. A two-person session uses 2 minutes per real minute, so about 83 hours of sessions. After that, usage is about $0.004 per participant minute. Each user brings their own Daily account, so cost stays with them.

## Known gaps (next steps)

1. Compile and test the Rust side; test a real host and controller together.
2. **Multiple monitors:** only the main display's size is used for scaling, but the user may share another screen or a window.
3. Clipboard sync and special combinations (Ctrl+Alt+Del; media keys are not mapped, F1 to F12 are).
4. Hardware video encoding and measuring CPU and latency (Daily handles encoding in the webview today).
5. Optional: a pure Rust route (LiveKit Rust SDK or `webrtc-rs`) if Daily's JS SDK in a webview is not enough. Daily has no Rust SDK.

## More detail

The full list of what is left, with design notes for each item, is in [docs/ROADMAP.md](docs/ROADMAP.md).

## Layout

```
index.html, src/main.js     UI, Daily call object, host and controller logic
src/protocol.js             message shapes, coordinate maths, input validation
scripts/check-protocol.mjs  self-check for the maths (pnpm check)
src-tauri/src/main.rs       Rust: create_room (Daily REST), screen_size, inject (enigo)
```
