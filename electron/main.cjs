// Electron main process: window, Daily REST (host), screen capture permission, and input injection.
const { app, BrowserWindow, ipcMain, desktopCapturer, session, screen, dialog } = require("electron");
const path = require("node:path");
const { createRoom } = require("./daily.cjs");

let win = null;
let controlGranted = false; // set only by the host's "Allow" click; input is refused otherwise

const MAX_EVENTS_PER_SEC = 240; // main-process backstop; the page already limits to 120/s
let sent = 0, windowStart = 0;

function validEvent(m) {
  if (!m || typeof m.t !== "string") return false;
  const num = (v) => typeof v === "number" && Number.isFinite(v);
  switch (m.t) {
    case "mv": return num(m.x) && num(m.y);
    case "dn": case "up": return num(m.x) && num(m.y) && [0, 1, 2].includes(m.b);
    case "sc": return num(m.dy);
    case "kd": case "ku": return typeof m.k === "string" && m.k.length > 0 && m.k.length <= 20;
    default: return false;
  }
}

function fromOurWindow(e) {
  return win && !win.isDestroyed() && e.sender === win.webContents;
}

function createWindow() {
  win = new BrowserWindow({
    width: 1000, height: 760, title: "Daily Remote Desktop", backgroundColor: "#0f1218",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  win.setMenuBarVisibility(false);
  // Never navigate away from the app and never open other windows.
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
}

app.whenReady().then(() => {
  const ses = session.defaultSession;
  // Camera/mic/screen capture only; everything else is denied.
  ses.setPermissionRequestHandler((_wc, permission, cb) => cb(["media", "display-capture"].includes(permission)));
  // The host shares the primary screen without a picker (the sharing itself needs the host to press the button).
  ses.setDisplayMediaRequestHandler(async (_req, callback) => {
    try {
      const primaryId = String(screen.getPrimaryDisplay().id);
      const sources = await desktopCapturer.getSources({ types: ["screen"] });
      const src = sources.find((s) => s.display_id === primaryId) || sources[0];
      callback(src ? { video: src } : {});
    } catch { callback({}); }
  });

  ipcMain.handle("create-room", async (e, apiKey) => {
    if (!fromOurWindow(e)) throw new Error("forbidden");
    return createRoom(apiKey);
  });

  // The Allow/Deny decision is made here, in a native dialog the page cannot click.
  ipcMain.handle("confirm-control", async (e) => {
    if (!fromOurWindow(e)) throw new Error("forbidden");
    const { response } = await dialog.showMessageBox(win, {
      type: "warning", buttons: ["Deny", "Allow"], defaultId: 0, cancelId: 0, noLink: true,
      title: "Remote control request",
      message: "A controller wants to control your mouse and keyboard.",
      detail: "Only allow this if you started the session and trust the person you sent the code to.",
    });
    controlGranted = response === 1;
    sent = 0; windowStart = Date.now();
    return controlGranted;
  });
  ipcMain.handle("revoke-control", (e) => { if (fromOurWindow(e)) controlGranted = false; });

  ipcMain.handle("inject", async (e, ev) => {
    if (!fromOurWindow(e) || !controlGranted || !validEvent(ev)) return;
    const now = Date.now();
    if (now - windowStart > 1000) { windowStart = now; sent = 0; }
    if (++sent > MAX_EVENTS_PER_SEC) return;
    try { await require("./input.cjs").inject(ev); } catch (err) { console.warn("inject failed:", err.message); }
  });

  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("window-all-closed", () => app.quit());
