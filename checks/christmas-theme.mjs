// The Christmas whole-site theme: its stylesheet must only ever match under the theme attribute, so the
// default Crystal Tears look is untouched; the theme choice must persist and fall back to the default;
// and Settings must offer the picker.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const SCOPE = 'html[data-site-theme="christmas"]';

// 1. Every selector in the Christmas stylesheet starts with the theme scope.
const css = readFileSync(new URL("../src/christmas-theme.css", import.meta.url), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "");
const keyframeNames = new Set(["from", "to"]);
const selectors = [];
for (const match of css.matchAll(/([^{}]+)\{/g)) {
  const head = match[1].trim();
  if (!head || head.startsWith("@") || head.startsWith("--")) continue;
  if (keyframeNames.has(head) || /^\d+%$/.test(head)) continue;
  for (const part of head.split(",")) selectors.push(part.trim());
}
const unscoped = selectors.filter((selector) => !selector.startsWith(SCOPE));

// 2. Theme state: default, switching, persistence, and fallback for unknown values.
const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/" });
const { window } = dom;
const store = new Map();
globalThis.window = window;
globalThis.document = window.document;
globalThis.CustomEvent = window.CustomEvent;
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
const { readSiteTheme, applySiteTheme, setSiteTheme, SITE_THEMES } = await import("../src/site-theme.js");

const cases = [
  ["the Christmas stylesheet only matches under its theme attribute", () => {
    assert.ok(selectors.length > 20, `expected many selectors, found ${selectors.length}`);
    assert.deepEqual(unscoped, [], `unscoped selectors: ${unscoped.slice(0, 5).join(" | ")}`);
  }],
  ["the default is Crystal Tears and sets no theme attribute", () => {
    assert.equal(readSiteTheme(), "crystal");
    applySiteTheme("crystal");
    assert.equal(document.documentElement.dataset.siteTheme, undefined);
  }],
  ["choosing Christmas applies the attribute and saves it", () => {
    setSiteTheme("christmas");
    assert.equal(document.documentElement.dataset.siteTheme, "christmas");
    assert.equal(readSiteTheme(), "christmas");
  }],
  ["switching back removes the attribute entirely", () => {
    setSiteTheme("crystal");
    assert.equal(document.documentElement.dataset.siteTheme, undefined);
    assert.equal(readSiteTheme(), "crystal");
  }],
  ["an unknown saved value falls back to the default", () => {
    store.set("ct-site-theme", "halloween");
    assert.equal(readSiteTheme(), "crystal");
    assert.equal(applySiteTheme("halloween"), "crystal");
  }],
  ["both themes are offered", () => {
    assert.deepEqual(SITE_THEMES.map((t) => t.id), ["crystal", "christmas"]);
  }],
];

// 3. Settings offers the picker, and the theme is applied before the first render.
const settings = readFileSync(new URL("../src/SettingsPage.jsx", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
cases.push(["Settings has a Theme section wired to the picker", () => {
  assert.match(settings, /id: "theme", label: "Theme"/);
  assert.match(settings, /case "theme": return <ThemePicker \/>;/);
  assert.match(settings, /setSiteTheme\(theme\.id\)/);
}]);
cases.push(["the saved theme is applied before the app renders", () => {
  assert.match(main, /applySiteTheme\(readSiteTheme\(\)\);\s*\n\s*createRoot/);
  assert.match(main, /import "\.\/christmas-theme\.css";/);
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
