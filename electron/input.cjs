// Replays validated remote input on this machine (Linux X11 and Windows) with nut.js.
const { screen } = require("electron");
const { mouse, keyboard, Key, Point, Button } = require("@nut-tree-fork/nut-js");

mouse.config.autoDelayMs = 0;
keyboard.config.autoDelayMs = 0;

const BUTTONS = [Button.LEFT, Button.MIDDLE, Button.RIGHT];
const NAMED = {
  Enter: Key.Enter, Backspace: Key.Backspace, Tab: Key.Tab, Escape: Key.Escape, Delete: Key.Delete,
  Home: Key.Home, End: Key.End, PageUp: Key.PageUp, PageDown: Key.PageDown,
  ArrowUp: Key.Up, ArrowDown: Key.Down, ArrowLeft: Key.Left, ArrowRight: Key.Right,
  Shift: Key.LeftShift, Control: Key.LeftControl, Alt: Key.LeftAlt, Meta: Key.LeftSuper, " ": Key.Space,
};
for (let i = 1; i <= 12; i++) NAMED["F" + i] = Key["F" + i];

function keyFor(k) {
  if (NAMED[k]) return NAMED[k];
  if (/^[a-z]$/i.test(k)) return Key[k.toUpperCase()];   // shift state comes from the held Shift key
  if (/^[0-9]$/.test(k)) return Key["Num" + k];
  return null;
}

/** Fractions (0..1) of the shared (primary) display -> physical pixel position. */
function toPoint(ev) {
  const cl = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
  const b = screen.getPrimaryDisplay().bounds; // in DIPs
  const dip = {
    x: Math.round(b.x + cl(ev.x) * (b.width - 1)),
    y: Math.round(b.y + cl(ev.y) * (b.height - 1)),
  };
  const p = typeof screen.dipToScreenPoint === "function" ? screen.dipToScreenPoint(dip) : dip;
  return new Point(p.x, p.y);
}

async function inject(ev) {
  switch (ev.t) {
    case "mv": return mouse.setPosition(toPoint(ev));
    case "dn": await mouse.setPosition(toPoint(ev)); return mouse.pressButton(BUTTONS[ev.b]);
    case "up": await mouse.setPosition(toPoint(ev)); return mouse.releaseButton(BUTTONS[ev.b]);
    case "sc": return ev.dy > 0 ? mouse.scrollDown(3) : mouse.scrollUp(3);
    case "kd": {
      const k = keyFor(ev.k);
      if (k !== null && k !== undefined) return keyboard.pressKey(k);
      if ([...ev.k].length === 1) return keyboard.type(ev.k); // punctuation and other characters
      return;                                                  // media keys etc. are not mapped yet
    }
    case "ku": {
      const k = keyFor(ev.k);
      if (k !== null && k !== undefined) return keyboard.releaseKey(k);
      return;
    }
  }
}

module.exports = { inject };
