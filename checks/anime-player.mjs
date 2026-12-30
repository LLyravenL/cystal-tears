// Unit checks for the Ferrari server URL, episode mapping, and the player poster matchers.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ferrariEmbedUrl, bugattiEmbedUrl, tmdbEpisodePosition, FERRARI_COLOR } from "../src/ferrari-url.js";
import { pickTmdbMatch } from "../src/tmdb-match.js";
import { pickTvmazeShow, tvmazePoster } from "../server/tvmaze-poster.mjs";

const cases = [
  ["Removed servers are absent from solo/room options and backend validation", () => {
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    const server = readFileSync(new URL("../server/index.mjs", import.meta.url), "utf8");
    const catalogue = readFileSync(new URL("../src/catalogue.js", import.meta.url), "utf8");
    const community = readFileSync(new URL("../src/Community.jsx", import.meta.url), "utf8");
    const manifest = readFileSync(new URL("../package.json", import.meta.url), "utf8");
    const integration = readFileSync(new URL("../PLAYER-INTEGRATION.md", import.meta.url), "utf8");
    for (const source of [community, manifest, integration]) {
      assert.doesNotMatch(source, /corvette|whoapi|artplayer|hls\.js/i);
    }
    assert.ok(server.includes('room.selection?.type !== "youtube"'), 'remote playback commands remain restricted to YouTube');
    for (const source of [app, server, catalogue]) {
      assert.doesNotMatch(source, /corvette|gotaku|maserati|vidnest\.fun|animepahe\//i);
    }
    assert.ok(app.includes('ferrari: { label: "Ferrari"'));
    assert.ok(app.includes('bugatti: { label: "Bugatti", bugatti: true'));
    assert.ok(catalogue.includes('return ferrariEmbedUrl(show.id, position.season, position.episode, { title, logo })'));
    assert.ok(catalogue.includes('return bugattiEmbedUrl(show.id, position.season, position.episode, startAt)'));
  }],
  ["Ferrari and Bugatti URLs use the TMDB TV id, season, episode and configured params", () => {
    assert.equal(FERRARI_COLOR, "00a8ce");
    assert.equal(ferrariEmbedUrl(1429, 1, 5), "https://embed.vidrift.net/embed/tv/1429/1/5?brand=CrystalTears&brandColor=00a8ce");
    assert.equal(
      ferrariEmbedUrl(1429, 1, 1, { title: "Attack on Titan", logo: "https://crystal.example/icons/icon-192.png" }),
      "https://embed.vidrift.net/embed/tv/1429/1/1?title=Attack%20on%20Titan&brand=CrystalTears&brandColor=00a8ce&brandLogo=https%3A%2F%2Fcrystal.example%2Ficons%2Ficon-192.png&watermark=1",
    );
    assert.equal(
      bugattiEmbedUrl(42671, 1, 1),
      "https://vidstuck.cc/embed/tv/42671/1/1?branding=CrystalTears&loading=2&back=true",
    );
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
  ["Bugatti mounts sandboxed under a probe; Ferrari keeps its static sandbox", () => {
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    assert.ok(app.includes('const BUGATTI_SANDBOX = "allow-scripts allow-same-origin allow-presentation allow-fullscreen"'), "bugatti probe tokens match Ferrari's");
    assert.ok(app.includes("allowEncryptedMedia sandboxProbe"), "BugattiFrame opts into the probe");
    assert.ok(app.includes('localStorage.getItem("ct-bugatti-sandbox")'), "bugatti verdict persisted separately");
    assert.ok(app.includes('progressDetailFromMessage(event, frame, "", "vidstuck")'), "progress beat is the sandbox proof");
    assert.ok(app.includes('sandbox="allow-scripts allow-same-origin allow-presentation allow-fullscreen"'), "Ferrari sandbox unchanged");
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
