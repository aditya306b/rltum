# Roadmap: what is left and how to do it

> **Note (Electron port):** the app now runs on Electron (Ubuntu X11 + Windows) instead of Tauri/Rust. Below, `src-tauri/main.rs` is now `electron/*.cjs`, `enigo` is `nut.js`, and `pnpm tauri dev` is `pnpm start`. Item 1 (WebKitGTK has no WebRTC) is what caused the switch.


Written on 16 Dec 2026 after the first basic version. Items are in suggested order. "Why" explains the problem, "How" is the plan, "Done when" is a test you can run.

## 0. Run it once (do this first)
- **Status (17 Dec 2026):** `cargo check` passes on the Rust side with no code changes (enigo 0.2 calls are valid). It has not been launched yet: `pnpm tauri dev` needs a display, and `create_room` has not been called against a real Daily account.
- **How:** install Rust (`rustup`), on Ubuntu `sudo apt install libwebkit2gtk-4.1-dev build-essential libssl-dev libayatana-appindicator3-dev librsvg2-dev`, then `pnpm install && pnpm tauri dev`.
- **Done when:** the window opens and `create_room` returns a room with a valid Daily API key.

## 1. End-to-end test with two machines
- **How:** run the app on two computers (or one machine plus a phone-sized second user). Host: create room, share screen. Controller: join, approve, move the mouse, type text.
- **Done when:** the cursor on the host follows the controller within about 200 ms and typed text appears correctly (including capital letters and symbols).
- **Watch for:** `getDisplayMedia` inside the Tauri webview. On Linux (WebKitGTK) screen capture may be missing or need a portal. If so, capture in Rust instead (`xcap` or `scrap` crate) and feed frames to Daily with a custom video track, or use a Chromium-based webview.

## 2. Multiple monitors and window sharing
- **Why:** `screen_size` uses the main display, but the user may share another monitor or one window, so clicks land in the wrong place.
- **How:** add a Rust command that lists displays (`xcap::Monitor::all()`), let the host pick one, share exactly that display, and send its origin and size to the controller. Map fractions to `origin + fraction * size`. For window sharing, map into the window rectangle and keep it updated.
- **Done when:** clicking the corner of the controller's video hits the same corner of the chosen monitor on a two-monitor host.

## 3. Keyboard completeness
- **Why:** only letters, digits, common keys and F1 to F12 are mapped. Dead keys, non-US layouts, IME input and media keys are missing.
- **How:** send `KeyboardEvent.code` (physical key) as well as `key`, and map to enigo `Key::Other(keycode)` where needed; for text input prefer sending the final characters (`enigo.text`) when the controller uses an IME. Add a toolbar button that sends Ctrl+Alt+Del or the OS equivalent where allowed.
- **Done when:** typing in Hindi (IME) and a German layout produces the right characters on the host.

## 4. Clipboard sync
- **How:** a second message type `{t:"clip",text}`. Both sides ask the user once ("share clipboard?") and send only when they press a "Send clipboard" button (do not sync silently). Limit size (for example 64 KB) and text only at first. Use Tauri's clipboard plugin on the host.
- **Done when:** text copied on the controller can be pasted on the host and the other way round.

## 5. Performance and video quality
- **How:** measure first. Log CPU, frame rate and round-trip time (send `{t:"ping",ts}` and reply) and show them in the UI. Then try: lower capture resolution on weak links, 30 fps cap, hardware encoding (WebRTC picks it when the webview supports it; in a Rust capture route use VA-API, NVENC or VideoToolbox through the encoder crate of your choice).
- **Done when:** on a normal home connection the stream stays above 20 fps and input latency is under about 150 ms, with the numbers visible in the app.

## 6. Security hardening
- Show the controller's name and let the host pick "view only" or "full control".
- Add a hotkey on the host (for example Ctrl+Shift+Esc) that immediately revokes control, even if the webview is not focused.
- One-time room codes: the code already expires in one hour; also close the room after the first session ends.
- Never log tokens. Consider keeping the Daily API key in the OS keychain (`keyring` crate) instead of typing it each time.
- Review the Tauri capabilities (`src-tauri/capabilities/default.json`) and keep them minimal.

## 7. Packaging
- `pnpm tauri build` for installers. Sign the macOS and Windows builds if you want to share them. Add a GitHub Actions workflow that builds for all three systems on tag.

## 8. Optional: pure Rust route
- Only if Daily's JS SDK in a webview becomes a problem: use the LiveKit Rust SDK, or `webrtc-rs` with your own signalling and a TURN server (coturn or a paid TURN). This costs more work and money; Daily has no Rust SDK.

## Platform reminders
- Linux Wayland blocks capture and injection for normal apps; use X11 on the host.
- macOS needs Screen Recording and Accessibility permission for the app.
- Windows cannot control elevated (administrator) windows unless the app is elevated too.
