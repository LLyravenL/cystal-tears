// Unit check for src/gifs.js (KLIPY GIF search for the chat).
import assert from "node:assert/strict";
import {
  gifCustomerId, gifEnabled, gifKey, gifNeedsKey, gifSearchUrl, gifUrl, GIF_PROVIDER,
  mapGifResults, searchGifs, setGifKey,
} from "../src/gifs.js";

const klipyGif = "https://static.klipy.com/ii/abc/14/af/um0L4dFH.gif";
const klipySmall = "https://static.klipy.com/ii/abc/14/af/small.gif";

// A throwaway localStorage for the whole file.
const store = new Map();
const workingStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
globalThis.localStorage = workingStorage;

const cases = [
  ["KLIPY is the one provider", () => {
    assert.equal(GIF_PROVIDER.label, "KLIPY");
    assert.equal(GIF_PROVIDER.credit, "GIFs by KLIPY");
    assert.equal(GIF_PROVIDER.proxied, "/klipy-api");
    assert.match(GIF_PROVIDER.keyPage, /^https:\/\/partner\.klipy\.com\//);
  }],
  ["accepts KLIPY GIFs, plus the old Tenor links", () => {
    assert.equal(gifUrl(klipyGif), klipyGif);
    assert.equal(gifUrl("  https://static1.klipy.com/a/b.webp "), "https://static1.klipy.com/a/b.webp");
    assert.equal(gifUrl("https://static2.klipy.com/a/b.gif"), "https://static2.klipy.com/a/b.gif");
    // Messages sent before the Tenor shutdown keep rendering as pictures.
    assert.equal(gifUrl("https://media.tenor.com/abc/hello.gif"), "https://media.tenor.com/abc/hello.gif");
  }],
  ["rejects other hosts, plain http, non-images and long messages", () => {
    assert.equal(gifUrl("https://evil.example/gif/x.gif"), "");
    assert.equal(gifUrl("https://media.giphy.com/media/x/giphy.gif"), "", "GIPHY is no longer offered");
    assert.equal(gifUrl("http://static.klipy.com/a.gif"), "");
    assert.equal(gifUrl("https://static.klipy.com/script.js"), "");
    assert.equal(gifUrl("javascript:alert(1)"), "");
    assert.equal(gifUrl("just talking"), "");
    assert.equal(gifUrl(null), "");
    assert.equal(gifUrl(klipyGif + "?" + "a".repeat(400)), "");
  }],
  ["maps a KLIPY response, preferring hd and falling back down the sizes", () => {
    const out = mapGifResults({
      result: true,
      data: {
        data: [
          { id: 1, slug: "hello-hi-662", title: "Hello", file: { hd: { gif: { url: klipyGif, width: 498, height: 498 } }, sm: { gif: { url: klipySmall } } } },
          { id: 2, title: "", file: { xs: { gif: { url: klipySmall } } } },
          { id: 3, file: { hd: { gif: { url: "https://evil.example/x.gif" } } } },
          { id: 4, file: {} },
        ],
      },
    });
    assert.equal(out.length, 2);
    assert.deepEqual(out[0], { id: "hello-hi-662", title: "Hello", gif: klipyGif, preview: klipySmall, width: 498, height: 498 });
    assert.equal(out[1].gif, klipySmall, "an xs-only result still sends a GIF");
    assert.equal(out[1].title, "GIF");
  }],
  ["handles missing or malformed payloads", () => {
    assert.deepEqual(mapGifResults(null), []);
    assert.deepEqual(mapGifResults({}), []);
    assert.deepEqual(mapGifResults({ data: { data: null } }), []);
    assert.deepEqual(mapGifResults({ data: "nope" }), []);
  }],
  ["builds a same-origin KLIPY request", () => {
    const search = gifSearchUrl("cats & dogs", "KEY123", { limit: 12 });
    assert.ok(search.startsWith("/klipy-api/api/v1/KEY123/gifs/search?"), search);
    assert.ok(search.includes("q=cats+%26+dogs"));
    assert.ok(search.includes("per_page=12"));
    assert.ok(search.includes("page=1"));
    assert.ok(search.includes("content_filter=high"));
    assert.ok(search.includes("customer_id="));

    const trending = gifSearchUrl("   ", "KEY123", { limit: 18 });
    assert.ok(trending.includes("/gifs/trending?"), trending);
    assert.equal(trending.includes("q="), false);
  }],
  ["the customer id is stable per browser", () => {
    const first = gifCustomerId();
    assert.equal(gifCustomerId(), first);
    assert.match(first, /^ct-/);
  }],
  ["without a key the panel asks for one and never requests anything", async () => {
    assert.equal(gifKey(), "");
    assert.equal(gifEnabled(), false);
    assert.equal(gifNeedsKey(), true);
    assert.deepEqual(await searchGifs("cats"), []);
  }],
  ["a pasted key is remembered, trimmed, and can be cleared", async () => {
    assert.equal(setGifKey("  klipy-key  "), true);
    assert.equal(gifKey(), "klipy-key");
    assert.equal(gifNeedsKey(), false);
    assert.equal(gifEnabled(), true);
    assert.equal(setGifKey(""), true);
    assert.equal(gifKey(), "");
    assert.equal(gifNeedsKey(), true);
  }],
  ["a browser with storage blocked must not throw", () => {
    globalThis.localStorage = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
      removeItem: () => { throw new Error("blocked"); },
    };
    assert.equal(gifKey(), "");
    assert.equal(setGifKey("abc"), false);
    assert.match(gifCustomerId(), /^ct-/);
    globalThis.localStorage = workingStorage;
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
console.log(`PASS: gifs (${cases.length} cases)`);
