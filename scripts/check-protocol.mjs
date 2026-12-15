// Quick self-check of the coordinate maths and code format: `pnpm check`.
import assert from "node:assert/strict";
import { toFraction, toPixels, encodeCode, decodeCode, validInput } from "../src/protocol.js";

// 1920x1080 video shown in a 1000x1000 box -> letterboxed top/bottom (bars of ~218.75px)
const rect = { left: 0, top: 0, width: 1000, height: 1000 };
assert.equal(toFraction(500, 10, rect, 1920, 1080), null, "click on the black bar is ignored");
const mid = toFraction(500, 500, rect, 1920, 1080);
assert.ok(Math.abs(mid.x - 0.5) < 1e-9 && Math.abs(mid.y - 0.5) < 1e-9, "centre maps to centre");
const tl = toFraction(0, 218.75, rect, 1920, 1080);
assert.ok(Math.abs(tl.x) < 1e-9 && Math.abs(tl.y) < 1e-9, "top-left of the picture");
assert.deepEqual(toPixels(0, 0, 1920, 1080), { px: 0, py: 0 });
assert.deepEqual(toPixels(1, 1, 1920, 1080), { px: 1919, py: 1079 });
assert.deepEqual(toPixels(2, -1, 1920, 1080), { px: 1919, py: 0 }, "out of range is clamped");
assert.deepEqual(decodeCode(encodeCode("https://x.daily.co/r", "tok")), { u: "https://x.daily.co/r", t: "tok" });
assert.throws(() => decodeCode("not base64 json"));
assert.ok(validInput({ t: "mv", x: 0.1, y: 0.2 }) && !validInput({ t: "mv", x: "a", y: 1 }) && !validInput({ t: "zz" }) && !validInput({ t: "dn", x: 0, y: 0, b: 9 }));
console.log("protocol checks passed");
