// No donghua (AniList countryOfOrigin CN), no hentai/adult titles on the browse surfaces —
// ecchi fine. Catalogue rows are settled by their own facts; MAL-sourced lists (which carry
// no country) are cross-checked against AniList by MAL id, fail-open if AniList is down.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  isExcludedAnime, isExcludedNewsArticle, malIdOf, excludedMalIdSet, filterExcludedTitles,
} from "../src/excluded-titles.js";
import { mapJikanAnime, mapAniListAnime } from "../src/catalogue.js";

const cases = [
  ["a donghua (countryOfOrigin CN) is excluded", () =>
    assert.equal(isExcludedAnime({ countryOfOrigin: "CN", isAdult: false }), true)],
  ["an adult-flagged title is excluded", () =>
    assert.equal(isExcludedAnime({ countryOfOrigin: "JP", isAdult: true }), true)],
  ["ecchi stays: not adult-flagged, Japanese, Ecchi genre", () =>
    assert.equal(isExcludedAnime({ countryOfOrigin: "JP", isAdult: false, genres: ["Ecchi"] }), false)],
  ["an ordinary Japanese title stays", () =>
    assert.equal(isExcludedAnime({ countryOfOrigin: "JP", isAdult: false, genres: ["Action"] }), false)],
  ["Hentai and Erotica genres are excluded even without flags", () => {
    assert.equal(isExcludedAnime({ genres: ["Hentai"] }), true);
    assert.equal(isExcludedAnime({ genres: [{ name: "Erotica" }] }), true);
  }],
  ["an Rx rating is excluded", () =>
    assert.equal(isExcludedAnime({ rating: "Rx - Hentai" }), true)],
  ["missing facts and non-titles are never excluded", () => {
    assert.equal(isExcludedAnime({}), false);
    assert.equal(isExcludedAnime(null), false);
    assert.equal(isExcludedAnime({ idMal: 5 }), false);
  }],
  ["malIdOf reads only a real MAL id", () => {
    assert.equal(malIdOf({ idMal: 21 }), 21);
    assert.equal(malIdOf({ id: 21 }), null);
    assert.equal(malIdOf({ idMal: "x" }), null);
  }],
  ["excludedMalIdSet keeps only CN and adult rows", () =>
    assert.deepEqual(
      [...excludedMalIdSet([
        { idMal: 1, countryOfOrigin: "CN" },
        { idMal: 2, countryOfOrigin: "JP", isAdult: true },
        { idMal: 3, countryOfOrigin: "JP", genres: ["Ecchi"] },
      ])].sort(),
      [1, 2])],
  ["the batch filter settles known rows locally and looks up the rest", async () => {
    const seen = [];
    const items = [
      { idMal: 1, countryOfOrigin: "JP" },
      { idMal: 2, countryOfOrigin: "CN" },
      { idMal: 3 },
      { idMal: 4 },
      { title: "no MAL id" },
    ];
    const fetchBatch = async (ids) => {
      seen.push(ids);
      return [
        { idMal: 3, countryOfOrigin: "CN" },
        { idMal: 4, countryOfOrigin: "JP" },
      ];
    };
    const kept = await filterExcludedTitles(items, fetchBatch);
    assert.deepEqual(seen, [[1, 3, 4]]);
    assert.deepEqual(kept.map((item) => item.idMal || item.title), [1, 4, "no MAL id"]);
  }],
  ["when the lookup fails the locally clean list survives", async () => {
    const items = [{ idMal: 1, countryOfOrigin: "JP" }, { idMal: 3 }];
    const kept = await filterExcludedTitles(items, async () => { throw new Error("AniList is down"); });
    assert.deepEqual(kept.map((item) => item.idMal), [1, 3]);
  }],
  ["Jikan hentai maps to nothing; ecchi maps through untouched", () => {
    const hentai = { mal_id: 900, title: "X", rating: "Rx - Hentai", genres: [{ name: "Hentai" }] };
    assert.equal(mapJikanAnime(hentai), null);
    const rxOnly = { mal_id: 901, title: "Y", rating: "Rx - Hentai", genres: [{ name: "Avant Garde" }] };
    assert.equal(mapJikanAnime(rxOnly), null);
    const ecchi = { mal_id: 902, title: "Z", rating: "R - 17+ (violence & profanity)", genres: [{ name: "Ecchi" }] };
    const mapped = mapJikanAnime(ecchi);
    assert.ok(mapped);
    assert.equal(isExcludedAnime(mapped), false);
  }],
  ["AniList mapping carries country and adult facts for the filter", () => {
    const donghua = mapAniListAnime({ id: 7, idMal: 71, countryOfOrigin: "CN", isAdult: false, title: { english: "D" } });
    assert.equal(donghua.countryOfOrigin, "CN");
    assert.equal(isExcludedAnime(donghua), true);
    const ecchi = mapAniListAnime({ id: 8, idMal: 81, countryOfOrigin: "JP", isAdult: false, genres: ["Ecchi"], title: { english: "E" } });
    assert.equal(isExcludedAnime(ecchi), false);
  }],
  ["news about donghua and adult titles is excluded; ecchi news stays", () => {
    assert.equal(isExcludedNewsArticle({ title: "Link Click sesong 2 announced", summary: "" }), true);
    assert.equal(isExcludedNewsArticle({ title: "New donghua film revealed", summary: "" }), true);
    assert.equal(isExcludedNewsArticle({ title: "Heaven Official’s Blessing returns", summary: "" }), true);
    assert.equal(isExcludedNewsArticle({ title: "Some hentai release", summary: "" }), true);
    assert.equal(isExcludedNewsArticle({ title: "Ecchi comedy animelicence announced", summary: "" }), false);
    assert.equal(isExcludedNewsArticle({ title: "Frieren gets a second season", summary: "Studio news" }), false);
  }],
  ["every browse surface applies the exclusion", () => {
    const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
    const app = read("../src/App.jsx");
    assert.match(app, /excludeDonghuaAndHentai\(\[\.\.\.shelfItems\.flat\(\), \.\.\.featured\]\)/, "home shelves");
    assert.match(app, /const items = await excludeDonghuaAndHentai\(d\.data\.map\(mapJikanAnime\)/, "search results");
    assert.match(read("../src/discover-api.js"), /await excludeDonghuaAndHentai\(/, "discover");
    assert.match(read("../src/Community.jsx"), /await excludeDonghuaAndHentai\(mapped\.map/, "schedule and news airing");
    assert.match(read("../src/TitlePage.jsx"), /await excludeDonghuaAndHentai\(mapTenraiRecommendations/, "title recommendations");
    assert.match(read("../src/TitlePage.jsx"), /await excludeDonghuaAndHentai\(raw, \(item\) => item\?\.node\?\.id\)/, "title relations");
    assert.match(read("../src/forYou.js"), /isExcludedAnime\(item\)/, "for you cards");
    assert.match(read("../server/index.mjs"), /!isExcludedNewsArticle\(x\)/, "news articles");
  }],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { await fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
