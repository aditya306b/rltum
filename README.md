# rltum: remote desktop over Daily (Electron)

An AnyDesk-style app. The **host** shares their screen. The **controller** joins with a room code, watches live, and controls the host's mouse and keyboard.

Runs on **Ubuntu (X11)** and **Windows**. It is built on Electron (Chromium) because Daily's SDK needs WebRTC and screen capture, and Ubuntu's WebKitGTK (what Tauri uses on Linux) is built without WebRTC.

> **Status.** Tested on Ubuntu 24.04 (X11): two instances on one machine, Daily room + tokens, screen share, host approval dialog, mouse control to the exact pixel, and input refused after the host revokes. **Windows is not tested yet.** No Wayland support.

## How it works

```
 Controller                         Daily (WebRTC)                         Host
 ----------                         --------------                         ----
 paste code ──── join room ───────►  signalling, STUN/TURN  ◄──── join ──── create room + tokens (main, REST)
                                      relays video                          share screen (getDisplayMedia)
 sees screen  ◄────── screen video ───────────────────────────────────────  
 click/key ──► app message {t:"dn",x,y} ──────────────────────────────────►  validate ► main process `inject` ► nut.js ► OS
```

1. **Host** pastes their own Daily API key. The Electron main process calls Daily's REST API to create a **private room** (2 people max, expires in 1 hour) plus two **meeting tokens** (one owner token for the host, one normal token for the controller). The key is cleared from the input and is never put in the room code.
2. The host starts a **screen share** through the Daily JS SDK in the webview.
3. The app shows a **room code**: base64 of `{room url, controller token}`. The host sends it to the controller.
4. **Controller** pastes the code and joins. Daily delivers the host's screen video.
5. The controller sends `{t:"req"}`. The host sees a **native confirm dialog** (shown by the main process, so the page cannot click it). Only after "Allow" does the main process accept input, and only from that one controller.
6. Mouse and keyboard events go as small JSON **app messages** (a data channel, not chat). Positions are fractions (0 to 1) of the video, so different screen sizes work. The host turns fractions into real pixels and replays them with [nut.js](https://github.com/nut-tree/nut.js) (`@nut-tree-fork/nut-js`).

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

You need Node 20+ and [pnpm](https://pnpm.io), plus a free [Daily](https://dashboard.daily.co) account (Developers page → API key).

```bash
pnpm install
pnpm check          # coordinate maths and message validation
pnpm build          # web part only
pnpm start          # build and launch the app
```

Run the app on both machines. On the host: paste your Daily API key → **Create room and share** → send the code. On the controller: paste the code → **Join and request control**. The host gets a native Allow/Deny dialog.

To try both roles on one machine, start two instances with separate profiles: `pnpm start -- --user-data-dir=/tmp/rltum-b`.

### Ubuntu 24.04: Chromium sandbox
Ubuntu 24.04 blocks unprivileged user namespaces, so Electron aborts with *"The SUID sandbox helper binary was found, but is not configured correctly"*. Pick one:
- One-time fix for development (keeps the sandbox on):
  `sudo chown root:root node_modules/.pnpm/electron@*/node_modules/electron/dist/chrome-sandbox && sudo chmod 4755 node_modules/.pnpm/electron@*/node_modules/electron/dist/chrome-sandbox`
- Quick but weaker: `pnpm start:no-sandbox` (turns the Chromium process sandbox off; fine for local testing only).
- The `.deb` from `pnpm dist` installs the sandbox helper correctly. The AppImage needs `--no-sandbox` on Ubuntu 24.04.

### Installers
`pnpm dist` builds for the OS you run it on (AppImage + deb on Linux, NSIS installer on Windows) into `release/`. Build the Windows installer on Windows.

## Platform notes

- **Linux:** **X11 only.** On **Wayland** screen capture needs PipeWire and input injection does not work; log in with an X11 session on the host (Ubuntu login screen → gear icon → "Ubuntu on Xorg"). nut.js needs `libxtst6` (normally already installed).
- **Windows:** no extra permissions. Some elevated windows cannot be controlled unless the app runs as administrator.
- **macOS:** not a target. It would need Screen Recording and Accessibility permissions.

## Cost

Daily's free tier gives 10,000 participant minutes a month. A two-person session uses 2 minutes per real minute, so about 83 hours of sessions. After that, usage is about $0.004 per participant minute. Each user brings their own Daily account, so cost stays with them.

## Known gaps (next steps)

1. **Test on Windows** (screen share, input, installer).
2. **Multiple monitors:** the primary display is shared and used for scaling.
3. Clipboard sync and special combinations (Ctrl+Alt+Del; media keys are not mapped, F1 to F12 are).
4. Hardware video encoding and measuring CPU and latency.
5. Sign the Windows build and sort out auto-update.

## More detail

The older roadmap in [docs/ROADMAP.md](docs/ROADMAP.md) was written for the Tauri version; its ideas still apply, but Rust/Tauri details map to `electron/` now.

## Layout

```
index.html, src/main.js     UI, Daily call object, host and controller logic (page)
src/protocol.js             message shapes, coordinate maths, input validation
electron/main.cjs           window, permissions, screen-capture source, host approval gate, IPC
electron/daily.cjs          Daily REST: create room + tokens (API key stays in the main process)
electron/input.cjs          nut.js: replay mouse and keyboard on the host
electron/preload.cjs        the few functions the page may call (contextBridge)
scripts/check-protocol.mjs  self-check for the maths (pnpm check)
```
