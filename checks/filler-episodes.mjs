// Unit checks for MAL/Jikan filler-episode mapping and the WatchPage wiring.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MAX_PAGES,
  fetchFillerEpisodes,
  fillerNumbersFromEpisodePages,
} from "../src/filler-episodes.js";

const page = (episodes, pagination = { has_next_page: false }) => ({
  data: episodes,
  pagination,
});
const ep = (mal_id, filler = false, recap = false) => ({ mal_id, filler, recap });

const cases = [
  ["extracts unique filler numbers across pages", async () => {
    const out = fillerNumbersFromEpisodePages([
      page([ep(1, true), ep(2, false), ep(3, true), ep(3, true)]),
      page([ep(4, true), ep(5, false, true), null, { mal_id: "6", filler: true }]),
    ]);
    assert.deepEqual([...out], [1, 3, 4, 6]);
  }],
  ["ignores recaps, malformed pages and non-positive ids", async () => {
    const out = fillerNumbersFromEpisodePages([
      null,
      page([ep(1, false, true), ep(0, true), ep(-2, true), { filler: true }]),
      { data: "nope" },
    ]);
    assert.deepEqual([...out], []);
    assert.deepEqual([...fillerNumbersFromEpisodePages(undefined)], []);
  }],
  ["accepts the string form of the filler flag", async () => {
    assert.deepEqual([...fillerNumbersFromEpisodePages([page([{ mal_id: 7, filler: "true" }])])], [7]);
  }],
  ["paginates until has_next_page is false", async () => {
    const calls = [];
    const payloads = [
      page([ep(1, true)], { last_visible_page: 3, has_next_page: true }),
      page([ep(101, true)], { last_visible_page: 3, has_next_page: true }),
      page([ep(201, true)], { last_visible_page: 3, has_next_page: false }),
    ];
    const out = await fetchFillerEpisodes(9001, {
      fetchPage: async (endpoint) => {
        calls.push(endpoint);
        return payloads[calls.length - 1];
      },
    });
    assert.deepEqual([...out], [1, 101, 201]);
    assert.deepEqual(calls, [
      "anime/9001/episodes",
      "anime/9001/episodes?page=2",
      "anime/9001/episodes?page=3",
    ]);
  }],
  ["caps upstream requests at MAX_PAGES or the injected limit", async () => {
    const calls = [];
    const out = await fetchFillerEpisodes(9002, {
      maxPages: 2,
      fetchPage: async (endpoint) => {
        calls.push(endpoint);
        return page([ep(calls.length, true)], { last_visible_page: MAX_PAGES, has_next_page: true });
      },
    });
    assert.equal(calls.length, 2);
    assert.deepEqual([...out], [1, 2]);
    assert.ok(MAX_PAGES >= 2);
  }],
  ["keeps partial results when a later page fails", async () => {
    const out = await fetchFillerEpisodes(9003, {
      fetchPage: async (endpoint) => {
        if (endpoint.includes("?page=2")) throw new Error("upstream unavailable");
        return page([ep(1, true)], { last_visible_page: 3, has_next_page: true });
      },
    });
    assert.deepEqual([...out], [1]);
  }],
  ["returns plain cards when the first page or id is unusable", async () => {
    const failing = await fetchFillerEpisodes(9004, {
      fetchPage: async () => { throw new Error("upstream unavailable"); },
    });
    assert.deepEqual([...failing], []);
    assert.deepEqual([...await fetchFillerEpisodes(0)], []);
    assert.deepEqual([...await fetchFillerEpisodes("not-an-id")], []);
    const malformed = await fetchFillerEpisodes(9005, {
      fetchPage: async () => ({ data: "nope" }),
    });
    assert.deepEqual([...malformed], []);
  }],
  ["WatchPage gives fillers a full glassy yellow card without a left rail", async () => {
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    const css = readFileSync(new URL("../src/App.css", import.meta.url), "utf8");
    assert.match(app, /import \{ fetchFillerEpisodes \} from "\.\/filler-episodes\.js"/);
    assert.match(app, /fillerEpisodes\.has\(number\)/);
    assert.match(app, /isFiller \? " filler" : ""/);
    assert.doesNotMatch(app, /filler-badge|filler-legend|filler-swatch/);
    assert.doesNotMatch(css, /filler-badge|filler-legend|filler-swatch/);
    assert.match(css, /\.episode-panel \.episode-art-card\.filler/);
    assert.match(css, /--episode-highlight-top: rgba\(255, 242, 184, 0\.78\)/);
    assert.match(css, /--episode-highlight-bottom: rgba\(239, 209, 132, 0\.62\)/);
    assert.match(css, /--episode-highlight-glass: linear-gradient\(/);
    assert.match(css, /var\(--episode-highlight-glass\),\s*linear-gradient\(180deg, var\(--episode-highlight-top\), var\(--episode-highlight-bottom\)\)/);
    assert.doesNotMatch(css, /inset 3px 0 0|inset 4px 0 0|radial-gradient\(120% 160% at 0% 50%/);
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try {
    await fn();
    console.log("PASS:", name);
  } catch (e) {
    failed++;
    console.error("FAIL:", name, "\n ", e.message);
  }
}
if (failed) process.exit(1);
console.log(`PASS: filler episode mapping (${cases.length} cases)`);
