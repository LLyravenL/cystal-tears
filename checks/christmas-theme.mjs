// The Christmas decoration: its stylesheet must only ever match under the theme attribute, so the default
// look is untouched; it is off by default and saves its choice; the switch lives in the sidebar; and
// Settings no longer has any theme option.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const SCOPE = 'html[data-site-theme="christmas"]';

// 1. Every selector in the Christmas stylesheet starts with the scope.
const css = readFileSync(new URL("../src/christmas-theme.css", import.meta.url), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "");
const selectors = [];
for (const match of css.matchAll(/([^{}]+)\{/g)) {
  const head = match[1].trim();
  if (!head || head.startsWith("@") || head.startsWith("--")) continue;
  if (head === "from" || head === "to" || /^\d+%$/.test(head)) continue;
  for (const part of head.split(",")) selectors.push(part.trim());
}
const unscoped = selectors.filter((selector) => !selector.startsWith(SCOPE));

// 2. The on/off state: off by default, saved, and applied to <html>.
const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/" });
const { window } = dom;
const store = new Map();
globalThis.window = window;
globalThis.document = window.document;
globalThis.CustomEvent = window.CustomEvent;
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
const { readChristmas, applyChristmas, setChristmas } = await import("../src/site-theme.js");

const cases = [
  ["the Christmas stylesheet only matches under its scope", () => {
    assert.ok(selectors.length > 20, `expected many selectors, found ${selectors.length}`);
    assert.deepEqual(unscoped, [], `unscoped selectors: ${unscoped.slice(0, 5).join(" | ")}`);
  }],
  ["off by default: no attribute and no decoration", () => {
    assert.equal(readChristmas(), false);
    applyChristmas(readChristmas());
    assert.equal(document.documentElement.dataset.siteTheme, undefined);
  }],
  ["switching on applies the attribute and saves the choice", () => {
    assert.equal(setChristmas(true), true);
    assert.equal(document.documentElement.dataset.siteTheme, "christmas");
    assert.equal(readChristmas(), true);
  }],
  ["switching off removes the attribute entirely", () => {
    setChristmas(false);
    assert.equal(document.documentElement.dataset.siteTheme, undefined);
    assert.equal(readChristmas(), false);
  }],
  ["a garbage saved value counts as off", () => {
    store.set("ct-christmas-decor", "maybe");
    assert.equal(readChristmas(), false);
  }],
];

// 3. Wiring: the switch and ribbon are in the app, Settings has no theme option, and the saved choice applies before render.
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const settings = readFileSync(new URL("../src/SettingsPage.jsx", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
cases.push(["the sidebar has the Christmas switch", () => {
  assert.match(app, /className=\{`xmas-toggle/);
  assert.match(app, /setChristmasOn\(setChristmas\(!christmas\)\)/);
  assert.match(app, /classList\.add\("xmas-wipe"\)/);
}]);
cases.push(["Settings has no theme option", () => {
  assert.doesNotMatch(settings, /site-theme|ThemePicker|id: "theme"/);
}]);
cases.push(["the saved choice applies before the app renders", () => {
  assert.match(main, /applyChristmas\(readChristmas\(\)\);\s*\n\s*createRoot/);
  assert.match(main, /import "\.\/xmas-toggle\.css";/);
}]);

let failed = 0;
for (const [name, run] of cases) {
  try {
    run();
    console.log(`ok  ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}\n     ${error.message}`);
  }
}
window.close();
if (failed) {
  console.log(`\n${failed} of ${cases.length} checks failed`);
  process.exit(1);
}
console.log(`\n${cases.length}/${cases.length} checks pass`);
