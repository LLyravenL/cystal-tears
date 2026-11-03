// Checks for the experimental virtual browser (server/browser.mjs pure helpers).
// Run: node checks/virtual-browser.mjs
import assert from "node:assert/strict";
import { normalizeBrowserUrl, isSafeNavigation, validateInput, VIEW_W, VIEW_H } from "../server/browser.mjs";

// --- URL normalization / SSRF guards ---
assert.equal(normalizeBrowserUrl("example.com"), "https://example.com/");
assert.equal(normalizeBrowserUrl("https://anilist.co/anime/21"), "https://anilist.co/anime/21");
assert.equal(normalizeBrowserUrl("http://example.com/page?a=1"), "http://example.com/page?a=1");
for (const bad of [
  "file:///etc/passwd", "ftp://example.com", "chrome://settings", "javascript:alert(1)",
  "http://localhost/", "http://127.0.0.1:3001/api/health", "http://169.254.169.254/latest/meta-data",
  "http://192.168.1.1/", "http://10.0.0.5/", "http://172.16.0.1/", "https://user:pass@example.com/",
  "", "   ",
]) {
  assert.throws(() => normalizeBrowserUrl(bad), undefined, `should reject: ${bad}`);
  assert.equal(isSafeNavigation(bad), false, `unsafe: ${bad}`);
}
assert.equal(isSafeNavigation("https://example.com"), true);

// --- input validation ---
const m = validateInput({ kind: "mouse", type: "mousePressed", x: 10, y: 20, button: "left", buttons: 1, clickCount: 1 });
assert.deepEqual(m, { kind: "mouse", type: "mousePressed", x: 10, y: 20, button: "left", buttons: 1, clickCount: 1 });
// coords clamped to the viewport
assert.equal(validateInput({ kind: "mouse", type: "mouseMoved", x: 99999, y: -5, button: "none", buttons: 0, clickCount: 0 }).x, VIEW_W);
assert.equal(validateInput({ kind: "mouse", type: "mouseMoved", x: 99999, y: -5, button: "none", buttons: 0, clickCount: 0 }).y, 0);
// right click allowed
assert.equal(validateInput({ kind: "mouse", type: "mousePressed", x: 1, y: 1, button: "right", buttons: 2, clickCount: 1 }).button, "right");
// wheel
assert.deepEqual(validateInput({ kind: "wheel", x: 5, y: 5, deltaX: -120, deltaY: 240 }), { kind: "wheel", x: 5, y: 5, deltaX: -120, deltaY: 240 });
// key events
const k = validateInput({ kind: "key", keyType: "rawKeyDown", key: "Enter", code: "Enter", vk: 13, modifiers: 0 });
assert.equal(k.vk, 13);
assert.equal(validateInput({ kind: "key", keyType: "char", key: "a", text: "a", vk: 65, modifiers: 0 }).text, "a");
// text insert capped
assert.equal(validateInput({ kind: "text", text: "x".repeat(600) }).text.length, 512);
for (const bad of [
  { kind: "mouse", type: "explode", x: 1, y: 1 },
  { kind: "mouse", type: "mousePressed", x: "abc", y: 1 },
  { kind: "key", keyType: "nope", key: "A" },
  { kind: "text", text: "" },
  { kind: "laser" },
  null,
]) assert.throws(() => validateInput(bad), undefined, `should reject input: ${JSON.stringify(bad)}`);

console.log("virtual-browser checks passed");
