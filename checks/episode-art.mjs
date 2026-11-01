// Unit checks for server/episode-art.mjs with a mocked fetch. No network.
import assert from "node:assert/strict";
import { episodeArt } from "../server/episode-art.mjs";

const realFetch = globalThis.fetch;
const calls = [];

function reply(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k) => headers[k.toLowerCase()] ?? null },
    body: { cancel: async () => {} },
    json: async () => body,
  };
}

// routes: array of [matcher(url) => bool, () => response]
function mockFetch(routes) {
  calls.length = 0;
  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    for (const [match, respond] of routes) if (match(u)) return respond();
    return reply(404, {});
  };
}

const tenrai = (anime) => [(u) => u.includes("api.tenrai.org/v1/anime/"), () => reply(200, { data: anime })];
const show = { id: 77, name: "Sample Show", type: "Animation", premiered: "2020-04-01", url: "https://www.tvmaze.com/shows/77/sample" };
const tvmazeSearch = (results = [{ show }]) => [(u) => u.includes("api.tvmaze.com/search/shows"), () => reply(200, results)];
const tvmazeEpisodes = (eps) => [(u) => u.includes("api.tvmaze.com/shows/77/episodes"), () => reply(200, eps)];
const sampleAnime = { title: "Sample Show", title_english: "Sample Show", year: 2020, episodes: 3 };

const cases = [
  ["uses Tenrai for the title, then TVMaze episode images (no AniList)", async () => {
    delete process.env.SIMKL_CLIENT_ID;
    mockFetch([
      tenrai(sampleAnime),
      tvmazeSearch(),
      tvmazeEpisodes([
        { season: 1, number: 1, name: "One", image: { original: "http://static.tvmaze.com/1.jpg" }, url: "http://www.tvmaze.com/e/1" },
        { season: 1, number: 2, name: "Two", image: null },
      ]),
    ]);
    const art = await episodeArt(12345);
    assert.equal(art.items.length, 2);
    assert.equal(art.items[0].thumbnail, "https://static.tvmaze.com/1.jpg");
    assert.equal(art.items[0].source, "TVmaze");
    assert.equal(art.items[1].thumbnail, "");
    assert.ok(calls.every((u) => !u.includes("anilist")), "AniList must not be called");
    assert.ok(calls[0].includes("/v1/anime/12345"), "lookup uses the MAL id");
  }],
  ["Simkl images come first when configured, TVMaze only fills gaps", async () => {
    process.env.SIMKL_CLIENT_ID = "test-client";
    mockFetch([
      tenrai(sampleAnime),
      [(u) => u.includes("api.simkl.com/redirect"), () => reply(301, null, { location: "https://simkl.com/anime/38636/sample-show" })],
      [(u) => u.includes("api.simkl.com/anime/episodes/38636"), () => reply(200, [
        { type: "episode", episode: 1, title: "S1", img: "83/aaa" },
        { type: "special", episode: 2, title: "Special", img: "83/bbb" },
        { type: "episode", episode: 2, title: "S2", img: "83/ccc" },
      ])],
      tvmazeSearch(),
      tvmazeEpisodes([
        { season: 1, number: 1, name: "One", image: { original: "https://static.tvmaze.com/1.jpg" }, url: "https://www.tvmaze.com/e/1" },
        { season: 1, number: 3, name: "Three", image: { original: "https://static.tvmaze.com/3.jpg" }, url: "https://www.tvmaze.com/e/3" },
      ]),
    ]);
    const art = await episodeArt(12345);
    const byNumber = Object.fromEntries(art.items.map((e) => [e.number, e]));
    assert.equal(byNumber[1].thumbnail, "https://simkl.in/episodes/83/aaa_w.webp");
    assert.equal(byNumber[1].source, "Simkl");
    assert.equal(byNumber[2].thumbnail, "https://simkl.in/episodes/83/ccc_w.webp", "specials are skipped");
    assert.equal(byNumber[3].source, "TVmaze");
    assert.ok(art.sources.some((s) => s.name === "Simkl" && s.url === "https://simkl.com/anime/38636/sample-show"));
    assert.ok(calls.some((u) => u.includes("api.simkl.com/redirect") && u.includes("mal=12345")));
    delete process.env.SIMKL_CLIENT_ID;
  }],
  ["no Tenrai anime gives an empty answer, not an error", async () => {
    mockFetch([tenrai(null)]);
    const art = await episodeArt(999);
    assert.deepEqual(art.items, []);
    assert.ok(art.notice);
  }],
  ["TVMaze down and nothing else gives a 503 that is not cached", async () => {
    mockFetch([
      tenrai(sampleAnime),
      [(u) => u.includes("api.tvmaze.com"), () => reply(500, {})],
    ]);
    await assert.rejects(episodeArt(12345), (e) => e.status === 503 && /temporarily unavailable/.test(e.publicMessage));
  }],
  ["TVMaze down but Simkl has images returns them without an error", async () => {
    process.env.SIMKL_CLIENT_ID = "test-client";
    mockFetch([
      tenrai(sampleAnime),
      [(u) => u.includes("api.simkl.com/redirect"), () => reply(301, null, { location: "https://simkl.com/anime/1/x" })],
      [(u) => u.includes("api.simkl.com/anime/episodes/1"), () => reply(200, [{ type: "episode", episode: 1, title: "A", img: "1/a" }])],
      [(u) => u.includes("api.tvmaze.com"), () => reply(500, {})],
    ]);
    const art = await episodeArt(12345);
    assert.equal(art.items.length, 1);
    assert.equal(art.items[0].source, "Simkl");
    delete process.env.SIMKL_CLIENT_ID;
  }],
  ["TVMaze ignores non-animated and differently named shows", async () => {
    mockFetch([
      tenrai(sampleAnime),
      tvmazeSearch([{ show: { ...show, type: "Scripted" } }, { show: { ...show, name: "Other Show" } }]),
    ]);
    const art = await episodeArt(12345);
    assert.deepEqual(art.items, []);
    assert.ok(!calls.some((u) => u.includes("/shows/77/episodes")));
  }],
  ["reports each source state; Simkl off when the variable is unset", async () => {
    delete process.env.SIMKL_CLIENT_ID;
    mockFetch([tenrai(sampleAnime), tvmazeSearch([]) ]);
    const art = await episodeArt(12345);
    assert.match(art.providers.simkl, /^off/);
    assert.equal(art.providers.tvmaze, "no TVmaze match for this title");
  }],
  ["Simkl HTTP 412 is reported, and a 503 response carries the states", async () => {
    process.env.SIMKL_CLIENT_ID = "bad-client";
    mockFetch([
      tenrai(sampleAnime),
      [(u) => u.includes("api.simkl.com/redirect"), () => reply(412, {})],
      [(u) => u.includes("api.tvmaze.com"), () => reply(200, [])],
    ]);
    await assert.rejects(episodeArt(12345), (e) => {
      assert.equal(e.status, 503);
      assert.match(e.providers.simkl, /failed: redirect HTTP 412/);
      assert.equal(e.providers.tvmaze, "no TVmaze match for this title");
      return true;
    });
    delete process.env.SIMKL_CLIENT_ID;
  }],
  ["Simkl Location without a trailing slash is still parsed", async () => {
    process.env.SIMKL_CLIENT_ID = "test-client";
    mockFetch([
      tenrai(sampleAnime),
      [(u) => u.includes("api.simkl.com/redirect"), () => reply(301, null, { location: "https://simkl.com/anime/38636" })],
      [(u) => u.includes("api.simkl.com/anime/episodes/38636"), () => reply(200, [{ type: "episode", episode: 1, title: "A", img: "1/a" }])],
    ]);
    const art = await episodeArt(12345);
    assert.equal(art.providers.simkl, "ok, 1 episode(s) with images");
    assert.equal(art.items[0].thumbnail, "https://simkl.in/episodes/1/a_w.webp");
    delete process.env.SIMKL_CLIENT_ID;
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try {
    await fn();
    console.log("ok   -", name);
  } catch (e) {
    failed++;
    console.log("FAIL -", name, "\n     ", e.message);
  }
}
globalThis.fetch = realFetch;
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
