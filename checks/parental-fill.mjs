// Parental controls fill, not just filter: Discover asks Jikan for each allowed rating band
// and merges them, and the home page gains its own age-band shelves, so a restricted view
// stays full of suitable titles instead of thinning out.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allowedAgeBands, AGE_RATING_JIKAN } from "../src/age-rating.js";

const read = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");

const cases = [
  ["Jikan rating values line up with the ladder", () =>
    assert.deepEqual(AGE_RATING_JIKAN, { G: "g", PG: "pg", "PG-13": "pg13", R: "r17", "R+": "r" })],
  ["bands stop at the chosen maximum, lightest first", () => {
    assert.deepEqual(allowedAgeBands("G").map((b) => b.jikan), ["g"]);
    assert.deepEqual(allowedAgeBands("PG-13").map((b) => b.jikan), ["g", "pg", "pg13"]);
    assert.deepEqual(allowedAgeBands("R").map((b) => b.code), ["G", "PG", "PG-13", "R"]);
    assert.deepEqual(allowedAgeBands("R+").map((b) => b.jikan), ["g", "pg", "pg13", "r17", "r"]);
  }],
  ["no maximum (or a nonsense one) means no band fetching", () => {
    assert.deepEqual(allowedAgeBands(null), []);
    assert.deepEqual(allowedAgeBands("nonsense"), []);
  }],
  ["discover asks Jikan for each allowed rating and merges without repeats", () => {
    const api = read("discover-api.js");
    assert.match(api, /allowedAgeBands\(maxRatingCode\)/);
    assert.match(api, /append\(["']rating["'], band\.jikan\)/);
    assert.match(api, /seen\.has\(item\.idMal\)/);
  }],
  ["the catalogue builds age-band shelves through the same exclusion", () => {
    const catalogue = read("catalogue.js");
    assert.match(catalogue, /export async function fetchAgeBandShelves\(maxCode\)/);
    assert.match(catalogue, /All ages & children/);
    assert.match(catalogue, /rating=\$\{band\.jikan\}/);
  }],
  ["home fetches the band shelves and renders them ahead of the regular shelves", () => {
    const app = read("App.jsx");
    assert.match(app, /fetchAgeBandShelves\(parentalMax\)/);
    const bandAt = app.indexOf("(catalog.ageBands || [])");
    const popularAt = app.indexOf('shelf("Popular"');
    assert.ok(bandAt > 0 && popularAt > 0 && bandAt < popularAt, "age-band shelves should render before Popular");
  }],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { await fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
