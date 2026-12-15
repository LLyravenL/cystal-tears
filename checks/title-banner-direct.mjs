// The TMDB backdrop is fetched from TMDB's CDN first, with this site's cached copy behind it, instead
// of every visit going through this server's uncached /tmdb-img route.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { artPicture } from "../src/art.js";
import { preferredTitleBackdrop } from "../src/title-banners.js";

const catalogue = readFileSync(new URL("../src/catalogue.js", import.meta.url), "utf8");
const banners = readFileSync(new URL("../src/title-banners.js", import.meta.url), "utf8");

const cases = [
  ["a curated TMDB backdrop is the CDN address, not the proxy", () => {
    const url = preferredTitleBackdrop(437);
    assert.match(url, /^https:\/\/image\.tmdb\.org\/t\/p\/w1280\//);
    assert.ok(!url.includes("/tmdb-img"), "no server hop in front of the CDN");
  }],
  ["the CDN address comes first, this site's cached copy second", () => {
    const list = artPicture(preferredTitleBackdrop(437));
    assert.match(list[0], /^https:\/\/image\.tmdb\.org\//, "the browser asks the CDN first");
    const copy = list.findIndex((url) => url.startsWith("/api/art?u="));
    assert.ok(copy > 0, "the cached copy is there behind it");
    assert.ok(!list.some((url) => url.includes("/tmdb-img")), "nothing goes through the uncached route");
  }],
  ["the title search returns the CDN address too", () => {
    const body = catalogue.slice(catalogue.indexOf("export async function fetchTMDbTitleBanner"));
    assert.match(body.slice(0, 900), /https:\/\/image\.tmdb\.org\/t\/p\/w1280/);
  }],
  ["the curated helper no longer builds a proxy address", () => {
    assert.ok(!/`\/tmdb-img\/t\/p\/w1280/.test(banners), "no /tmdb-img path left in the curated helper");
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); }
  catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
