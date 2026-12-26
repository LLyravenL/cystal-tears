// Parental shelves fill respectively: each existing home shelf (Popular, Upcoming,
// This Season) is fetched per allowed rating band and merged in the shelf's own order,
// so a restricted home page stays full of titles at or below the chosen rating.
// Discover fills the same way. With no maximum, everything is the plain single fetch.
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
  ["shelves fill through one catalogue helper, band by band", () => {
    const catalogue = read("catalogue.js");
    assert.match(catalogue, /export async function fetchRatedShelf\(buildEndpoint, maxCode/);
    assert.match(catalogue, /allowedAgeBands\(maxCode\)/);
    assert.ok(!catalogue.includes("fetchAgeBandShelves"), "the separate age-band shelves are gone");
  }],
  ["home fills Popular, Upcoming and This Season respectively by rating", () => {
    const app = read("App.jsx");
    assert.match(app, /fetchRatedShelf\(\(rating\) => rating \? `top\/anime\?rating=\$\{rating\}&limit=18`/);
    assert.match(app, /status=upcoming&order_by=members&sort=desc&rating=\$\{rating\}/);
    assert.match(app, /status=airing&order_by=members&sort=desc&rating=\$\{rating\}/);
    assert.ok(!app.includes("ageBands"), "no separate age-band sections on the home page");
    assert.ok(!app.includes("fetchAgeBandShelves"));
  }],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { await fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
