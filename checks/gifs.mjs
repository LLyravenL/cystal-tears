// Unit check for src/gifs.js (chat GIF search across KLIPY and GIPHY).
import assert from "node:assert/strict";
import {
  gifCustomerId, gifEnabled, gifKey, gifNeedsKey, gifProvider, gifProviderInfo, gifSearchUrl,
  gifUrl, mapGifResults, searchGifs, setGifKey, setGifProvider, GIF_PROVIDERS,
} from "../src/gifs.js";

const klipyGif = "https://static.klipy.com/ii/abc/14/af/um0L4dFH.gif";
const klipySmall = "https://static.klipy.com/ii/abc/14/af/small.gif";
const giphyGif = "https://media.giphy.com/media/abc123/giphy.gif";

// A throwaway localStorage for the whole file.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const cases = [
  ["Tenor is gone, so KLIPY is the default provider", () => {
    assert.equal(gifProvider(), "klipy");
    assert.equal(gifProviderInfo().label, "KLIPY");
    assert.match(GIF_PROVIDERS.klipy.keyPage, /^https:\/\/partner\.klipy\.com\//);
    assert.match(GIF_PROVIDERS.giphy.keyPage, /^https:\/\/developers\.giphy\.com\//);
  }],
  ["accepts GIFs from KLIPY and GIPHY, plus the old Tenor links", () => {
    assert.equal(gifUrl(klipyGif), klipyGif);
    assert.equal(gifUrl("  https://static1.klipy.com/a/b.webp "), "https://static1.klipy.com/a/b.webp");
    assert.equal(gifUrl(giphyGif), giphyGif);
    assert.equal(gifUrl("https://media3.giphy.com/media/x/giphy.gif"), "https://media3.giphy.com/media/x/giphy.gif");
    // Messages sent before the Tenor shutdown keep rendering as pictures.
    assert.equal(gifUrl("https://media.tenor.com/abc/hello.gif"), "https://media.tenor.com/abc/hello.gif");
  }],
  ["rejects other hosts, plain http, non-images and long messages", () => {
    assert.equal(gifUrl("https://evil.example/gif/x.gif"), "");
    assert.equal(gifUrl("http://static.klipy.com/a.gif"), "");
    assert.equal(gifUrl("https://static.klipy.com/script.js"), "");
    assert.equal(gifUrl("https://media.giphy.com/media/x/giphy.mp4"), "");
    assert.equal(gifUrl("javascript:alert(1)"), "");
    assert.equal(gifUrl("just talking"), "");
    assert.equal(gifUrl(null), "");
    assert.equal(gifUrl(klipyGif + "?" + "a".repeat(400)), "");
  }],
  ["maps a KLIPY response, preferring hd and falling back down the sizes", () => {
    const out = mapGifResults("klipy", {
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
  ["maps a GIPHY response", () => {
    const out = mapGifResults("giphy", {
      data: [
        { id: "abc123", title: "Cat", images: { original: { url: giphyGif, width: 480, height: 270 }, fixed_width_small: { url: "https://media.giphy.com/media/abc123/100w.gif" } } },
        { id: "no-image" },
        { id: "bad", images: { original: { url: "https://evil.example/x.gif" } } },
      ],
    });
    assert.equal(out.length, 1);
    assert.deepEqual(out[0], {
      id: "abc123",
      title: "Cat",
      gif: giphyGif,
      preview: "https://media.giphy.com/media/abc123/100w.gif",
      width: 480,
      height: 270,
    });
  }],
  ["handles missing or malformed payloads", () => {
    assert.deepEqual(mapGifResults("klipy", null), []);
    assert.deepEqual(mapGifResults("klipy", {}), []);
    assert.deepEqual(mapGifResults("giphy", { data: "nope" }), []);
    assert.deepEqual(mapGifResults("klipy", { data: { data: null } }), []);
  }],
  ["builds a same-origin request for each provider", () => {
    const klipy = gifSearchUrl("klipy", "cats & dogs", "KEY123", { limit: 12 });
    assert.ok(klipy.startsWith("/klipy-api/api/v1/KEY123/gifs/search?"));
    assert.ok(klipy.includes("q=cats+%26+dogs"));
    assert.ok(klipy.includes("per_page=12"));
    assert.ok(klipy.includes("content_filter=high"));
    assert.ok(klipy.includes("customer_id="));

    const trending = gifSearchUrl("klipy", "   ", "KEY123", { limit: 18 });
    assert.ok(trending.includes("/gifs/trending?"));
    assert.equal(trending.includes("q="), false);

    const giphy = gifSearchUrl("giphy", "cats", "GK", { limit: 9 });
    assert.ok(giphy.startsWith("/giphy-api/v1/gifs/search?"));
    assert.ok(giphy.includes("api_key=GK"));
    assert.ok(giphy.includes("limit=9"));
    assert.ok(giphy.includes("rating=pg-13"));
    assert.ok(gifSearchUrl("giphy", "", "GK").includes("/gifs/trending?"));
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
  ["a key is remembered per provider and can be cleared", async () => {
    assert.equal(setGifKey("  klipy-key  "), true);
    assert.equal(gifKey(), "klipy-key", "the saved key is trimmed and used");
    assert.equal(gifNeedsKey(), false);
    assert.equal(gifEnabled(), true);

    // Switching to GIPHY does not inherit the KLIPY key.
    assert.equal(setGifProvider("giphy"), true);
    assert.equal(gifProvider(), "giphy");
    assert.equal(gifKey(), "");
    assert.equal(gifNeedsKey(), true);

    assert.equal(setGifKey("giphy-key"), true);
    assert.equal(gifKey(), "giphy-key");
    assert.equal(gifKey("klipy"), "klipy-key", "each provider keeps its own key");

    assert.equal(setGifKey(""), true);
    assert.equal(gifKey(), "");

    // Back to KLIPY: its key survived.
    assert.equal(setGifProvider("klipy"), true);
    assert.equal(gifKey(), "klipy-key");
    assert.equal(setGifProvider("nope"), false);
    assert.equal(gifProvider(), "klipy");
  }],
  ["a browser with storage blocked must not throw", () => {
    const blocked = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
      removeItem: () => { throw new Error("blocked"); },
    };
    globalThis.localStorage = blocked;
    assert.equal(gifKey(), "");
    assert.equal(setGifKey("abc"), false);
    assert.equal(setGifProvider("giphy"), false);
    assert.match(gifCustomerId(), /^ct-/);
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    };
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
