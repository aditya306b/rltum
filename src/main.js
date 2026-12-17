import Daily from "@daily-co/daily-js";
import { toFraction, encodeCode, decodeCode, validInput, MAX_INPUT_PER_SEC } from "./protocol.js";

const $ = (id) => document.getElementById(id);
const status = (s) => ($("status").textContent = s);
const errText = (e) => (e && (e.message || e.errorMsg)) || JSON.stringify(e) || String(e);
let call = null;            // Daily call object
let reqTimer = null;        // controller: re-sends "req" until the host answers
let controllerId = null;    // session id of the one approved controller (host side)
let askPending = false;     // a native Allow/Deny dialog is open (host side)
const denied = new Set();   // controller sessions the host already said no to (host side)
let sent = 0, windowStart = 0; // simple rate limit for incoming input (host side)

function newCall() {
  if (call) call.destroy();
  call = Daily.createCallObject({ subscribeToTracksAutomatically: true });
  return call;
}
function stopAsking() { if (reqTimer) { clearInterval(reqTimer); reqTimer = null; } }
function reset() {
  stopAsking();
  if (call) { call.leave().catch(() => {}); call.destroy(); call = null; }
  controllerId = null;
  window.api.revokeControl();
  $("banner").style.display = "none";
  $("stage").style.display = "none";
  $("host-out").classList.add("hidden");
  $("leave-btn").classList.add("hidden");
  $("screen").srcObject = null;
  status("Idle.");
}

// ---------------------------------------------------------------- host
$("host-btn").onclick = async () => {
  try {
    status("Creating a private room...");
    const room = await window.api.createRoom($("api-key").value.trim());
    $("api-key").value = "";
    const c = newCall();
    c.on("app-message", onHostMessage);
    c.on("participant-left", (e) => { if (e.participant.session_id === controllerId) endControl("Controller left."); });
    await c.join({ url: room.url, token: room.host_token, startVideoOff: true, startAudioOff: true });
    await c.startScreenShare();
    $("code").textContent = encodeCode(room.url, room.controller_token);
    $("host-out").classList.remove("hidden");
    status("Sharing your screen. Waiting for a controller (nobody can control until you approve).");
  } catch (e) { reset(); status("Host error: " + errText(e)); }
};
$("copy-btn").onclick = () => navigator.clipboard.writeText($("code").textContent);
$("stop-btn").onclick = () => { if (call && controllerId) call.sendAppMessage({ t: "end" }, "*"); reset(); };

function endControl(msg) {
  controllerId = null;
  window.api.revokeControl();
  $("banner").style.display = "none";
  status(msg);
}

async function onHostMessage(e) {
  const m = e.data, from = e.fromId;
  if (m && m.t === "req") {
    if (controllerId) return call.sendAppMessage({ t: from === controllerId ? "grant" : "deny" }, from);   // one controller at a time
    if (denied.has(from)) return call.sendAppMessage({ t: "deny" }, from);
    if (askPending) return;               // the controller re-sends "req" until answered; show one dialog only
    askPending = true;
    let ok = false;
    try { ok = await window.api.confirmControl(); }   // native dialog in the main process
    finally { askPending = false; }
    if (ok) {
      controllerId = from; sent = 0; windowStart = Date.now();
      $("banner").style.display = "block";
      status("A controller is connected and in control.");
      call.sendAppMessage({ t: "grant" }, from);
    } else { denied.add(from); call.sendAppMessage({ t: "deny" }, from); }
    return;
  }
  if (from !== controllerId || !validInput(m)) return;                  // only the approved controller
  const now = Date.now();
  if (now - windowStart > 1000) { windowStart = now; sent = 0; }
  if (++sent > MAX_INPUT_PER_SEC) return;
  try { await window.api.inject(m); } catch (err) { console.warn("inject failed", err); }
}

// ---------------------------------------------------------- controller
$("join-btn").onclick = async () => {
  try {
    const { u, t } = decodeCode($("join-code").value);
    status("Joining...");
    const c = newCall();
    c.on("app-message", onControllerMessage);
    c.on("track-started", onTrack);
    c.on("left-meeting", () => reset());
    await c.join({ url: u, token: t, startVideoOff: true, startAudioOff: true });
    $("leave-btn").classList.remove("hidden");
    status("Joined. Waiting for the host to approve control...");
    // The host may not know about us yet when the first message goes out (it is then dropped), so retry every 2 s.
    let tries = 0;
    const ask = () => {
      if (++tries > 30) { stopAsking(); status("No answer from the host. Leave and try again."); return; }
      c.sendAppMessage({ t: "req" }, "*");
    };
    ask();
    reqTimer = setInterval(ask, 2000);
  } catch (e) { reset(); status("Join error: " + errText(e)); }
};
$("leave-btn").onclick = reset;

function onTrack(e) {
  if (e.track.kind !== "video" || e.type !== "screenVideo" || e.participant.local) return;
  $("screen").srcObject = new MediaStream([e.track]);
  $("stage").style.display = "block";
}
function onControllerMessage(e) {
  const m = e.data;
  if (!m) return;
  if (m.t === "grant" || m.t === "deny") stopAsking();
  if (m.t === "grant") { status("Control granted. Click the video to start; keys go to the host."); attachInput(); $("screen").focus(); }
  if (m.t === "deny") status("The host denied control. You can still watch.");
  if (m.t === "end") { status("The host ended the session."); reset(); }
}

let attached = false;
function attachInput() {
  if (attached) return; attached = true;
  const v = $("screen");
  const send = (msg) => call && call.sendAppMessage(msg, "*");
  const frac = (ev) => toFraction(ev.clientX, ev.clientY, v.getBoundingClientRect(), v.videoWidth, v.videoHeight);
  let last = 0;
  v.addEventListener("pointermove", (ev) => {
    const now = performance.now(); if (now - last < 16) return; last = now;   // ~60 moves per second
    const f = frac(ev); if (f) send({ t: "mv", ...f });
  });
  v.addEventListener("pointerdown", (ev) => { const f = frac(ev); if (f) { v.focus(); send({ t: "dn", ...f, b: ev.button }); } });
  v.addEventListener("pointerup", (ev) => { const f = frac(ev); if (f) send({ t: "up", ...f, b: ev.button }); });
  v.addEventListener("wheel", (ev) => { ev.preventDefault(); send({ t: "sc", dy: Math.sign(ev.deltaY) }); }, { passive: false });
  v.addEventListener("contextmenu", (ev) => ev.preventDefault());
  v.addEventListener("keydown", (ev) => { ev.preventDefault(); send({ t: "kd", k: ev.key }); });
  v.addEventListener("keyup", (ev) => { ev.preventDefault(); send({ t: "ku", k: ev.key }); });
}
