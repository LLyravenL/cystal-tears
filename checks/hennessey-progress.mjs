// Hennessey progress from the embed's documented MEDIA_DATA store (origin playapi.cyou).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { playapiEpisodeProgress, progressFromMessage } from "../src/watch-progress.js";

const EMBED = "https://anime.playapi.cyou";
const frameWindow = { name: "embed" };
const frame = { contentWindow: frameWindow };
const store = {
  "154587": {
    id: 154587, type: "tv", title: "Frieren",
    progress: { watched: 300, duration: 1500 },
    last_season_watched: "1", last_episode_watched: "2",
    show_progress: {
      s1e1: { season: "1", episode: "1", progress: { watched: 1200, duration: 1500 } },
      s1e2: { season: "1", episode: "2", progress: { watched: 300, duration: 1500 } },
      s2e1: { season: "2", episode: "1", progress: { watched: 900, duration: 1500 } },
    },
  },
  "597": { id: 597, type: "movie", progress: { watched: 10, duration: 100 } },
};
const post = (data, { source = frameWindow, origin = "https://playapi.cyou" } = {}) => ({
  data: { type: "MEDIA_DATA", data: data }, source, origin,
});
const read = (event, animeId = 154587, f = frame) => playapiEpisodeProgress(event, f, animeId);

const cases = [
  ["reads every season-1 episode from the store", () => {
    assert.deepEqual(read(post(store)), { 1: 0.8, 2: 0.2 });
  }],
  ["accepts the JSON string form", () => {
    assert.deepEqual(read(post(JSON.stringify(store))), { 1: 0.8, 2: 0.2 });
  }],
  ["accepts the playapi.cyou origin without the subdomain", () => {
    assert.ok(read(post(store, { origin: "https://playapi.cyou" })));
  }],
  ["ignores another origin", () => {
    assert.equal(read(post(store, { origin: "https://evil.example" })), null);
  }],
  ["accepts the docs origin check without requiring our frame as sender", () => {
    assert.ok(read(post(store, { source: { name: "nested" } })));
  }],
  ["ignores other message types", () => {
    assert.equal(read({ origin: "https://playapi.cyou", source: frameWindow, data: { type: "PLAYER_EVENT", data: {} } }), null);
  }],
  ["a movie entry has no episodes, so no bar", () => {
    assert.equal(read(post(store), 597), null);
  }],
  ["an unknown title gives nothing", () => {
    assert.equal(read(post(store), 999), null);
  }],
  ["bad numbers never move the bar", () => {
    const bad = { "1": { type: "tv", show_progress: {
      a: { season: "1", episode: "1", progress: { watched: NaN, duration: 1500 } },
      b: { season: "1", episode: "2", progress: { watched: 5, duration: 0 } },
      c: { season: "1", episode: "x", progress: { watched: 5, duration: 100 } },
    } } };
    assert.equal(read(post(bad), 1), null);
  }],
  ["a fraction never passes 1", () => {
    const over = { "1": { type: "tv", show_progress: { a: { season: "1", episode: "1", progress: { watched: 2000, duration: 1500 } } } } };
    assert.deepEqual(read(post(over), 1), { 1: 1 });
  }],
  ["the generic reader does not handle playapi", () => {
    assert.equal(progressFromMessage(post(store), frame, EMBED, "playapi"), null);
  }],
  ["the other protocols are unchanged", () => {
    const event = { data: { type: "timeupdate", currentTime: 300, duration: 1200 }, source: frameWindow, origin: EMBED };
    assert.equal(progressFromMessage(event, frame, EMBED, "anigato"), 0.25);
  }],
  ["the Hennessey provider uses this protocol", () => {
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    assert.match(app, /hennessey: \{ label: "Hennessey".*progress: "playapi"/);
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); }
  catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
