// Message shapes and coordinate maths shared by host and controller.
// Everything the controller sends is tiny JSON sent over Daily app messages.
//
//   controller -> host: {t:"req"}                         ask for control
//                       {t:"mv",x,y}                      mouse move   (x,y in 0..1 of the video)
//                       {t:"dn",x,y,b} / {t:"up",x,y,b}   mouse button (b: 0 left, 1 middle, 2 right)
//                       {t:"sc",dy}                       scroll (dy > 0 scrolls down)
//                       {t:"kd",k} / {t:"ku",k}           key down / up (k is KeyboardEvent.key)
//   host -> controller: {t:"grant"} | {t:"deny"} | {t:"end"}

export const MAX_INPUT_PER_SEC = 120;

/** Position of a pointer event inside the rendered video, as fractions 0..1.
 *  Handles `object-fit: contain` letterboxing, so clicks match the host screen. */
export function toFraction(clientX, clientY, rect, videoW, videoH) {
  if (!videoW || !videoH || !rect.width || !rect.height) return null;
  const scale = Math.min(rect.width / videoW, rect.height / videoH);
  const w = videoW * scale, h = videoH * scale;
  const left = rect.left + (rect.width - w) / 2, top = rect.top + (rect.height - h) / 2;
  const x = (clientX - left) / w, y = (clientY - top) / h;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null; // pointer is on a black bar
  return { x, y };
}

/** Fractions -> real pixels on the host's display. */
export function toPixels(x, y, screenW, screenH) {
  const cl = (v) => Math.min(1, Math.max(0, v));
  return { px: Math.round(cl(x) * (screenW - 1)), py: Math.round(cl(y) * (screenH - 1)) };
}

/** Room code = base64 of {u: room url, t: controller token}. */
export function encodeCode(url, token) {
  return btoa(JSON.stringify({ u: url, t: token }));
}
export function decodeCode(code) {
  const o = JSON.parse(atob(code.trim()));
  if (typeof o.u !== "string" || typeof o.t !== "string") throw new Error("bad code");
  return o;
}

/** Host-side check: is this message one the host should act on? */
export function validInput(m) {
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
