// Unit checks for server/episode-art.mjs with a mocked fetch. No network.
import assert from "node:assert/strict";
import { episodeArt } from "../server/episode-art.mjs";

const realFetch = globalThis.fetch;
const calls = [];

function reply(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    body: { cancel: async () => {} },
    json: async () => body,
  };
}

// routes: array of [matcher(url) => bool, () => response]. Unmatched URLs get 404.
function mockFetch(routes) {
  calls.length = 0;
  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    for (const [match, respond] of routes) if (match(u)) return respond();
    return reply(404, {});
  };
}

const meta = { title: "Sample Show", alt: "Sample Show Romaji", year: 2020, episodes: 3 };
const show = { id: 77, name: "Sample Show", type: "Animation", premiered: "2020-04-01", url: "https://www.tvmaze.com/shows/77/sample" };
const tvmazeSearch = (results = [{ show }]) => [(u) => u.includes("api.tvmaze.com/search/shows"), () => reply(200, results)];
const tvmazeEpisodes = (eps) => [(u) => u.includes("api.tvmaze.com/shows/77/episodes"), () => reply(200, eps)];

const cases = [
  ["uses TVMaze only, with the title sent by the page", async () => {
    mockFetch([
      tvmazeSearch(),
      tvmazeEpisodes([
        { season: 1, number: 1, name: "One", image: { original: "https://static.tvmaze.com/1.jpg" }, url: "https://www.tvmaze.com/e/1" },
        { season: 1, number: 2, name: "Two", image: { medium: "http://static.tvmaze.com/2.jpg" } },
      ]),
    ]);
    const art = await episodeArt(12345, meta);
    assert.equal(art.items.length, 2);
    assert.equal(art.items[0].thumbnail, "https://static.tvmaze.com/1.jpg");
    assert.equal(art.items[0].source, "TVmaze");
    assert.equal(art.items[1].thumbnail, "https://static.tvmaze.com/2.jpg", "http is upgraded to https");
    assert.ok(calls.some((u) => u.includes("search/shows?q=Sample%20Show")));
    assert.ok(calls.every((u) => u.includes("tvmaze")), "only TVMaze is called");
    assert.equal(art.providers.tvmaze, "ok, 2 episode(s) listed, 2 with pictures");
  }],
  ["episodes without a picture stay in the list with an empty thumbnail", async () => {
    mockFetch([
      tvmazeSearch(),
      tvmazeEpisodes([
        { season: 1, number: 1, name: "One", image: null },
        { season: 1, number: 2, name: "Two", image: { original: "https://static.tvmaze.com/2.jpg" } },
      ]),
    ]);
    const art = await episodeArt(12345, meta);
    assert.deepEqual(art.items.map((e) => [e.number, e.thumbnail]), [[1, ""], [2, "https://static.tvmaze.com/2.jpg"]]);
  }],
  ["no title sent: nothing is fetched", async () => {
    mockFetch([]);
    const art = await episodeArt(12345, {});
    assert.equal(calls.length, 0);
    assert.deepEqual(art.items, []);
    assert.equal(art.providers.tvmaze, "no title to search for");
  }],
  ["no TVMaze match: reported, not an error", async () => {
    mockFetch([tvmazeSearch([])]);
    const art = await episodeArt(12345, meta);
    assert.deepEqual(art.items, []);
    assert.equal(art.providers.tvmaze, "no TVmaze match for this title");
  }],
  ["TVMaze HTTP 500 gives a 503 that carries the provider state", async () => {
    mockFetch([[(u) => u.includes("api.tvmaze.com"), () => reply(500, {})]]);
    await assert.rejects(episodeArt(12345, meta), (e) => {
      assert.equal(e.status, 503);
      assert.match(e.providers.tvmaze, /failed: HTTP 500/);
      return true;
    });
  }],
  ["ignores non-animated shows, other names, season 2 and numbers past the episode count", async () => {
    mockFetch([
      tvmazeSearch([{ show: { ...show, type: "Scripted" } }, { show: { ...show, name: "Other Show" } }]),
    ]);
    const none = await episodeArt(12345, meta);
    assert.deepEqual(none.items, []);
    assert.ok(!calls.some((u) => u.includes("/shows/77/episodes")));

    mockFetch([
      tvmazeSearch(),
      tvmazeEpisodes([
        { season: 1, number: 1, name: "One", image: null },
        { season: 2, number: 1, name: "S2", image: null },
        { season: 1, number: 2, name: "Two", image: null },
        { season: 1, number: 9, name: "Too many", image: null },
      ]),
    ]);
    const art = await episodeArt(12345, meta);
    assert.deepEqual(art.items.map((e) => e.number), [1, 2]);
  }],
  ["the Romaji title is tried when the English one has no match", async () => {
    mockFetch([
      [(u) => u.includes("search/shows?q=Sample%20Show%20Romaji"), () => reply(200, [{ show: { ...show, name: "Sample Show Romaji" } }])],
      [(u) => u.includes("search/shows?q=Sample%20Show") && !u.includes("Romaji"), () => reply(200, [])],
      tvmazeEpisodes([{ season: 1, number: 1, name: "One", image: { original: "https://static.tvmaze.com/1.jpg" } }]),
    ]);
    const art = await episodeArt(12345, meta);
    assert.equal(art.items[0].thumbnail, "https://static.tvmaze.com/1.jpg");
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
