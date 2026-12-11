import assert from "node:assert/strict";
import { loadKitsuBanner, readKitsuBannerCache } from "../src/kitsu-banner-client.js";

function makeStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  return {
    getItem(key) { return data.get(key) || null; },
    setItem(key, value) { data.set(key, String(value)); },
    removeItem(key) { data.delete(key); },
    data,
  };
}

const storage = makeStorage();
let calls = 0;
let release;
const request = () => {
  calls++;
  return new Promise(resolve => { release = resolve; });
};
const key = "malId=9071";
const first = loadKitsuBanner(key, { request, storage });
const second = loadKitsuBanner(key, { request, storage });
assert.equal(calls, 1, "title page and editor share one in-flight lookup");
release({ banner: "https://media.kitsu.app/anime/cover_images/77/original.jpg" });
assert.equal(await first, "https://media.kitsu.app/anime/cover_images/77/original.jpg");
assert.equal(await second, "https://media.kitsu.app/anime/cover_images/77/original.jpg");
assert.equal(readKitsuBannerCache(key, { storage }), "https://media.kitsu.app/anime/cover_images/77/original.jpg");

const emptyKey = "malId=9072";
let emptyCalls = 0;
await loadKitsuBanner(emptyKey, { storage, request: async () => { emptyCalls++; return { banner: null }; } });
assert.equal(storage.getItem(`ct-kitsu-banner-v2:${emptyKey}`), null, "an empty lookup is not cached as a week-long result");
await loadKitsuBanner(emptyKey, { storage, request: async () => { emptyCalls++; return { banner: "https://media.kitsu.app/anime/cover_images/78/original.jpg" }; } });
assert.equal(emptyCalls, 2, "a later open can retry and receive the banner");
assert.equal(readKitsuBannerCache(emptyKey, { storage }), "https://media.kitsu.app/anime/cover_images/78/original.jpg");

storage.setItem("ct-kitsu-banner-v2:malId=9073", JSON.stringify({ url: "", savedAt: Date.now() }));
assert.equal(readKitsuBannerCache("malId=9073", { storage }), "", "legacy empty cache entries are treated as misses");
console.log("PASS: Kitsu banner cache deduplicates requests and retries empty mappings");
