// Unit checks for the Ferrari server URL, episode mapping, and the player poster matchers.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { corvetteEmbedUrl } from "../src/corvette-url.js";
import { ferrariEmbedUrl, tmdbEpisodePosition, FERRARI_COLOR } from "../src/ferrari-url.js";
import { pickTmdbMatch } from "../src/tmdb-match.js";
import { pickTvmazeShow, tvmazePoster } from "../server/tvmaze-poster.mjs";

const cases = [
  ["Corvette uses TMDB season numbering and preserves the requested options", () => {
    assert.equal(corvetteEmbedUrl(100988, 1, 1), "https://ishowstream.cc/embed/tv/100988/1/1?branding=CrystalTears&loading=2&back=true&subtitle=English");
    const position = tmdbEpisodePosition([{season_number:1,episode_count:12},{season_number:2,episode_count:12}], 15);
    assert.ok(corvetteEmbedUrl(100988, position.season, position.episode).includes("/100988/2/3?"));
    const catalogue = readFileSync(new URL("../src/catalogue.js", import.meta.url), "utf8");
    assert.ok(catalogue.includes("return fetchTmdbPlayerUrl(title, number, corvetteEmbedUrl)"));
    assert.ok(catalogue.includes("return embedUrl(show.id, position.season, position.episode)"));
  }],
  ["Maserati uses dynamic anime IDs, episode numbers and audio variant", () => {
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    const line = app.split("\n").find(line => line.trim().startsWith("maserati:"));
    const provider = Function("return (" + line.trim().replace(/^maserati: /, "").replace(/,$/, "") + ")")();
    assert.equal(provider.url(16498,1,"sub"), "https://vidnest.fun/animepahe/16498/1/sub");
    assert.equal(provider.url(20,7,"dub"), "https://vidnest.fun/animepahe/20/7/dub");
    assert.ok(app.includes('<FerrariFrame provider={provider} title={selection.title'));
    assert.ok(app.includes('<FerrariFrame provider={provider} key={`${provider}-${anime.id}`}'));
    const server = readFileSync(new URL("../server/index.mjs", import.meta.url), "utf8");
    assert.match(server, /const allowedProviders = new Set\(\[[\s\S]*?"maserati", "corvette"/);
  }],
  ["Ferrari URL uses the TMDB TV id, season, episode and the site accent colour", () => {
    assert.equal(FERRARI_COLOR, "00a8ce");
    assert.equal(ferrariEmbedUrl(1429, 1, 5), "https://viduki.net/1/tv/1429/1/5?color=00a8ce");
  }],
  ["maps absolute episode numbers onto TMDB seasons", () => {
    const seasons = [
      { season_number: 0, episode_count: 3 },
      { season_number: 1, episode_count: 12 },
      { season_number: 2, episode_count: 12 },
    ];
    assert.deepEqual(tmdbEpisodePosition(seasons, 1), { season: 1, episode: 1 });
    assert.deepEqual(tmdbEpisodePosition(seasons, 12), { season: 1, episode: 12 });
    assert.deepEqual(tmdbEpisodePosition(seasons, 13), { season: 2, episode: 1 });
    assert.deepEqual(tmdbEpisodePosition(seasons, 24), { season: 2, episode: 12 });
  }],
  ["skips empty seasons and falls back to season 1 past the last season", () => {
    const seasons = [{ season_number: 1, episode_count: 0 }, { season_number: 2, episode_count: 10 }];
    assert.deepEqual(tmdbEpisodePosition(seasons, 3), { season: 2, episode: 3 });
    assert.deepEqual(tmdbEpisodePosition(seasons, 40), { season: 1, episode: 40 });
    assert.deepEqual(tmdbEpisodePosition([], 4), { season: 1, episode: 4 });
    assert.deepEqual(tmdbEpisodePosition(null, 4), { season: 1, episode: 4 });
  }],
  ["TMDB match prefers Japanese animation and ignores results without a backdrop", () => {
    const results = [
      { name: "Show", original_language: "ja", genre_ids: [16], backdrop_path: null },
      { name: "Show", original_language: "ja", genre_ids: [16], backdrop_path: "/a.jpg", id: 7 },
    ];
    assert.equal(pickTmdbMatch(results, "Show").id, 7);
    assert.equal(pickTmdbMatch([], "Show"), null);
  }],
  ["TVMaze picks only animated shows whose name matches", () => {
    const results = [
      { show: { name: "Other", type: "Animation", premiered: "2010-01-01" } },
      { show: { name: "Sample Show", type: "Scripted", premiered: "2010-01-01" } },
      { show: { name: "Sample Show!", type: "Animation", premiered: "2011-01-01", id: 5 } },
    ];
    assert.equal(pickTvmazeShow(results, ["Sample Show"], 2011).id, 5);
    assert.equal(pickTvmazeShow(results, ["Sample Show"], 2020).id, 5);
    assert.equal(pickTvmazeShow(results, ["Missing"], 2011), null);
  }],
  ["TVMaze prefers the show with the same premiere year", () => {
    const results = [
      { show: { name: "Dup", type: "Animation", premiered: "2001-01-01", id: 1 } },
      { show: { name: "Dup", type: "Animation", premiered: "2005-01-01", id: 2 } },
    ];
    assert.equal(pickTvmazeShow(results, ["Dup"], 2005).id, 2);
  }],
  ["tvmazePoster returns the vertical image over https, or null when nothing matches", async () => {
    const fakeFetch = async (url) => ({
      ok: true,
      json: async () => [{ show: { name: "Sample", type: "Animation", url: "http://www.tvmaze.com/shows/9/x", image: { original: "http://static.tvmaze.com/p.jpg", medium: "http://static.tvmaze.com/m.jpg" } } }],
    });
    const found = await tvmazePoster(["Sample"], 0, fakeFetch);
    assert.equal(found.url, "https://static.tvmaze.com/p.jpg");
    assert.equal(found.page, "https://www.tvmaze.com/shows/9/x");
    const none = await tvmazePoster(["Sample"], 0, async () => ({ ok: true, json: async () => [] }));
    assert.equal(none, null);
    const failing = await tvmazePoster(["Sample"], 0, async () => { throw new Error("down"); });
    assert.equal(failing, null);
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
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
