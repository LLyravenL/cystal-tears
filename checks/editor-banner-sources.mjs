// My List banner: the forest default is never offered while Kitsu is still answering, and a
// user-chosen Catbox picture keeps its place and its patience.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { editorBannerSources } from "../src/editor-banner-sources.js";
import { KITSU_DEFAULT_BANNER } from "../src/kitsu-banner-default.js";
import { userTitleBackdropCandidates, HOURGLASS_BANNER_ORIGINAL } from "../src/title-banners.js";

const REAL = "https://media.kitsu.app/anime/cover_images/1/original.jpg";
const listEditor = readFileSync(new URL("../src/ListEditor.jsx", import.meta.url), "utf8");
const banner = readFileSync(new URL("../src/AnimeTitleBanner.jsx", import.meta.url), "utf8");

const every = (plan) => Object.values(plan).filter(Boolean);

const cases = [
  ["while Kitsu is pending, the forest default is not offered at all", () => {
    const plan = editorBannerSources({ kitsuPending: true });
    assert.deepEqual(every(plan), [], "nothing is offered until Kitsu answers");
    assert.ok(!every(plan).includes(KITSU_DEFAULT_BANNER));
  }],
  ["a real Kitsu banner is shown first, the default only behind it", () => {
    const plan = editorBannerSources({ syncBanner: REAL });
    assert.equal(plan.src, REAL);
    assert.equal(plan.fallbackSrc, KITSU_DEFAULT_BANNER);
  }],
  ["once Kitsu has answered with no art, the default is shown", () => {
    const plan = editorBannerSources({ kitsuPending: false, syncBanner: "" });
    assert.equal(plan.src, KITSU_DEFAULT_BANNER);
  }],
  ["a Catbox title keeps Catbox first while Kitsu is pending", () => {
    const custom = userTitleBackdropCandidates(622, 622)[0];
    assert.equal(custom, "/api/hourglass-banner");
    const plan = editorBannerSources({ customBanner: custom, kitsuPending: true });
    assert.equal(plan.src, custom);
    assert.equal(plan.fallbackSrc, "", "no default behind it while pending");
    assert.equal(plan.finalFallbackSrc, "");
  }],
  ["a Catbox title falls back to the real Kitsu banner, then the default", () => {
    const plan = editorBannerSources({ customBanner: "/api/hourglass-banner", syncBanner: REAL });
    assert.equal(plan.src, "/api/hourglass-banner");
    assert.equal(plan.fallbackSrc, REAL);
    assert.equal(plan.secondFallbackSrc, KITSU_DEFAULT_BANNER);
  }],
  ["the Catbox addresses themselves are unchanged", () => {
    assert.deepEqual(userTitleBackdropCandidates(622, 622), ["/api/hourglass-banner", HOURGLASS_BANNER_ORIGINAL]);
  }],
  ["the editor waits for Kitsu before offering the default", () => {
    assert.match(listEditor, /const kitsuPending = Boolean\(kitsuKey\) && !kitsuBannerUrl && !\(kitsuBanner\.key === kitsuKey && kitsuBanner\.settled\)/);
    assert.match(listEditor, /settled: true \}\)/, "a finished lookup, empty or not, is marked settled");
    assert.match(listEditor, /editorBannerSources\(\{ customBanner, syncBanner, kitsuPending \}\)/);
    assert.doesNotMatch(listEditor, /src=\{customBanner \|\| syncBanner \|\| KITSU_DEFAULT_BANNER\}/, "the old unconditional default is gone");
  }],
  ["the editor banner uses the ranked chooser with the Catbox patience window", () => {
    assert.match(banner, /chooseBackdrop\(sources, \{/);
    assert.match(banner, /PRIORITY_IMAGE_TIMEOUT_MS = 8000/);
    assert.doesNotMatch(banner, /PRIORITY_IMAGE_TIMEOUT_MS = 1800/);
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); }
  catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
