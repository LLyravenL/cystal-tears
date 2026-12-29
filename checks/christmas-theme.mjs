// The Christmas decoration must be overlay-only: it may add ribbons, snow and sweeps on top of the page,
// but it must never change the layout or styling of anything. It is off by default, the switch saves its
// choice, and Settings has no theme option.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const SCOPE = 'html[data-site-theme="christmas"]';
const css = readFileSync(new URL("../src/christmas-theme.css", import.meta.url), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "");

// The only elements the decoration may paint on: fixed overlays on the page and its pseudo-elements.
// The decoration's own elements (.xmas-*), and the bunting along the top edge of the app.
const ALLOWED_TARGET = /^(\.xmas-|\*|\.aero-app::before|\.aero-app::after|\.brand$|\.sidebar$|\.navigation-scrim$)/;
// Properties that would change layout, spacing, type or colour of real content. Overlays may use none of them.
// (width/height are allowed: every overlay is fixed-position, so its size never moves real content.)
// border-radius and filter are allowed: the dots, ribbons and trees are overlays, so their shape and glow never move real content.
// backdrop-filter stays forbidden: it would blur what is underneath.
const FORBIDDEN_PROPERTY = /^(color|font|font-.*|letter-spacing|line-height|text-.*|padding.*|margin.*|border(?!-radius$).*|display|flex.*|grid.*|float|max-width|min-width|justify-.*|align-.*|gap|backdrop-filter|overflow.*|visibility)$/;

const rules = [];
for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const head = match[1].trim();
  if (!head || head.startsWith("@") || head.startsWith("--")) continue;
  // Keyframe steps ("from", "to", "0%, 12%") are not selectors.
  if (head.split(",").every((part) => /^(from|to|\d+(\.\d+)?%)$/.test(part.trim()))) continue;
  const declarations = match[2].split(";").map((d) => d.trim()).filter(Boolean).map((d) => d.split(":")[0].trim());
  for (const part of head.split(",")) rules.push({ selector: part.trim(), properties: declarations });
}

const unscoped = rules.filter((rule) => !rule.selector.startsWith(SCOPE));
const offTarget = rules.filter((rule) => {
  const target = rule.selector.slice(SCOPE.length).replace(/^\.ct-motion-reduced/, "").trim();
  return !ALLOWED_TARGET.test(target);
});
const touchesLayout = rules.flatMap((rule) => rule.properties.filter((p) => FORBIDDEN_PROPERTY.test(p)).map((p) => `${rule.selector}: ${p}`));

// On/off state.
const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.test/" });
const { window } = dom;
const store = new Map();
globalThis.window = window;
globalThis.document = window.document;
globalThis.CustomEvent = window.CustomEvent;
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
const { readChristmas, applyChristmas, setChristmas } = await import("../src/site-theme.js");
const decor = await import("../src/christmas-decor.js");

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const settings = readFileSync(new URL("../src/SettingsPage.jsx", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");

const cases = [
  ["the decoration only paints overlays on the page", () => {
    assert.ok(rules.length > 5, `expected rules, found ${rules.length}`);
    assert.deepEqual(unscoped.map((r) => r.selector), [], "every rule must sit under the Christmas scope");
    assert.deepEqual(offTarget.map((r) => r.selector), [], "rules may only target page overlays");
  }],
  ["no rule changes layout, spacing, type, colour or filters", () => {
    assert.deepEqual(touchesLayout, [], `styling that changes the site: ${touchesLayout.slice(0, 5).join(" | ")}`);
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
  ["every page gets its own overlay mix", () => {
    const views = Object.keys(decor.DECOR_MIX).filter((v) => v !== "default");
    assert.ok(views.length >= 12, `expected a mix for each page, found ${views.length}`);
    const signatures = views.map((v) => JSON.stringify(decor.DECOR_MIX[v]));
    assert.equal(new Set(signatures).size, views.length, "two pages share an identical mix");
    const counts = views.map((v) => decor.buildDecorItems(v, () => 0.5).items.length);
    assert.ok(new Set(counts).size > 3, "pages should differ in how much they decorate");
    assert.equal(decor.buildDecorItems("no-such-page", () => 0.5).view, "default");
  }],
  ["snow falls in the screen-fixed layer, so it stays after scrolling", () => {
    decor.mountDecor("home");
    assert.ok(document.querySelectorAll(`#${decor.RISE_ID} > .xmas-flake`).length > 0);
    assert.equal(document.querySelectorAll(`#${decor.LAYER_ID} .xmas-flake`).length, 0);
    decor.unmountDecor();
  }],
  ["the layer is decorative only: hidden from assistive tech, appended outside the app", () => {
    decor.mountDecor("watch");
    const layer = document.getElementById(decor.LAYER_ID);
    assert.equal(layer.getAttribute("aria-hidden"), "true");
    assert.equal(layer.parentNode, document.body, "appended to body, outside the app tree");
    assert.equal(layer.dataset.view, "watch");
    decor.unmountDecor();
  }],
  ["switching a page refreshes the layer; switching off removes it", () => {
    decor.mountDecor("title");
    assert.equal(document.getElementById(decor.LAYER_ID).dataset.view, "title");
    assert.ok(document.querySelector(".xmas-bauble"), "title pages show baubles");
    decor.unmountDecor();
    assert.equal(document.getElementById(decor.LAYER_ID), null);
  }],
  ["each page change: a soft shimmer and confetti, then it clears itself", () => {
    decor.mountDecor("home");
    const nodes = decor.burstDecor(() => 0.5);
    assert.equal(nodes.filter((n) => n.classList.contains("xmas-shimmer")).length, 2, "two soft shimmers");
    assert.equal(nodes.filter((n) => n.classList.contains("xmas-piece")).length, 32, "a shower of confetti");
    assert.equal(nodes.length, 34, "nothing else is thrown across the screen");
    decor.unmountDecor();
  }],
  ["no floating trees or gifts remain in the overlay layer", () => {
    const decorSource = readFileSync(new URL("../src/christmas-decor.js", import.meta.url), "utf8");
    assert.doesNotMatch(decorSource, /xmas-tree|xmas-gift|trees:|gifts:/);
    assert.doesNotMatch(css, /xmas-tree|xmas-gift/);
  }],
  ["the Christmas tree is a real transparent image, with presents beneath it and anime picks beside it", () => {
    const section = readFileSync(new URL("../src/ChristmasTree.jsx", import.meta.url), "utf8");
    assert.match(section, /tree-with-gifts\.png/, "the tree picture already includes the presents beneath it");
    assert.equal((section.match(/\{ mal: (?:\d+|null), title:/g) || []).length, 25, "the 25 Christmas anime picks");
    assert.match(section, /className=\"xt-rail\"/, "the covers sit in one row on phones, a grid from tablet up");
    assert.doesNotMatch(section, /xt-see-all/, "no See all split: all 18 covers show");
    assert.doesNotMatch(section, /xt-pick-text|<h3>\{pick\.title\}/, "the cards are pictures only, no text");
    assert.match(section, /fetchJikan\(`anime\/\$\{p\.mal\}\/full`\)/);
    assert.match(section, /xt-collection/, "the anime sit behind one collection tile, not a long list");
    assert.match(section, /onClick=\{open\}/, "a card click opens its anime");
    assert.match(section, /<ChristmasWishes \/>/, "the wish bar sits inside the tree section");
    assert.match(section, /className=\{`xt-admin/, "an Admin button sits in the section");
    assert.ok(existsSync(new URL("../public/christmas/tree-with-gifts.png", import.meta.url)), "the tree image is in public/");
  }],
  ["the tree is shown only in Christmas mode, between the featured shows and Continue watching", () => {
    assert.match(app, /\{christmas && <ChristmasTree onOpen=\{openTitle\} \/>\}\s*\n\s*<div className=\"home-shelves\">/, "the tree gets the open handler and nothing else sits under it");
    const featured = app.indexOf("discovery-strip");
    const tree = app.indexOf("<ChristmasTree onOpen");
    const history = app.indexOf("<HistoryShelf");
    assert.ok(featured > 0 && featured < tree && tree < history, "tree sits after the featured area and before Continue watching");
    assert.match(app, /\{graphics\.ambientBubbles && !christmas &&/, "floating bubbles are off in Christmas mode");
  }],
  ["the tree's own stylesheet is scoped to Christmas mode", () => {
    const treeCss = readFileSync(new URL("../src/christmas-tree.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const selectors = [...treeCss.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((s) => s && !s.startsWith("@") && !/^(from|to|\d+%)$/.test(s));
    assert.ok(selectors.length > 10);
    assert.deepEqual(selectors.filter((s) => !s.startsWith(SCOPE)), [], "every tree rule sits under the Christmas scope");
  }],
  ["no two ornaments on the same edge overlap, on any page", () => {
    for (const view of Object.keys(decor.DECOR_MIX)) {
      const boxes = decor.staticSpots(view).map((s) => {
        const top = s.y + 70;
        return { name: s.name, edge: s.corner.endsWith("l") ? "left" : "right", left: s.x, right: s.x + s.size, top, bottom: top + s.size };
      });
      for (let i = 0; i < boxes.length; i += 1) {
        for (let j = i + 1; j < boxes.length; j += 1) {
          const a = boxes[i];
          const b = boxes[j];
          if (a.edge !== b.edge) continue;
          // Two ornaments overlap only when they share both a horizontal and a vertical range (a row side by side does not).
          const overlap = a.top < b.bottom && b.top < a.bottom && a.left < b.right && b.left < a.right;
          assert.ok(!overlap, `${view}: ${a.name} overlaps ${b.name} on the ${a.edge} edge`);
        }
      }
    }
  }],
  ["every page has a string of twinkling lights on a wire", () => {
    for (const view of Object.keys(decor.DECOR_MIX)) {
      const { items } = decor.buildDecorItems(view, () => 0.5);
      const bulbs = items.filter((i) => i.kind === "bulb");
      assert.ok(bulbs.length >= 20, `${view} needs a proper string of lights`);
      assert.ok(items.some((i) => i.kind === "wire"), `${view} has the wire`);
      assert.ok(bulbs.every((b) => b.dur > 0 && b.dur <= 2.2), `${view} bulbs twinkle`);
    }
    decor.mountDecor("profile");
    assert.ok(document.querySelector(".xmas-strand svg.xmas-wire path"), "the wire is drawn");
    assert.ok(document.querySelectorAll(".xmas-strand .xmas-bulb").length >= 30, "the bulbs are drawn");
    decor.unmountDecor();
  }],
  ["the crossing ribbons are gone from the code and the stylesheet", () => {
    const decorSource = readFileSync(new URL("../src/christmas-decor.js", import.meta.url), "utf8");
    assert.doesNotMatch(decorSource, /xmas-sweep|xmas-ribbon|ribbons:/);
    assert.doesNotMatch(css, /xmas-sweep|xmas-ribbon|xmas-glint|xmas-ride/);
  }],
  ["the sidebar has the Christmas switch and the page change hooks", () => {
    assert.match(app, /className=\{`xmas-toggle/);
    assert.match(app, /setChristmasOn\(setChristmas\(!christmas\)\)/);
    assert.match(app, /mountDecor\(view, xmasLights, [^)]*\);\s*\n\s*burstDecor\(\);/);
  }],
  ["Settings has no theme option", () => {
    // The Theme & addons section holds the Default theme and the Christmas addon. The old theme picker stays removed.
    assert.doesNotMatch(settings, /ThemePicker|id: "theme-picker"/);
  }],
  ["the saved choice applies before the app renders", () => {
    assert.match(main, /applyChristmas\(readChristmas\(\)\);\s*\n\s*createRoot/);
    assert.match(main, /import "\.\/xmas-toggle\.css";/);
  }],
  ["no holiday greeting popup interrupts watching", () => {
    assert.equal(existsSync(new URL("../src/HolidayPopup.jsx", import.meta.url)), false, "greeting component removed");
    assert.equal(existsSync(new URL("../src/holiday-popup.css", import.meta.url)), false, "greeting styles removed");
    assert.doesNotMatch(app, /HolidayPopup/, "the greeting is not mounted");
    assert.doesNotMatch(readFileSync(new URL("../src/i18n.js", import.meta.url), "utf8"), /Grab something warm/, "greeting text gone from translations");
  }],
];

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
