import assert from "node:assert/strict";
import { importPublicMalWithJikan } from "../src/mal-public-import.js";

const urls = [];
const anime = (id, listStatus = "completed") => ({
  mal_id: id,
  title: `Title ${id}`,
  title_english: `English ${id}`,
  title_japanese: `Japanese ${id}`,
  images: { jpg: { large_image_url: `https://cdn.myanimelist.net/${id}.jpg` } },
  type: "TV",
  episodes: 12,
  start_date: "2024-04-03T00:00:00+00:00",
  start_season: { year: 2024, season: "spring" },
  score: 8.5,
  status: "Finished Airing",
  genres: [{ name: "Drama" }],
  studios: [{ name: "Studio" }],
  list_status: { status: listStatus, score: 9, num_episodes_watched: 12, finish_date: "2024-05-06T00:00:00+00:00" },
});

const account = await importPublicMalWithJikan("TestUser", {
  async requestJson(url) {
    urls.push(url);
    if (url.includes("/animelist?")) return {
      data: [anime(1), anime(2, "watching")],
      pagination: { has_next_page: false },
    };
    return { data: {
      images: { webp: { image_url: "https://cdn.myanimelist.net/user.jpg" } },
      statistics: { anime: { days_watched: 4.5, episodes_watched: 80, mean_score: 8.25 } },
    } };
  },
});

assert.equal(urls.length, 2);
assert(urls[0].startsWith("https://api.jikan.moe/v4/users/TestUser/animelist"), "username import uses Jikan API v4");
assert(urls[1].endsWith("/users/TestUser/full"));
assert.equal(account.user.name, "TestUser");
assert.equal(account.user.avatar.large, "https://cdn.myanimelist.net/user.jpg");
assert.equal(account.user.statistics.anime.minutesWatched, 6480);
assert.equal(account.user.statistics.anime.episodesWatched, 80);
assert.equal(account.entries.length, 2);
assert.equal(account.entries[0].media.title.english, "English 1");
assert.equal(account.entries[0].status, "COMPLETED");
assert.equal(account.entries[0].media.season, "SPRING");
assert.equal(account.entries[1].status, "CURRENT");

const pages = [];
const paged = await importPublicMalWithJikan("TestUser", {
  async requestJson(url) {
    pages.push(url);
    if (url.includes("animelist")) {
      const page = Number(new URL(url).searchParams.get("page"));
      return page === 1
        ? { data: Array.from({ length: 100 }, (_, index) => anime(index + 1)), pagination: { has_next_page: true } }
        : { data: [anime(100), anime(101)], pagination: { has_next_page: false } };
    }
    return { data: { statistics: { anime: {} } } };
  },
});
assert.equal(paged.entries.length, 101, "list pages are merged and duplicate IDs are removed");
assert.equal(pages.filter((url) => url.includes("animelist")).length, 2);

await assert.rejects(importPublicMalWithJikan("bad username", { requestJson: async () => { throw Error("must not request"); } }), /valid MyAnimeList username/);
console.log("Public MAL username import: Jikan v4 mapping, pagination, avatar and watched stats passed");
