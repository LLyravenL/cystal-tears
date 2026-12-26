// Parental controls: a maximum MAL rating hides anything above it (browse surfaces whose
// titles carry a rating, plus a blocked notice on the title page itself). No rating known
// means shown — MAL's coverage makes that rare, and blank shelves are worse than a miss.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AGE_RATING_LEVELS, ageRatingLevel, exceedsAgeRating } from "../src/age-rating.js";
import { filterExcludedTitles } from "../src/excluded-titles.js";

const beyond = (max) => (item) => exceedsAgeRating(item?.rating, max);

const cases = [
  ["levels run G, PG, PG-13, R, R+", () =>
    assert.deepEqual(AGE_RATING_LEVELS, ["G", "PG", "PG-13", "R", "R+"])],
  ["levels read from full MAL strings and bare codes alike", () => {
    assert.equal(ageRatingLevel("G - All Ages"), 0);
    assert.equal(ageRatingLevel("PG-13 - Teens 13 or older"), 2);
    assert.equal(ageRatingLevel("R+ - Mild Nudity"), 4);
    assert.equal(ageRatingLevel("Rx - Hentai"), 5);
    assert.equal(ageRatingLevel(null), -1);
    assert.equal(ageRatingLevel(""), -1);
  }],
  ["above the maximum is hidden, at or below is shown", () => {
    assert.equal(exceedsAgeRating("R - 17+ (violence & profanity)", "PG-13"), true);
    assert.equal(exceedsAgeRating("R+ - Mild Nudity", "R"), true);
    assert.equal(exceedsAgeRating("PG-13 - Teens 13 or older", "PG-13"), false);
    assert.equal(exceedsAgeRating("PG - Children", "PG-13"), false);
    assert.equal(exceedsAgeRating("Rx - Hentai", "R+"), true);
  }],
  ["unknown ratings and no-limit settings never hide", () => {
    assert.equal(exceedsAgeRating(null, "G"), false);
    assert.equal(exceedsAgeRating("G - All Ages", null), false);
    assert.equal(exceedsAgeRating("G - All Ages", "nonsense"), false);
  }],
  ["the batch filter drops over-rating titles locally", async () => {
    const items = [
      { idMal: 1, rating: "R - 17+ (violence & profanity)" },
      { idMal: 2, rating: "PG - Children" },
      { idMal: 3 },
      { idMal: 4, rating: "G - All Ages" },
    ];
    const kept = await filterExcludedTitles(items, null, undefined, beyond("PG-13"));
    assert.deepEqual(kept.map((item) => item.idMal), [2, 3, 4]);
  }],
  ["the preference defaults off, PG-13 when on", () => {
    const prefs = readFileSync(new URL("../src/site-preferences.js", import.meta.url), "utf8");
    assert.match(prefs, /parentalEnabled: false/);
    assert.match(prefs, /parentalMax: "PG-13"/);
  }],
  ["settings gains a Parental controls panel in the Watching group", () => {
    const page = readFileSync(new URL("../src/SettingsPage.jsx", import.meta.url), "utf8");
    assert.match(page, /id: "parental", label: "Parental controls"/);
    assert.match(page, /case "parental":/);
    assert.match(page, /label="Maximum rating"/);
  }],
  ["every browse surface receives the limit from App", () => {
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    const passed = app.split("parentalMax={watchPreferences.parentalEnabled ? watchPreferences.parentalMax : null}").length - 1;
    assert.ok(passed >= 4, `expected at least 4 pass-throughs, found ${passed}`);
    assert.match(app, /if \(PROVIDERS\[nextProvider\]\) setWatchPreferences/);
  }],
  ["the catalogue exclusion threads the limit, and title pages block directly", () => {
    const catalogue = readFileSync(new URL("../src/catalogue.js", import.meta.url), "utf8");
    assert.match(catalogue, /exceedsAgeRating\(item\?\.rating, maxRatingCode\)/);
    const title = readFileSync(new URL("../src/TitlePage.jsx", import.meta.url), "utf8");
    assert.match(title, /if \(parentalBlocked\)/);
    assert.match(title, /This title is blocked/);
  }],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { await fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
