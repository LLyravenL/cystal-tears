// Continue Watching banner order: TMDB first, then Kitsu (never the forest default), then the title's
// Catbox picture only, and otherwise the cover, zoomed to fill the widescreen frame.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/App.css", import.meta.url), "utf8");
const start = app.indexOf("export function HistoryThumb");
const thumb = app.slice(start, app.indexOf("function HistoryShelf(", start));

const tests = [
  ["TMDB is asked first and returned when it has a banner", () => {
    const tmdb = thumb.indexOf("fetchTMDbBannerCached(name)");
    const kitsu = thumb.indexOf("loadKitsuBanner(kitsuKey)");
    assert.ok(tmdb > 0 && kitsu > tmdb, "TMDB comes before Kitsu");
    assert.match(thumb, /if \(tmdb\) return tmdb;/);
  }],
  ["Kitsu comes second, and the forest default never counts as a banner", () => {
    assert.match(thumb, /if \(kitsu && kitsu !== KITSU_DEFAULT_BANNER\) return kitsu;/);
  }],
  ["with no TMDB or Kitsu, only the title's Catbox picture is used, never the cover", () => {
    const catbox = thumb.indexOf("userTitleBackdropCandidates(mal, ani)[0]");
    assert.ok(catbox > thumb.indexOf("KITSU_DEFAULT_BANNER"), "Catbox is after Kitsu");
    assert.match(thumb, /return userTitleBackdropCandidates\(mal, ani\)\[0\] \|\| "";/);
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
