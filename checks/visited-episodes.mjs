// Unit checks for locally remembered episode visits and their full-card highlight.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MAX_EPISODES,
  MAX_TITLES,
  loadVisitedEpisodes,
  markVisitedEpisode,
  visitedEpisodeList,
  visitedNumbers,
  withVisitedEpisode,
} from "../src/visited-episodes.js";

const cases = [
  ["filters invalid and duplicate stored episodes", async () => {
    const store = {
      "20": { at: 1, episodes: [1, "2", 2, 0, -3, "x", null, 3] },
      "bad": { episodes: "nope" },
    };
    assert.deepEqual(visitedEpisodeList(store, 20), [1, 2, 3]);
    assert.deepEqual([...visitedNumbers(store, 20)], [1, 2, 3]);
    assert.deepEqual(visitedEpisodeList(store, 999), []);
    assert.deepEqual(visitedEpisodeList(null, 20), []);
  }],
  ["adds one episode in visit order and ignores repeats", async () => {
    const first = withVisitedEpisode({}, 20, 3, 100);
    assert.deepEqual(visitedEpisodeList(first, 20), [3]);
    const second = withVisitedEpisode(first, 20, 1, 200);
    assert.deepEqual(visitedEpisodeList(second, 20), [3, 1]);
    assert.equal(withVisitedEpisode(second, 20, 3, 300), second);
  }],
  ["rejects invalid ids and episode numbers", async () => {
    const store = { "20": { at: 1, episodes: [1] } };
    assert.equal(withVisitedEpisode(store, 0, 2), store);
    assert.equal(withVisitedEpisode(store, "x", 2), store);
    assert.equal(withVisitedEpisode(store, 20, 0), store);
    assert.equal(withVisitedEpisode(store, 20, "nope"), store);
    assert.deepEqual([...markVisitedEpisode(0, 1)], []);
  }],
  ["caps episode history and keeps recent titles", async () => {
    const many = { "20": { at: 1, episodes: Array.from({ length: MAX_EPISODES }, (_, i) => i + 1) } };
    const capped = withVisitedEpisode(many, 20, MAX_EPISODES + 1, 500);
    const episodes = visitedEpisodeList(capped, 20);
    assert.equal(episodes.length, MAX_EPISODES);
    assert.equal(episodes[0], 2);
    assert.equal(episodes.at(-1), MAX_EPISODES + 1);

    const titles = {};
    for (let i = 1; i <= MAX_TITLES; i += 1) titles[i] = { at: i, episodes: [1] };
    const next = withVisitedEpisode(titles, 9999, 1, MAX_TITLES + 1);
    assert.equal(Object.keys(next).length, MAX_TITLES);
    assert.ok(next["9999"]);
    assert.ok(!next["1"]);
  }],
  ["persists visits through a localStorage-like browser", async () => {
    const data = new Map();
    globalThis.window = {
      localStorage: {
        getItem: (key) => data.get(key) ?? null,
        setItem: (key, value) => data.set(key, value),
      },
    };
    try {
      const result = markVisitedEpisode(20, 5);
      assert.deepEqual([...result], [5]);
      assert.deepEqual([...loadVisitedEpisodes(20)], [5]);
      markVisitedEpisode(20, 5);
      assert.deepEqual([...loadVisitedEpisodes(20)], [5]);
      data.set("ct-visited-episodes-v1", "{broken json");
      assert.deepEqual([...loadVisitedEpisodes(20)], []);
    } finally {
      delete globalThis.window;
    }
  }],
  ["WatchPage marks visited cards with a full green glass highlight and no extra marker", async () => {
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    const css = readFileSync(new URL("../src/App.css", import.meta.url), "utf8");
    assert.match(app, /import \{ loadVisitedEpisodes, markVisitedEpisode \} from "\.\/visited-episodes\.js"/);
    assert.match(app, /visitedEpisodes\.has\(number\)/);
    assert.match(app, /isVisited \? " visited" : ""/);
    assert.match(app, /data-visited=/);
    assert.doesNotMatch(app, /episode-visited-string/);
    assert.doesNotMatch(app, /visited-legend|visited-swatch|episode-legend-row|filler-badge/);
    assert.doesNotMatch(css, /visited-legend|visited-swatch|episode-legend-row|filler-badge/);
    assert.doesNotMatch(css, /episode-visited-string|\.episode-art-card\.visited::before|#a97c57|#8a6b36/);
    assert.match(css, /\.episode-panel \.episode-art-card\.visited/);
    assert.match(css, /--episode-highlight-top: rgba\(149, 219, 106, 0\.62\)/);
    assert.match(css, /--episode-highlight-bottom: rgba\(101, 197, 165, 0\.52\)/);
    assert.match(css, /--episode-highlight-glass: linear-gradient\(/);
    assert.match(css, /var\(--episode-highlight-glass\),\s*linear-gradient\(180deg, var\(--episode-highlight-top\), var\(--episode-highlight-bottom\)\)/);
    // Filler and visited remain independent classes; visited rules win when both apply.
    assert.match(app, /isFiller \? " filler" : ""/);
    assert.ok(css.indexOf("--episode-highlight-top: rgba(149, 219, 106, 0.62)") > css.indexOf("--episode-highlight-top: rgba(255, 242, 184, 0.78)"));
    assert.ok(css.indexOf(".episode-panel .episode-art-card.visited.active") > css.indexOf(".episode-panel .episode-art-card.filler.active"));
    assert.match(css, /\.episode-panel \.episode-art-card\.visited\.active/);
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
console.log(`PASS: visited episode markers (${cases.length} cases)`);
