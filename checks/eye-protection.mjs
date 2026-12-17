// The eye-protection tint: on the page normally, moved into whichever element goes full screen, and
// never in the way of clicks. Runs the real module in a DOM; only the browser's fullscreen state is set.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><body><main id='page'></main><div id='player'><iframe></iframe></div></body>");
const { window } = dom;
globalThis.document = window.document;
globalThis.window = window;
globalThis.Event = window.Event;

let fullscreen = null;
Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => fullscreen });

const { setEyeShade } = await import("../src/eye-protection.js");
const shade = () => document.getElementById("ct-eye-shade");

const cases = [
  ["off by default: nothing is shown", () => {
    setEyeShade({ enabled: false, strength: 35 });
    assert.ok(!shade() || shade().style.opacity === "0", "no visible tint");
  }],
  ["on: the tint is on the page with the chosen strength", () => {
    setEyeShade({ enabled: true, strength: 50 });
    assert.equal(shade().parentNode, document.body);
    assert.equal(shade().style.opacity, "0.5");
  }],
  ["never takes clicks away from the controls under it", () => {
    assert.equal(shade().style.pointerEvents, "none");
    assert.equal(shade().style.mixBlendMode, "multiply");
  }],
  ["entering full screen moves the tint into the full-screen element", () => {
    fullscreen = document.getElementById("player");
    document.dispatchEvent(new window.Event("fullscreenchange"));
    assert.equal(shade().parentNode, fullscreen, "it is inside the player that went full screen");
  }],
  ["changing strength while full screen keeps it there", () => {
    setEyeShade({ enabled: true, strength: 20 });
    assert.equal(shade().parentNode, fullscreen);
    assert.equal(shade().style.opacity, "0.2");
  }],
  ["leaving full screen puts it back on the page", () => {
    fullscreen = null;
    document.dispatchEvent(new window.Event("fullscreenchange"));
    assert.equal(shade().parentNode, document.body);
  }],
  ["turning it off hides it everywhere", () => {
    setEyeShade({ enabled: false });
    assert.equal(shade().style.opacity, "0");
  }],
  ["the defaults keep it off and at a gentle strength", () => {
    const prefs = readFileSync(new URL("../src/site-preferences.js", import.meta.url), "utf8");
    assert.match(prefs, /eyeProtection: false,\n  eyeProtectionStrength: 35,/);
  }],
  ["settings has an eye protection panel wired to the graphics preferences", () => {
    const page = readFileSync(new URL("../src/SettingsPage.jsx", import.meta.url), "utf8");
    assert.match(page, /id: "eyes", label: "Eye protection"/);
    assert.match(page, /case "eyes": return/);
    assert.match(page, /setGraphic\("eyeProtection", value\)/);
    assert.match(page, /setGraphic\("eyeProtectionStrength", value\)/);
  }],
  ["the app applies the tint from the saved graphics preferences", () => {
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    assert.match(app, /setEyeShade\(\{ enabled: graphics\.eyeProtection === true, strength: graphics\.eyeProtectionStrength \}\)/);
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); }
  catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
