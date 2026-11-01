// Checks for server/catalogue-stats.mjs. Pure data, no network.
import assert from "node:assert/strict";
import { buildCatalogueStats } from "../server/catalogue-stats.mjs";

const media = [
  { id: 1, format: "TV", status: "FINISHED", season: "SPRING", seasonYear: 2004, episodes: 26, averageScore: 85, genres: ["Drama", "Fantasy"], studios: { nodes: [{ name: "Madhouse" }] } },
  { id: 2, format: "MOVIE", status: "FINISHED", season: "WINTER", seasonYear: 2001, episodes: 1, averageScore: 72, genres: ["Thriller"], studios: { nodes: [{ name: "Madhouse" }] } },
  { id: 3, format: "TV", status: "RELEASING", season: null, seasonYear: 2024, episodes: null, averageScore: null, genres: ["Drama"], studios: { nodes: [] } },
  { id: 4, format: "TV", status: "FINISHED", season: "FALL", seasonYear: 2016, episodes: 12, averageScore: 92, genres: ["Drama", "Action"], studios: { nodes: [{ name: "MAPPA" }] } },
  { id: 4, format: "TV", status: "FINISHED", season: "FALL", seasonYear: 2016, episodes: 12, averageScore: 92, genres: ["Drama", "Action"], studios: { nodes: [{ name: "MAPPA" }] } },
  null,
];

const s = buildCatalogueStats(media, { generatedAt: "2026-11-01T00:00:00.000Z" });
const cases = [
  ["duplicates and empty records are dropped", () => {
    assert.equal(s.sample, 4);
    assert.equal(s.summary.titles, 4);
  }],
  ["summary uses only real scores and episode counts", () => {
    assert.equal(s.summary.medianScore, 85, "median of 72, 85, 92 is 85");
    assert.equal(s.summary.meanScore, 83);
    assert.equal(s.summary.medianEpisodes, 12, "median of 1, 12, 26 is 12");
    assert.equal(s.summary.finishedShare, 75);
    assert.equal(s.summary.airingShare, 25);
  }],
  ["genres count each title once and are sorted by count", () => {
    assert.deepEqual(s.genres[0], { label: "Drama", count: 3 });
    assert.ok(s.genres.some((g) => g.label === "Thriller" && g.count === 1));
  }],
  ["studios list top names", () => {
    assert.deepEqual(s.studios[0], { label: "Madhouse", count: 2 });
  }],
  ["decades are grouped and ordered", () => {
    assert.deepEqual(s.decades, [
      { label: "2000s", count: 2 },
      { label: "2010s", count: 1 },
      { label: "2020s", count: 1 },
    ]);
  }],
  ["format and status labels are readable", () => {
    assert.ok(s.formats.some((f) => f.label === "TV" && f.count === 3));
    assert.ok(s.statuses.some((x) => x.label === "Airing" && x.count === 1));
  }],
  ["score and episode bands", () => {
    assert.deepEqual(s.scoreBands.map((b) => b.count), [0, 0, 1, 1, 1]);
    assert.deepEqual(s.episodeBands.map((b) => b.count), [2, 1, 0, 0], "1 and 12 in 1–12, 26 in 13–26");
  }],
  ["empty input gives empty stats without NaN", () => {
    const e = buildCatalogueStats([]);
    assert.equal(e.summary.medianScore, null);
    assert.equal(e.summary.finishedShare, 0);
    assert.deepEqual(e.genres, []);
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try {
    fn();
    console.log("ok   -", name);
  } catch (e) {
    failed++;
    console.log("FAIL -", name, "\n     ", e.message);
  }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
