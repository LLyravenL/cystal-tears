// Checks for src/profile-stats.js. Pure data, no network.
import assert from "node:assert/strict";
import { buildProfileStats, selectProfileStatsEntries } from "../src/profile-stats.js";

const entry = (id, status, score, progress, extra = {}) => ({
  id: id * 10,
  status,
  score,
  progress,
  media: {
    id,
    title: { english: `Title ${id}`, romaji: `Romaji ${id}` },
    format: "TV",
    seasonYear: 2010,
    season: "SPRING",
    averageScore: 70,
    duration: 24,
    genres: ["Drama"],
    studios: { nodes: [{ name: "Studio A" }] },
    coverImage: { medium: `m${id}.jpg` },
    ...extra.media,
  },
  completedAt: extra.completedAt,
});

const entries = [
  entry(1, "COMPLETED", 9, 12, { completedAt: { year: 2023 }, media: { genres: ["Drama", "Action"], format: "MOVIE", duration: 100, seasonYear: 2004, season: "WINTER" } }),
  entry(2, "CURRENT", 8, 5, { media: { genres: ["Drama"], studios: { nodes: [{ name: "Studio B" }] }, seasonYear: 2019, season: "FALL" } }),
  entry(3, "PLANNING", 0, 0, { media: { genres: ["Comedy"], seasonYear: 2021 } }),
  entry(4, "DROPPED", 4, 3, { media: { genres: ["Drama"], seasonYear: 2015 } }),
  entry(5, "COMPLETED", 10, 26, { completedAt: { year: 2023 }, media: { genres: ["Action"], seasonYear: 2016 } }),
  entry(5, "COMPLETED", 10, 26), // same title listed twice: counted once
  { id: 99, status: "CURRENT", score: 7, progress: 1, media: null }, // no media: ignored
];

const s = buildProfileStats(entries);
const cases = [
  ["each title counts once and empty records are ignored", () => {
    assert.equal(s.total, 5);
    assert.equal(s.hasData, true);
  }],
  ["status counts follow the Profile page order", () => {
    assert.deepEqual(s.statuses, [
      { label: "Watching", count: 1 },
      { label: "Completed", count: 2 },
      { label: "Planning", count: 1 },
      { label: "Dropped", count: 1 },
    ]);
  }],
  ["summary uses rated titles only for scores", () => {
    assert.equal(s.summary.ratedCount, 4);
    assert.equal(s.summary.meanScore, 7.8, "rated 9, 8, 4, 10: 31/4 = 7.75, shown to one decimal");
    assert.equal(s.summary.medianScore, 8.5);
    assert.equal(s.summary.completed, 2);
    assert.equal(s.summary.completedShare, 40);
  }],
  ["a title listed twice keeps its first listing", () => {
    const dup = buildProfileStats([entry(7, "COMPLETED", 6, 1, { completedAt: { year: 2020 } }), entry(7, "PLANNING", 0, 0)]);
    assert.equal(dup.total, 1);
    assert.equal(dup.statuses[0].label, "Completed");
  }],
  ["episodes and hours come from progress times runtime", () => {
    assert.equal(s.summary.episodesWatched, 12 + 5 + 0 + 3 + 26);
    // 12*100 + 5*24 + 3*24 + 26*24 = 1200 + 120 + 72 + 624 = 2016 minutes = 34 hours
    assert.equal(s.summary.hoursWatched, 34);
  }],
  ["score histogram counts each score in its whole-number band", () => {
    assert.equal(s.histogram[3].count, 1, "4");
    assert.equal(s.histogram[7].count, 1, "8");
    assert.equal(s.histogram[8].count, 1, "9");
    assert.equal(s.histogram[9].count, 1, "10");
    assert.equal(s.histogram[0].count, 0);
  }],
  ["genres count titles and give the mean score of rated titles", () => {
    const drama = s.genres.find((g) => g.label === "Drama");
    assert.equal(drama.count, 3, "titles 1, 2 and 4 (title 5 is listed as Action)");
    assert.equal(drama.mean, 7, "rated 9, 8 and 4");
  }],
  ["studios and formats", () => {
    assert.deepEqual(s.studios[0], { label: "Studio A", count: 4 });
    assert.ok(s.formats.some((f) => f.label === "Movie" && f.count === 1));
  }],
  ["decades and seasons", () => {
    assert.deepEqual(s.decades, [{ label: "2000s", count: 1 }, { label: "2010s", count: 3 }, { label: "2020s", count: 1 }]);
    assert.equal(s.seasons.find((x) => x.label === "Spring").count, 3);
  }],
  ["watched scope uses viewing activity instead of Planning or untouched entries", () => {
    const activity = [
      entry(10, "PLANNING", 0, 12), // even inconsistent progress does not make Planning watched
      entry(11, "CURRENT", 0, 0),
      entry(12, "PAUSED", 0, 2),
      entry(13, "DROPPED", 0, 0),
      entry(14, "COMPLETED", 0, 0),
      entry(15, "REPEATING", 0, 0),
    ];
    assert.deepEqual(selectProfileStatsEntries(activity).map((e) => e.media.id), [12, 14, 15]);
    assert.equal(selectProfileStatsEntries(activity, "all").length, 6);
  }],
  ["watched scope removes Planning from genres, decades and seasons", () => {
    const watched = buildProfileStats(selectProfileStatsEntries(entries));
    assert.equal(watched.total, 4);
    assert.equal(watched.genres.some((g) => g.label === "Comedy"), false);
    assert.deepEqual(watched.decades, [{ label: "2000s", count: 1 }, { label: "2010s", count: 3 }]);
    assert.equal(watched.seasons.find((x) => x.label === "Spring").count, 2);
  }],
  ["finished per year counts completed titles with a date", () => {
    assert.deepEqual(s.finishedByYear, [{ label: "2023", count: 2 }], "titles 1 and 5");
  }],
  ["against the crowd: your score minus the AniList average, on 10 points", () => {
    // rated 9, 8, 4, 10 against an average of 7.0 each: +2, +1, -3, +3 -> mean +0.75
    assert.equal(s.crowd.compared, 4);
    assert.equal(s.crowd.meanDiff, 0.8);
    assert.equal(s.crowd.above, 3);
    assert.equal(s.crowd.below, 1);
  }],
  ["the crowd list puts the biggest gaps first", () => {
    assert.equal(s.crowd.top[0].title, "Title 5");
    assert.equal(s.crowd.top[0].score, 10);
    assert.equal(s.crowd.top[0].average, 7);
    assert.equal(s.crowd.top[0].diff, 3);
    assert.equal(s.crowd.top.length, 4);
  }],
  ["titles without an AniList average are left out of the crowd comparison", () => {
    const c = buildProfileStats([entry(8, "COMPLETED", 9, 1, { media: { averageScore: null } })]);
    assert.equal(c.crowd.compared, 0);
    assert.equal(c.crowd.meanDiff, null);
    assert.deepEqual(c.crowd.top, []);
  }],
  ["missing AniList runtimes stay unknown; MAL uses a clearly marked 24-minute estimate", () => {
    const malEntries = [
      entry(20, "COMPLETED", 8, 12, { media: { duration: null } }),
      entry(21, "CURRENT", 7, 3, { media: { duration: null } }),
    ];
    const unknown = buildProfileStats(malEntries);
    assert.equal(unknown.summary.episodesWatched, 15);
    assert.equal(unknown.summary.hoursWatched, null);
    assert.equal(unknown.summary.hoursWatchedApproximate, false);
    const estimated = buildProfileStats(malEntries, { provider: "mal" });
    assert.equal(estimated.summary.hoursWatched, 6, "15 x 24 minutes is 6 hours");
    assert.equal(estimated.summary.hoursWatchedApproximate, true);
    const partial = buildProfileStats([...malEntries, entry(22, "CURRENT", 7, 3)]);
    assert.equal(partial.summary.hoursWatched, null);
  }],
  ["statuses with no known bucket still add up to the title total", () => {
    const odd = buildProfileStats([entry(30, "CUSTOM", 8, 1), entry(31, null, 8, 1), entry(32, "CURRENT", 8, 1)]);
    assert.equal(odd.total, 3);
    assert.equal(odd.statuses.reduce((a, r) => a + r.count, 0), 3, "donut rows sum to the title total");
    assert.deepEqual(odd.statuses.at(-1), { label: "Other", count: 2 });
  }],
  ["release decades include 1950 and earlier titles", () => {
    const old = buildProfileStats([
      entry(33, "COMPLETED", 8, 1, { media: { seasonYear: 1947 } }),
      entry(34, "COMPLETED", 8, 1, { media: { seasonYear: 1950 } }),
      entry(35, "COMPLETED", 8, 1, { media: { seasonYear: 1959 } }),
    ]);
    assert.deepEqual(old.decades, [{ label: "1940s", count: 1 }, { label: "1950s", count: 2 }]);
  }],
  ["a zero-progress title without a runtime does not blank hours watched", () => {
    const mixed = buildProfileStats([
      entry(36, "PLANNING", 0, 0, { media: { duration: null } }),
      entry(37, "COMPLETED", 8, 12),
    ]);
    assert.equal(mixed.summary.hoursWatched, 5, "12 episodes at 24 minutes is 4.8 hours, shown as 5");
    assert.equal(mixed.summary.hoursWatchedApproximate, false);
  }],
  ["finished per year includes a title being rewatched", () => {
    const rew = buildProfileStats([entry(38, "REPEATING", 8, 3, { completedAt: { year: 2020 } })]);
    assert.deepEqual(rew.finishedByYear, [{ label: "2020", count: 1 }]);
  }],
  ["no entries gives empty stats without NaN", () => {
    const e = buildProfileStats([]);
    assert.equal(e.hasData, false);
    assert.equal(e.summary.meanScore, null);
    assert.equal(e.summary.completedShare, 0);
    assert.deepEqual(e.genres, []);
    assert.equal(e.crowd.meanDiff, null);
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
