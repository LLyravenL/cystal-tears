// Unit check for src/forYou.js (home "For You" seeds and ranking).
import assert from "node:assert/strict";
import { forYouSeeds, rankForYou } from "../src/forYou.js";

const rec = (idMal, extra = {}) => ({
  mediaRecommendation: {
    id: idMal + 1000,
    idMal,
    title: { english: `Anime ${idMal}`, romaji: `Anime ${idMal}`, native: null },
    coverImage: { large: `https://cdn/${idMal}.jpg` },
    averageScore: 70,
    isAdult: false,
    ...extra,
  },
});
const payload = (...nodes) => ({ data: { Media: { recommendations: { nodes } } } });

const cases = [
  ["seeds: hearted titles first, then imported by score, capped", () => {
    const list = {
      101: { title: "Hearted A" },
      102: { title: "Hearted B", isImported: false },
      201: { isImported: true, importedScore: 7 },
      202: { isImported: true, importedScore: 10 },
      203: { isImported: true, importedScore: 9 },
      204: { isImported: true, importedScore: 8 },
      205: { isImported: true, importedScore: 9.5 },
    };
    assert.deepEqual(forYouSeeds(list), [101, 102, 202, 205, 203, 204]);
    assert.deepEqual(forYouSeeds(list, 2), [101, 102]);
  }],
  ["seeds ignore invalid keys and empty lists", () => {
    assert.deepEqual(forYouSeeds({}), []);
    assert.deepEqual(forYouSeeds(null), []);
    assert.deepEqual(forYouSeeds({ abc: { title: "x" }, 0: {}, "-4": {} }), []);
  }],
  ["ranks titles recommended by more seeds first", () => {
    const out = rankForYou(
      [payload(rec(1), rec(2)), payload(rec(2), rec(3)), payload(rec(2))],
      new Set(),
    );
    assert.deepEqual(out.map((a) => a.id), [2, 1, 3]);
  }],
  ["ties use AniList average score", () => {
    const out = rankForYou(
      [payload(rec(5, { averageScore: 60 }), rec(6, { averageScore: 90 }))],
      new Set(),
    );
    assert.deepEqual(out.map((a) => a.id), [6, 5]);
  }],
  ["excludes titles already on the list (keys as strings or as an object)", () => {
    const p = [payload(rec(1), rec(2), rec(3))];
    assert.deepEqual(rankForYou(p, new Set(["2"])).map((a) => a.id), [1, 3]);
    assert.deepEqual(rankForYou(p, { 1: {}, 3: {} }).map((a) => a.id), [2]);
  }],
  ["skips adult-rated entries and entries without a MAL id", () => {
    const out = rankForYou(
      [payload(rec(1, { isAdult: true }), rec(2, { idMal: null }), rec(3))],
      new Set(),
    );
    assert.deepEqual(out.map((a) => a.id), [3]);
  }],
  ["handles empty, null and malformed responses", () => {
    assert.deepEqual(rankForYou([], new Set()), []);
    assert.deepEqual(rankForYou([{ data: { Media: null } }, null, {}], new Set()), []);
  }],
  ["respects the limit", () => {
    const nodes = Array.from({ length: 30 }, (_, i) => rec(i + 1));
    assert.equal(rankForYou([payload(...nodes)], new Set(), 24).length, 24);
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try {
    fn();
    console.log("PASS:", name);
  } catch (e) {
    failed++;
    console.error("FAIL:", name, "\n ", e.message);
  }
}
if (failed) process.exit(1);
console.log(`PASS: for you ranking (${cases.length} cases)`);
