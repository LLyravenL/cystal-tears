// The mobile navigation drawer must look the same while it is scrolled. It used to lose its blur,
// and gain a white edge, on every scroll, which darkened the page showing through it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/App.css", import.meta.url), "utf8");

const cases = [
  ["the drawer no longer changes on scroll", () => {
    assert.doesNotMatch(app, /is-scrolling/, "no scroll class is toggled");
    assert.doesNotMatch(css, /is-scrolling/, "no rule answers to it");
  }],
  ["nothing switches the drawer's blur off during a scroll", () => {
    assert.doesNotMatch(css, /\.sidebar\.is-scrolling[^{]*\{[^}]*backdrop-filter/, "no scroll-only blur rule for the drawer");
  }],
  ["the drawer's glass blur still applies on mobile", () => {
    assert.match(css, /\.glass \{ backdrop-filter: blur\(var\(--ct-glass-blur\)\)/, "the glass blur is still defined");
    assert.match(css, /\.sidebar,\s*\.sidebar\.open \{[\s\S]*?overflow-y: auto !important;/, "the drawer still scrolls on its own");
  }],
  ["the drawer's focus and keyboard handling are unchanged", () => {
    assert.match(app, /sidebarRef\.current\?\.querySelector\("button"\)\?\.focus/);
    assert.match(app, /if \(event\.key === "Escape"\) setMenu\(false\);/);
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); }
  catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
