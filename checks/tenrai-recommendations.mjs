// Unit check for src/recommendations.js (Tenrai/Jikan-v4 recommendation mapping).
import assert from "node:assert/strict";
import { mapTenraiRecommendations } from "../src/recommendations.js";

const entry = (mal_id, extra = {}) => ({
  entry: {
    mal_id,
    url: `https://myanimelist.net/anime/${mal_id}`,
    title: `Title ${mal_id}`,
    images: { jpg: { image_url: `https://cdn/${mal_id}.jpg`, large_image_url: `https://cdn/${mal_id}-l.jpg` } },
  },
  votes: 10 + mal_id,
  ...extra,
});

const cases = [
  ["maps a Jikan-shaped payload to title-page cards", () => {
    const [a] = mapTenraiRecommendations({ data: [entry(5680)] });
    assert.equal(a.id, 5680);
    assert.equal(a.idMal, 5680);
    assert.equal(a.title.english, "Title 5680");
    assert.equal(a.coverImage.large, "https://cdn/5680-l.jpg");
    assert.equal(a.coverImage.medium, "https://cdn/5680.jpg");
    assert.equal(a.votes, 5690);
  }],
  ["drops duplicates and entries without an id", () => {
    const out = mapTenraiRecommendations({ data: [entry(1), entry(1), { entry: {} }, null, entry(2)] });
    assert.deepEqual(out.map((x) => x.id), [1, 2]);
  }],
  ["limits the list to 12 by default", () => {
    const data = Array.from({ length: 30 }, (_, i) => entry(i + 1));
    assert.equal(mapTenraiRecommendations({ data }).length, 12);
    assert.equal(mapTenraiRecommendations({ data }, 3).length, 3);
  }],
  ["empty or malformed payloads give an empty list", () => {
    assert.deepEqual(mapTenraiRecommendations({ data: [] }), []);
    assert.deepEqual(mapTenraiRecommendations(null), []);
    assert.deepEqual(mapTenraiRecommendations({ data: "nope" }), []);
  }],
  ["falls back to a local image when none is supplied", () => {
    const [a] = mapTenraiRecommendations({ data: [{ entry: { mal_id: 9, title: "X", images: {} } }] });
    assert.equal(a.coverImage.large, "/aero-world.jpg");
    assert.equal(a.title.romaji, "X");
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
console.log(`PASS: tenrai recommendation mapping (${cases.length} cases)`);
