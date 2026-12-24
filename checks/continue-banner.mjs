// Continue Watching banner order: the title's Catbox picture first, then TMDB, then Kitsu (never the
// forest default), and otherwise the cover, zoomed to fill the widescreen frame.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/App.css", import.meta.url), "utf8");
const start = app.indexOf("export function HistoryThumb");
const thumb = app.slice(start, app.indexOf("function HistoryShelf(", start));

const tests = [
  ["the title's Catbox picture is used first", () => {
    const catbox = thumb.indexOf("userTitleBackdropCandidates(mal, ani)[0]");
    assert.ok(catbox > 0 && catbox < thumb.indexOf("fetchTMDbBannerCached(name)"), "Catbox comes before TMDB");
    assert.match(thumb, /if \(catbox\) return catbox;/);
  }],
  ["TMDB comes second, before Kitsu", () => {
    const tmdb = thumb.indexOf("fetchTMDbBannerCached(name)");
    assert.ok(tmdb > 0 && thumb.indexOf("loadKitsuBanner(kitsuKey)") > tmdb);
    assert.match(thumb, /if \(tmdb\) return tmdb;/);
  }],
  ["Kitsu comes third, and the forest default never counts as a banner", () => {
    assert.match(thumb, /if \(kitsu && kitsu !== KITSU_DEFAULT_BANNER\) return kitsu;/);
  }],
  ["with nothing else, the card falls back to the cover (empty banner)", () => {
    assert.match(thumb, /setBanner\(url \|\| ""\)/);
    assert.match(thumb, /<Thumb anime=\{\{ \.\.\.anime, bannerImage: banner \}\} banner \/>/);
  }],
  ["the cover is zoomed to fill the 16:9 frame", () => {
    assert.match(css, /\.resume-art \{[^}]*aspect-ratio: 16\/9;[^}]*\}/);
    assert.match(css, /\.resume-art img \{[^}]*object-fit: cover;[^}]*\}/);
  }],
  ["the Catbox list is imported where the card uses it", () => {
    assert.match(app, /userTitleBackdropCandidates[^\n]*from "\.\/title-banners\.js"/);
  }],
];

let passed = 0;
for (const [name, run] of tests) {
  run();
  passed += 1;
  console.log(`ok  ${name}`);
}
console.log(`\n${passed}/${tests.length} checks pass`);
