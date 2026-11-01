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

const tenrai = (anime) => [(u) => u.includes("api.tenrai.org/v1/anime/"), () => reply(200, { data: anime })];
const sampleAnime = { title: "Sample Show", title_english: "Sample Show", year: 2020, episodes: 3 };
const show = { id: 77, name: "Sample Show", type: "Animation", premiered: "2020-04-01", url: "https://www.tvmaze.com/shows/77/sample" };
const tvmazeSearch = (results = [{ show }]) => [(u) => u.includes("api.tvmaze.com/search/shows"), () => reply(200, results)];
const tvmazeEpisodes = (eps) => [(u) => u.includes("api.tvmaze.com/shows/77/episodes"), () => reply(200, eps)];
const kitsuMapping = (kitsuId = "4321") => [
  (u) => u.includes("kitsu.io/api/edge/mappings"),
  () => reply(200, { data: [{ type: "mappings", attributes: { externalSite: "myanimelist/anime" }, relationships: { item: { data: { type: "anime", id: kitsuId } } } }] }),
];
const kitsuEpisodeRows = (rows) => [
  (u) => u.includes("kitsu.io/api/edge/episodes"),
  () => reply(200, {
    data: rows.map((n) => ({
      type: "episodes",
      id: String(n),
      attributes: { number: n, canonicalTitle: `Ep ${n}`, thumbnail: { original: `https://media.kitsu.io/episodes/${n}.jpg` } },
    })),
  }),
];
const kitsuEpisodeRowsNoImage = (rows) => [
  (u) => u.includes("kitsu.io/api/edge/episodes"),
  () => reply(200, { data: rows.map((n) => ({ type: "episodes", id: String(n), attributes: { number: n, canonicalTitle: `Ep ${n}`, thumbnail: null } })) }),
];

const cases = [
  ["uses Kitsu episode thumbnails and skips TVMaze when every episode has one", async () => {
    mockFetch([tenrai(sampleAnime), kitsuMapping(), kitsuEpisodeRows([1, 2, 3])]);
    const art = await episodeArt(12345);
    assert.equal(art.items.length, 3);
    assert.equal(art.items[0].thumbnail, "https://media.kitsu.io/episodes/1.jpg");
    assert.equal(art.items[0].source, "Kitsu");
    assert.equal(art.providers.kitsu, "ok, 3 episode(s), 3 with images");
    assert.equal(art.providers.tvmaze, "not needed, every episode already has an image");
    assert.ok(calls.some((u) => u.includes("filter[externalSite]=myanimelist/anime") && u.includes("filter[externalId]=12345")));
    assert.ok(calls.every((u) => !u.includes("anilist")), "AniList must not be called");
  }],
  ["TVMaze fills the episodes Kitsu has no picture for", async () => {
    mockFetch([
      tenrai(sampleAnime),
      kitsuMapping(),
      [(u) => u.includes("kitsu.io/api/edge/episodes"), () => reply(200, { data: [
        { type: "episodes", id: "1", attributes: { number: 1, canonicalTitle: "A", thumbnail: { original: "https://media.kitsu.io/1.jpg" } } },
        { type: "episodes", id: "2", attributes: { number: 2, canonicalTitle: "B", thumbnail: null } },
      ] })],
      tvmazeSearch(),
      tvmazeEpisodes([
        { season: 1, number: 1, name: "One", image: { original: "https://static.tvmaze.com/1.jpg" }, url: "https://www.tvmaze.com/e/1" },
        { season: 1, number: 2, name: "Two", image: { original: "https://static.tvmaze.com/2.jpg" }, url: "https://www.tvmaze.com/e/2" },
        { season: 1, number: 3, name: "Three", image: { original: "https://static.tvmaze.com/3.jpg" }, url: "https://www.tvmaze.com/e/3" },
      ]),
    ]);
    const art = await episodeArt(12345);
    const byNumber = Object.fromEntries(art.items.map((e) => [e.number, e]));
    assert.equal(byNumber[1].source, "Kitsu");
    assert.equal(byNumber[2].source, "TVmaze");
    assert.equal(byNumber[2].thumbnail, "https://static.tvmaze.com/2.jpg");
    assert.equal(byNumber[2].title, "B", "Kitsu title is kept");
    assert.equal(byNumber[3].source, "TVmaze");
    assert.ok(art.sources.some((s) => s.name === "Kitsu") && art.sources.some((s) => s.name.startsWith("TVmaze")));
  }],
  ["no Kitsu mapping: reported, and TVMaze is used", async () => {
    mockFetch([
      tenrai(sampleAnime),
      [(u) => u.includes("kitsu.io/api/edge/mappings"), () => reply(200, { data: [] })],
      tvmazeSearch(),
      tvmazeEpisodes([{ season: 1, number: 1, name: "One", image: { original: "https://static.tvmaze.com/1.jpg" } }]),
    ]);
    const art = await episodeArt(12345);
    assert.equal(art.providers.kitsu, "no Kitsu match for this MAL id");
    assert.equal(art.items[0].source, "TVmaze");
  }],
  ["pages through Kitsu episodes for long series", async () => {
    const page1 = Array.from({ length: 20 }, (_, i) => i + 1);
    const page2 = [21, 22, 23];
    const rowsFor = (nums) => nums.map((n) => ({ type: "episodes", id: String(n), attributes: { number: n, thumbnail: { original: `https://media.kitsu.io/${n}.jpg` } } }));
    mockFetch([
      tenrai({ ...sampleAnime, episodes: 23 }),
      kitsuMapping(),
      [(u) => u.includes("page[offset]=0"), () => reply(200, { data: rowsFor(page1) })],
      [(u) => u.includes("page[offset]=20"), () => reply(200, { data: rowsFor(page2) })],
    ]);
    const art = await episodeArt(12345);
    assert.equal(art.items.length, 23);
    assert.equal(calls.filter((u) => u.includes("kitsu.io/api/edge/episodes")).length, 2);
    assert.match(calls.find((u) => u.includes("episodes")), /filter\[anime_id\]=4321/);
  }],
  ["Kitsu HTTP 500 is reported; a 503 is returned when nothing else has images", async () => {
    mockFetch([
      tenrai(sampleAnime),
      [(u) => u.includes("kitsu.io"), () => reply(500, {})],
      [(u) => u.includes("api.tvmaze.com"), () => reply(200, [])],
    ]);
    await assert.rejects(episodeArt(12345), (e) => {
      assert.equal(e.status, 503);
      assert.match(e.providers.kitsu, /failed: HTTP 500/);
      assert.equal(e.providers.tvmaze, "no TVmaze match for this title");
      return true;
    });
  }],
  ["Kitsu down but TVMaze has images: returned without an error", async () => {
    mockFetch([
      tenrai(sampleAnime),
      [(u) => u.includes("kitsu.io"), () => reply(503, {})],
      tvmazeSearch(),
      tvmazeEpisodes([{ season: 1, number: 1, name: "One", image: { original: "https://static.tvmaze.com/1.jpg" } }]),
    ]);
    const art = await episodeArt(12345);
    assert.equal(art.items.length, 1);
    assert.equal(art.items[0].source, "TVmaze");
    assert.match(art.providers.kitsu, /^failed/);
  }],
  ["no Tenrai anime gives an empty answer, not an error", async () => {
    mockFetch([tenrai(null)]);
    const art = await episodeArt(999);
    assert.deepEqual(art.items, []);
    assert.ok(art.notice);
  }],
  ["TVMaze ignores non-animated and differently named shows", async () => {
    mockFetch([
      tenrai(sampleAnime),
      [(u) => u.includes("kitsu.io/api/edge/mappings"), () => reply(200, { data: [] })],
      tvmazeSearch([{ show: { ...show, type: "Scripted" } }, { show: { ...show, name: "Other Show" } }]),
    ]);
    const art = await episodeArt(12345);
    assert.deepEqual(art.items, []);
    assert.ok(!calls.some((u) => u.includes("/shows/77/episodes")));
  }],
  ["Kitsu episodes without images still list the numbers", async () => {
    mockFetch([
      tenrai({ ...sampleAnime, episodes: 2 }),
      kitsuMapping(),
      kitsuEpisodeRowsNoImage([1, 2]),
      [(u) => u.includes("api.tvmaze.com"), () => reply(200, [])],
    ]);
    const art = await episodeArt(12345);
    assert.deepEqual(art.items.map((e) => e.number), [1, 2]);
    assert.equal(art.notice, "No episode pictures were found for this anime.");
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
