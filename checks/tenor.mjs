// Unit check for src/tenor.js (chat GIF search helpers).
import assert from "node:assert/strict";
import { mapTenorResults, tenorGifUrl, tenorEnabled, searchTenorGifs } from "../src/tenor.js";

const gif = "https://media.tenor.com/abc123/hello.gif";
const tiny = "https://media.tenor.com/abc123/hello-tiny.gif";
const preview = "https://media.tenor.com/abc123/hello-preview.gif";

const cases = [
  ["accepts Tenor https GIFs on every Tenor host", () => {
    assert.equal(tenorGifUrl(gif), gif);
    assert.equal(tenorGifUrl("  https://c.tenor.com/x/y.webp "), "https://c.tenor.com/x/y.webp");
    assert.equal(tenorGifUrl("https://media1.tenor.com/x.gif"), "https://media1.tenor.com/x.gif");
  }],
  ["rejects other hosts, plain http, non-images and junk", () => {
    assert.equal(tenorGifUrl("https://evil.example/gif/x.gif"), "");
    assert.equal(tenorGifUrl("http://media.tenor.com/x.gif"), "");
    assert.equal(tenorGifUrl("https://media.tenor.com/track.gif?x=1#frag"), "https://media.tenor.com/track.gif?x=1#frag");
    assert.equal(tenorGifUrl("https://media.tenor.com/script.js"), "");
    assert.equal(tenorGifUrl("javascript:alert(1)"), "");
    assert.equal(tenorGifUrl("hello there"), "");
    assert.equal(tenorGifUrl(null), "");
  }],
  ["messages longer than a chat line are never treated as GIFs", () => {
    assert.equal(tenorGifUrl(gif + "?" + "a".repeat(400)), "");
  }],
  ["maps a Tenor response, preferring the full GIF and falling back for the preview", () => {
    const out = mapTenorResults({ results: [
      { id: "1", content_description: "cat", media_formats: { gif: { url: gif }, tinygif: { url: tiny, dims: [90, 60] } } },
      { id: "2", content_description: "", media_formats: { tinygif: { url: tiny }, gifpreview: { url: preview } } },
      { id: "3", media_formats: { gif: { url: "https://evil.example/x.gif" } } },
      { id: "4", media_formats: {} },
    ] });
    assert.equal(out.length, 2);
    assert.deepEqual(out[0], { id: "1", title: "cat", gif, preview: tiny, width: 90, height: 60 });
    assert.equal(out[1].gif, tiny, "a tinygif-only result still sends a GIF");
    assert.equal(out[1].preview, tiny);
    assert.equal(out[1].title, "GIF");
  }],
  ["handles missing or malformed payloads", () => {
    assert.deepEqual(mapTenorResults(null), []);
    assert.deepEqual(mapTenorResults({}), []);
    assert.deepEqual(mapTenorResults({ results: "nope" }), []);
  }],
  ["the feature is off without a key and never requests anything", async () => {
    assert.equal(tenorEnabled(), false);
    assert.deepEqual(await searchTenorGifs("cats"), []);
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
console.log(`PASS: tenor (${cases.length} cases)`);
