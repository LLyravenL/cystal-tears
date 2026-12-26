// Title-page age rating: MAL's six rating strings parse into display facts, the Jikan
// mapper keeps the rating, and the card stays landscape-only (portrait/mobile unchanged).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ageRatingFromMal } from "../src/age-rating.js";
import { mapJikanAnime } from "../src/catalogue.js";

const cases = [
  ["G - All Ages", () => assert.deepEqual(ageRatingFromMal("G - All Ages"), { code: "G", badge: "G", label: "All Ages", text: "Suitable for all ages.", tone: "g" })],
  ["PG - Children", () => assert.deepEqual(ageRatingFromMal("PG - Children"), { code: "PG", badge: "PG", label: "Children", text: "Parental guidance is suggested for younger children.", tone: "pg" })],
  ["PG-13 parses as one code, not PG", () => assert.deepEqual(ageRatingFromMal("PG-13 - Teens 13 or older"), { code: "PG-13", badge: "PG-13", label: "Teens 13 or older", text: "May not be suitable for children under 13.", tone: "pg13" })],
  ["R keeps its violence and profanity label", () => assert.deepEqual(ageRatingFromMal("R - 17+ (violence & profanity)"), { code: "R", badge: "R", label: "17+ (violence & profanity)", text: "For viewers aged 17 and older.", tone: "r" })],
  ["R+ is its own code", () => assert.deepEqual(ageRatingFromMal("R+ - Mild Nudity"), { code: "R+", badge: "R+", label: "Mild Nudity", text: "Contains mild nudity — recommended for viewers 17 and older.", tone: "rplus" })],
  ["Rx parses safely (unreachable on listed titles)", () => assert.equal(ageRatingFromMal("Rx - Hentai").tone, "rx")],
  ["a bare code without its label still badges", () => assert.deepEqual(ageRatingFromMal("PG-13"), { code: "PG-13", badge: "PG-13", label: "PG-13", text: "May not be suitable for children under 13.", tone: "pg13" })],
  ["no rating, empty and garbage have no card", () => {
    assert.equal(ageRatingFromMal(null), null);
    assert.equal(ageRatingFromMal(undefined), null);
    assert.equal(ageRatingFromMal(""), null);
    assert.equal(ageRatingFromMal("   "), null);
    assert.equal(ageRatingFromMal(13), null);
    assert.equal(ageRatingFromMal("???"), null);
  }],
  ["an unknown code badges plainly instead of guessing", () =>
    assert.deepEqual(ageRatingFromMal("18+ - Adults"), { code: "18+", badge: "18+", label: "Adults", text: "", tone: "other" })],
  ["the Jikan mapper keeps the rating for the card", () => {
    const mapped = mapJikanAnime({ mal_id: 902, title: "Z", rating: "R - 17+ (violence & profanity)", genres: [{ name: "Action" }] });
    assert.equal(mapped.rating, "R - 17+ (violence & profanity)");
    assert.equal(ageRatingFromMal(mapped.rating).tone, "r");
    assert.equal(mapJikanAnime({ mal_id: 903, title: "W", genres: [] }).rating, null);
  }],
  ["the card renders from the detail rating: compact chip plus landscape card", () => {
    const page = readFileSync(new URL("../src/TitlePage.jsx", import.meta.url), "utf8");
    assert.match(page, /ageRatingFromMal\(d\.rating\)/);
    assert.match(page, /title-age-rating--\$\{ageRating\.tone\}/);
    const css = readFileSync(new URL("../src/title-age-rating.css", import.meta.url), "utf8");
    assert.match(css, /\.title-age-rating \{\s*\n\s*display: flex;/, "compact chip is the default (portrait and phones)");
    assert.match(css, /@media \(orientation: landscape\) and \(min-width: 761px\) and \(min-height: 500px\)/, "the tall card needs a tall landscape screen; short landscape phones keep the chip");
    assert.match(css, /linear-gradient\(165deg/, "tinted glass like the facts card, not plain white");
    assert.match(page, /<ShieldCheck size=\{13\}/, "heading carries the shield icon");
  }],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
