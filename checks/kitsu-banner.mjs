import assert from "node:assert/strict";
import { extractKitsuBanner, installKitsuBanner } from "../server/kitsu-banner.mjs";
import { artProxy } from "../src/art.js";
import { ART_HOSTS } from "../server/music.mjs";
import { existsSync } from "node:fs";
import { KITSU_DEFAULT_BANNER } from "../src/kitsu-banner-default.js";

const cover = "https://media.kitsu.app/anime/cover_images/42/original.jpg?123";
const payload = {
  data: [{ attributes: { externalSite: "myanimelist/anime", externalId: "189" }, relationships: { item: { data: { type: "anime", id: "42" } } } }],
  included: [{ type: "anime", id: "42", attributes: { nsfw: false, ageRating: "PG", coverImage: { original: cover } } }],
};
assert.equal(extractKitsuBanner(payload, "myanimelist/anime", "189"), cover);
const small = "https://media.kitsu.app/anime/cover_images/42/small.jpg";
assert.equal(extractKitsuBanner({ ...payload, included: [{ ...payload.included[0], attributes: { coverImage: { original: cover, small } } }] }, "myanimelist/anime", "189"), cover, "the full original artwork is used, like Kitsu's own banners");
assert.equal(extractKitsuBanner({ ...payload, included: [{ ...payload.included[0], attributes: { coverImage: { small } } }] }, "myanimelist/anime", "189"), small, "a missing original falls back to the cropped size");
assert.equal(extractKitsuBanner({ ...payload, included: [{ ...payload.included[0], attributes: { coverImage: null } }] }, "myanimelist/anime", "189"), KITSU_DEFAULT_BANNER, "a matched anime without a Kitsu cover uses Kitsu's default");
assert(existsSync(new URL(`../public${KITSU_DEFAULT_BANNER}`, import.meta.url)), "the default banner is available locally");
assert.throws(() => extractKitsuBanner({ ...payload, included: [{ ...payload.included[0], attributes: {} }] }, "myanimelist/anime", "189"), /Incomplete/, "a malformed response is not cached as a missing banner");
assert.equal(extractKitsuBanner(payload, "myanimelist/anime", "190"), null, "never match by a similar title");
assert.equal(extractKitsuBanner({ data: [] }, "myanimelist/anime", "189"), null);
assert.equal(extractKitsuBanner({ ...payload, included: [{ ...payload.included[0], attributes: { ...payload.included[0].attributes, nsfw: true } }] }, "myanimelist/anime", "189"), null);
assert.equal(extractKitsuBanner({ ...payload, included: [{ ...payload.included[0], attributes: { ageRating: "R18", coverImage: { original: cover } } }] }, "myanimelist/anime", "189"), null);
for (const bad of ["https://example.com/anime/cover_images/42/original.jpg", "https://media.kitsu.app/anime/poster_images/42/original.jpg", "https://media.kitsu.app/anime/cover_images/43/original.jpg", "http://media.kitsu.app/anime/cover_images/42/original.jpg"]) {
  assert.equal(extractKitsuBanner({ ...payload, included: [{ ...payload.included[0], attributes: { coverImage: { original: bad } } }] }, "myanimelist/anime", "189"), null);
}
assert.equal(extractKitsuBanner({ ...payload, included: [{ ...payload.included[0], attributes: { coverImage: { original: "https://media.kitsu.io/anime/42/cover_image/abc.jpeg" } } }] }, "myanimelist/anime", "189"), "https://media.kitsu.io/anime/42/cover_image/abc.jpeg");
assert.throws(() => extractKitsuBanner({ ...payload, included: [] }, "myanimelist/anime", "189"), /Incomplete/);
assert(artProxy(cover).startsWith("/api/art?u="));
assert(ART_HOSTS.has("media.kitsu.app") && ART_HOSTS.has("media.kitsu.io"));

let handler;
const app = { get(path, route) { assert.equal(path, "/api/kitsu/banner"); handler = route; } };
const calls = [];
const memo = new Map();
let upstream = payload;
let failUpstream = false;
installKitsuBanner(app, {
  asyncRoute: fn => fn,
  cached: async (key, _ttl, load) => { if (!memo.has(key)) memo.set(key, await load()); return memo.get(key); },
  fetchImpl: async (url, options) => { calls.push({ url: new URL(url), options }); return { ok: !failUpstream, status: failUpstream ? 503 : 200, json: async () => upstream }; },
});
async function request(query) {
  const response = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  await handler({ query }, response);
  return response;
}
assert.equal((await request({ malId: "189" })).body.banner, cover);
assert.equal(calls[0].url.origin, "https://kitsu.app");
assert.equal(calls[0].url.searchParams.get("filter[externalSite]"), "myanimelist/anime");
assert.equal(calls[0].url.searchParams.get("filter[externalId]"), "189");
assert.equal(calls[0].url.searchParams.get("include"), "item");
await request({ malId: "189" });
assert.equal(calls.length, 1, "repeated lookups use the cache");
assert.equal((await request({ malId: "1/../../users" })).code, 400);
assert.equal((await request({ malId: "189", aniListId: "1" })).code, 400);
assert.equal((await request({})).code, 400);
upstream = { data: [] };
assert.equal((await request({ aniListId: "12" })).body.banner, null);
assert.equal(calls.at(-1).url.searchParams.get("filter[externalSite]"), "anilist/anime");
const beforeMissingRetry = calls.length;
assert.equal((await request({ aniListId: "12" })).body.banner, null);
assert.equal(calls.length, beforeMissingRetry + 1, "unmapped responses are retried instead of being cached");
upstream = {
  data: [{ ...payload.data[0], attributes: { externalSite: "myanimelist/anime", externalId: "201" } }],
  included: [{ ...payload.included[0], attributes: { nsfw: false, coverImage: null } }],
};
assert.equal((await request({ malId: "201" })).body.banner, KITSU_DEFAULT_BANNER, "the API returns Kitsu's default for a matched title with no cover");
upstream = { data: [] };
failUpstream = true;
await assert.rejects(() => request({ malId: "200" }), /Kitsu HTTP 503/);
failUpstream = false;
assert.equal((await request({ malId: "200" })).body.banner, null, "upstream failures are retried, not cached as missing art");
console.log("Kitsu banner: exact mappings, safe art URLs, missing/adult fallback and cache passed.");
