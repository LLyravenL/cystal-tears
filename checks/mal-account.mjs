// MyAnimeList public-account mapping/resolver checks. All upstream responses are fixtures.
import assert from "node:assert/strict";
import {
  createMalAccountResolver,
  mapMalAccountEntry,
  mapJikanListEntry,
  parseJikanUserProfile,
  parseMalAppInfo,
  parseMalAppInfoEntries,
  parseMalDate,
  parseMalListPage,
  parseMalProfile,
  sharpMalImage,
  validMalUsername,
} from "../server/mal-account.mjs";

const row = (id, extra = {}) => ({
  anime_id: id,
  anime_title: `Title ${id}`,
  anime_title_eng: `English ${id}`,
  anime_image_path: `https://cdn.myanimelist.net/images/anime/${id}.jpg`,
  anime_media_type_string: "TV",
  anime_num_episodes: 12,
  anime_start_date_string: "04-03-98",
  anime_season: { year: 1998, season: "spring" },
  anime_score_val: 8.25,
  anime_airing_status: 2,
  status: 2,
  score: 8,
  num_watched_episodes: 12,
  finish_date_string: "11-28-98",
  genres: [{ name: "Action" }, { name: "Drama" }],
  anime_studios: [{ name: "Studio A" }],
  ...extra,
});

const profileHtml = `
  <html><head><title>Profile</title></head><body>
  <img src="https://cdn.myanimelist.net/s/common/userimages/123.jpg?x=1&amp;y=2">
  <section><h2>Anime Stats</h2><span>Days: 12.5</span><span>Mean Score: 7.75</span>
  <span>Total Entries: 301</span><span>Episodes: 4,321</span></section>
  </body></html>`;

function fixtureCache(listPages, profile = profileHtml) {
  const calls = [];
  const requests = [];
  return {
    calls,
    requests,
    async get({ url, headers }) {
      calls.push(url);
      requests.push({ url, headers });
      if (url.includes("/animelist/")) {
        const offset = Number(new URL(url).searchParams.get("offset"));
        const value = typeof listPages === "function" ? listPages(offset) : listPages[offset] || [];
        if (value instanceof Error) throw value;
        return { status: 200, body: Buffer.from(typeof value === "string" ? value : JSON.stringify(value)) };
      }
      if (profile instanceof Error) throw profile;
      const value = typeof profile === "function" ? profile(url) : profile;
      if (value instanceof Error) throw value;
      return { status: 200, body: Buffer.from(value) };
    },
  };
}

const cases = [
  ["usernames are constrained before they reach an upstream URL", () => {
    assert.equal(validMalUsername("Valid_User-123"), true);
    assert.equal(validMalUsername("has spaces"), false);
    assert.equal(validMalUsername("../other"), false);
    assert.equal(validMalUsername("x".repeat(65)), false);
  }],
  ["MAL two-digit dates are parsed and impossible dates are rejected", () => {
    assert.deepEqual(parseMalDate("04-03-98"), { year: 1998, month: 4, day: 3 });
    assert.deepEqual(parseMalDate("01-02-24"), { year: 2024, month: 1, day: 2 });
    assert.equal(parseMalDate("02-30-24"), null);
    assert.equal(parseMalDate("00-00-00"), null);
  }],
  ["the MAL browser list page exposes JSON rows in escaped data-items attributes", () => {
    const html = `<table><tr data-items="{&quot;anime_id&quot;:42,&quot;anime_title&quot;:&quot;A &amp; B&quot;,&quot;status&quot;:2,&quot;score&quot;:8,&quot;num_watched_episodes&quot;:12}"></tr></table>`;
    const parsed = parseMalListPage(html);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].anime_id, 42);
    assert.equal(parsed[0].anime_title, "A & B");
    assert.equal(parseMalListPage(JSON.stringify([row(43)]))[0].anime_id, 43);
  }],
  ["a public MAL row becomes the existing account entry shape", () => {
    const entry = mapMalAccountEntry(row(185));
    assert.equal(entry.id, 185);
    assert.equal(entry.status, "COMPLETED");
    assert.equal(entry.score, 8);
    assert.equal(entry.progress, 12);
    assert.equal(entry.media.id, 185);
    assert.equal(entry.media.idMal, 185);
    assert.equal(entry.media.title.english, "English 185");
    assert.equal(entry.media.episodes, 12);
    assert.equal(entry.media.duration, null, "MAL runtime is not present and must stay unknown");
    assert.equal(entry.media.season, "SPRING");
    assert.equal(entry.media.seasonYear, 1998);
    assert.equal(entry.media.averageScore, 82.5);
    assert.deepEqual(entry.media.genres, ["Action", "Drama"]);
    assert.deepEqual(entry.media.studios, { nodes: [{ name: "Studio A" }] });
    assert.deepEqual(entry.completedAt, { year: 1998, month: 11, day: 28 });
  }],
  ["Jikan public anime rows map to MAL IDs and profile-stat fields", () => {
    const mapped = mapJikanListEntry({
      mal_id: 5114, title: "Fullmetal Alchemist: Brotherhood",
      title_english: "Fullmetal Alchemist: Brotherhood",
      images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/1223/96541.jpg" } },
      type: "TV", episodes: 64, start_date: "2009-04-05T00:00:00+00:00",
      season: "spring", year: 2009, score: 9.1, status: "Finished Airing", airing: false,
      genres: [{ name: "Action" }], studios: [{ name: "Bones" }],
      list_status: { status: "completed", score: 10, num_episodes_watched: 64, finish_date: "2020-01-02T00:00:00+00:00" },
    });
    assert.equal(mapped.media.idMal, 5114);
    assert.equal(mapped.status, "COMPLETED");
    assert.equal(mapped.progress, 64);
    assert.equal(mapped.media.title.english, "Fullmetal Alchemist: Brotherhood");
    assert.equal(mapped.media.seasonYear, 2009);
    assert.deepEqual(mapped.media.genres, ["Action"]);
    assert.deepEqual(parseJikanUserProfile({ data: {
      images: { webp: { image_url: "https://cdn.myanimelist.net/avatar.jpg" } },
      statistics: { anime: { days_watched: 34.25, episodes_watched: 2048, mean_score: 8.1 } },
    } }), {
      avatar: "https://cdn.myanimelist.net/avatar.jpg",
      episodesWatched: 2048,
      minutesWatched: Math.round(34.25 * 24 * 60),
      meanScore: 8.1,
    });
    assert.equal(parseJikanUserProfile({ data: { statistics: { anime: {} } } }).minutesWatched, null);
  }],
  ["rewatching wins over the underlying list status without inventing a repeat count", () => {
    const entry = mapMalAccountEntry(row(1, { status: 1, is_rewatching: 1 }));
    assert.equal(entry.status, "REPEATING");
    assert.equal(entry.repeat, 0);
  }],
  ["invalid rows and unsupported statuses are ignored", () => {
    assert.equal(mapMalAccountEntry(row(0)), null);
    assert.equal(mapMalAccountEntry(row(1, { status: 5 })), null);
    assert.equal(mapMalAccountEntry(null), null);
  }],
  ["profile HTML supplies avatar and verified aggregate watch time", () => {
    const profile = parseMalProfile(profileHtml);
    assert.equal(profile.avatar, "https://cdn.myanimelist.net/s/common/userimages/123.jpg?x=1&y=2");
    assert.equal(profile.episodesWatched, 4321);
    assert.equal(profile.minutesWatched, 18000);
    assert.equal(profile.meanScore, 7.75);
  }],
  ["current MAL profile markup exposes lazy profile avatars and the Days Watched label", () => {
    const profile = parseMalProfile(`
      <section class="user-profile">
        <img class="lazyload" data-src="//cdn.myanimelist.net/images/userimages/456.jpg?2026">
        <h2>Anime Stats</h2>
        <div><span>Days Watched</span><span>34.25</span></div>
        <div><span>Mean Score</span><span>8.1</span></div>
        <div><span>Episodes Watched</span><span>2,048</span></div>
      </section>`);
    assert.equal(profile.avatar, "https://cdn.myanimelist.net/images/userimages/456.jpg?2026");
    assert.equal(profile.minutesWatched, Math.round(34.25 * 24 * 60));
    assert.equal(profile.episodesWatched, 2048);
    assert.equal(profile.meanScore, 8.1);
  }],
  ["MAL username import falls back to MAL's browser route when Jikan is unavailable", async () => {
    const cache = fixtureCache({ 0: [row(101)] });
    const account = await createMalAccountResolver({ cache })("User");
    assert.equal(account.entries[0].media.idMal, 101);
    assert.equal(account.user.avatar.large, "https://cdn.myanimelist.net/s/common/userimages/123.jpg?x=1&y=2");
    assert.equal(account.user.statistics.anime.minutesWatched, 18000);
    assert(cache.calls.includes("https://myanimelist.net/animelist/User?status=7"));
    assert(cache.calls.includes("https://myanimelist.net/profile/User"), "avatar and aggregate stats come from MAL's public profile");
    assert(cache.calls.some((url) => new URL(url).hostname === "api.jikan.moe"), "Jikan is tried first for public account data");
  }],
  ["account import uses Jikan user anime-list and full-profile endpoints", async () => {
    const calls = [];
    const apiRow = {
      mal_id: 101, title: "Anime from Jikan", title_english: "Jikan English",
      images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/101.jpg" } },
      type: "TV", episodes: 12, year: 2024, season: "winter", score: 8.2,
      status: "Finished Airing", genres: [], studios: [],
      list_status: { status: "completed", score: 9, num_episodes_watched: 12 },
    };
    const cache = {
      async get({ url }) {
        calls.push(url);
        const body = url.endsWith("/animelist?page=1&limit=100")
          ? { data: [apiRow], pagination: { has_next_page: false } }
          : { data: {
              images: { webp: { image_url: "https://cdn.myanimelist.net/avatar.jpg" } },
              statistics: { anime: { days_watched: 2.5, episodes_watched: 12, mean_score: 9 } },
            } };
        return { status: 200, body: Buffer.from(JSON.stringify(body)) };
      },
    };
    const account = await createMalAccountResolver({ cache })("User");
    assert.equal(account.entries.length, 1);
    assert.equal(account.entries[0].media.title.english, "Jikan English");
    assert.equal(account.user.avatar.large, "https://cdn.myanimelist.net/avatar.jpg");
    assert.equal(account.user.statistics.anime.minutesWatched, 3600);
    assert.equal(calls.length, 2);
    assert(calls.every((url) => new URL(url).hostname === "api.jikan.moe"));
    assert(calls.some((url) => url.endsWith("/users/User/animelist?page=1&limit=100")));
    assert(calls.some((url) => url.endsWith("/users/User/full")));
  }],
  ["a failed Jikan read falls back to MAL's public browser list", async () => {
    const calls = [];
    const cache = {
      async get({ url }) {
        calls.push(url);
        if (new URL(url).hostname === "api.jikan.moe") throw Object.assign(new Error("Jikan unavailable"), { status: 502 });
        if (url.includes("/animelist/")) return { status: 200, body: Buffer.from(JSON.stringify([row(202)])) };
        return { status: 200, body: Buffer.from(profileHtml) };
      },
    };
    const account = await createMalAccountResolver({ cache })("User");
    assert.equal(account.entries[0].media.idMal, 202);
    assert(calls.some((url) => new URL(url).hostname === "api.jikan.moe"));
    assert(calls.some((url) => url.includes("/animelist/User?status=7")));
  }],
  ["MAL public XML stats provide a fallback for unavailable profile-page counters", async () => {
    const xml = `<myanimelist><myinfo><user_episodes>2,048</user_episodes><user_days_spent_watching>34.25</user_days_spent_watching><user_mean_score>8.1</user_mean_score></myinfo></myanimelist>`;
    assert.deepEqual(parseMalAppInfo(xml), {
      episodesWatched: 2048,
      minutesWatched: Math.round(34.25 * 24 * 60),
      meanScore: 8.1,
    });
    const cache = fixtureCache({ 0: [row(1)] }, (url) => url.includes("malappinfo.php") ? xml : "<html><body>Profile statistics unavailable</body></html>");
    const account = await createMalAccountResolver({ cache })("User");
    assert.equal(account.user.statistics.anime.minutesWatched, Math.round(34.25 * 24 * 60));
    assert.equal(account.user.statistics.anime.episodesWatched, 2048);
    assert(cache.calls.some((url) => url.includes("malappinfo.php")), "the XML endpoint is queried when HTML stats are absent");
  }],
  ["public MAL XML can import a username list if Jikan and the HTML page fail", async () => {
    const xml = `<myanimelist><myinfo><user_episodes>24</user_episodes><user_days_spent_watching>1.5</user_days_spent_watching><user_mean_score>8</user_mean_score></myinfo><anime><series_animedb_id>42</series_animedb_id><series_title>Example &amp; Story</series_title><series_title_english>Example Story</series_title_english><series_image>https://cdn.myanimelist.net/images/anime/42.jpg</series_image><series_type>TV</series_type><series_episodes>12</series_episodes><series_start>2024-04-02</series_start><series_status>Finished Airing</series_status><my_score>9</my_score><my_watched_episodes>12</my_watched_episodes><my_status>Completed</my_status><my_finish_date>2024-06-07</my_finish_date></anime></myanimelist>`;
    const parsed = parseMalAppInfoEntries(xml);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].media.idMal, 42);
    assert.equal(parsed[0].media.title.english, "Example Story");
    assert.equal(parsed[0].media.title.romaji, "Example & Story");
    assert.equal(parsed[0].status, "COMPLETED");
    assert.equal(parsed[0].progress, 12);
    assert.deepEqual(parsed[0].completedAt, { year: 2024, month: 6, day: 7 });

    const calls = [];
    const cache = {
      async get({ url }) {
        calls.push(url);
        if (new URL(url).hostname === "api.jikan.moe") throw Object.assign(new Error("Jikan unavailable"), { status: 502 });
        if (url.includes("/animelist/")) return { status: 202, body: Buffer.from("Processing") };
        if (url.includes("malappinfo.php")) return { status: 200, body: Buffer.from(xml) };
        return { status: 202, body: Buffer.from("Processing") };
      },
    };
    const account = await createMalAccountResolver({ cache })("User");
    assert.equal(account.entries.length, 1);
    assert.equal(account.entries[0].media.idMal, 42);
    assert.equal(account.user.statistics.anime.minutesWatched, 2160);
    assert.equal(account.user.statistics.anime.episodesWatched, 24);
    assert(calls.some((url) => url.includes("malappinfo.php?u=User&type=anime")));
  }],
  ["the resolver paginates by 300, deduplicates, and attaches profile stats", async () => {
    const cache = fixtureCache({
      0: Array.from({ length: 300 }, (_, index) => row(index + 1)),
      300: [row(300, { anime_title: "Duplicate must not replace the first" }), row(301)],
    });
    const account = await createMalAccountResolver({ cache })("User");
    assert.equal(account.entries.length, 301);
    assert.equal(account.user.provider, "mal");
    assert.equal(account.user.statistics.anime.count, 301);
    assert.equal(account.user.statistics.anime.episodesWatched, 4321);
    assert.equal(account.user.statistics.anime.minutesWatched, 18000);
    assert.equal(account.entries.find((entry) => entry.media.id === 300).media.title.romaji, "Title 300");
    const listCalls = cache.calls.filter((url) => url.includes("/animelist/User?status=7"));
    assert.equal(listCalls.length, 2);
    assert.equal(listCalls[0], "https://myanimelist.net/animelist/User?status=7");
    assert.ok(listCalls[1].includes("offset=300"));
  }],
  ["a profile outage does not discard a successfully loaded public list", async () => {
    const cache = fixtureCache({ 0: [row(1, { score: 9 })] }, Object.assign(new Error("down"), { status: 502 }));
    const account = await createMalAccountResolver({ cache })("User");
    assert.equal(account.entries.length, 1);
    assert.equal(account.user.statistics.anime.episodesWatched, 12);
    assert.equal(account.user.statistics.anime.minutesWatched, null);
    assert.equal(account.user.statistics.anime.meanScore, 9);
  }],
  ["MAL error objects become a safe not-found response", async () => {
    const cache = fixtureCache({ 0: { errors: [{ message: "invalid request" }] } });
    await assert.rejects(createMalAccountResolver({ cache })("Missing"), (error) => {
      assert.equal(error.status, 404);
      assert.match(error.publicMessage, /Check the username and list privacy/);
      assert.doesNotMatch(error.publicMessage, /invalid request/);
      return true;
    });
  }],
  ["a blocked upstream is not mislabeled as a global MAL outage", async () => {
    const denied = Object.assign(new Error("Upstream answered 403"), { status: 502 });
    const cache = fixtureCache(() => denied, () => denied);
    await assert.rejects(createMalAccountResolver({ cache })("User"), (error) => {
      assert.match(error.publicMessage, /Jikan account lookup failed \(HTTP 403\)/);
      assert.match(error.publicMessage, /MAL fallback failed \(HTTP 403\)/);
      return true;
    });
  }],
  ["combined Jikan and MAL HTTP 202 failures are both visible", async () => {
    const pending = Object.assign(new Error("Upstream answered 202"), { status: 502 });
    const cache = { async get() { throw pending; } };
    await assert.rejects(createMalAccountResolver({ cache })("User"), (error) => {
      assert.match(error.publicMessage, /Jikan account lookup failed \(HTTP 202\)/);
      assert.match(error.publicMessage, /MAL fallback failed \(HTTP 202\)/);
      return true;
    });
  }],
  ["malformed successful responses are reported as upstream failures", async () => {
    const cache = fixtureCache({ 0: "not json" });
    await assert.rejects(createMalAccountResolver({ cache })("User"), (error) => error.status === 502);
  }],
  ["an imported picture is the upload, not the 100px thumbnail MAL lists them by", () => {
    // MAL's public list rows point at `…/r/100x140/images/…`: that title resized for a table. It is
    // the blur that follows an import onto a card several times wider than 100px.
    assert.equal(
      sharpMalImage("https://cdn.myanimelist.net/r/100x140/images/anime/1517/142072.jpg"),
      "https://cdn.myanimelist.net/images/anime/1517/142072.jpg",
      "the resize is dropped",
    );
    assert.equal(
      sharpMalImage("https://cdn.myanimelist.net/images/anime/1517/142072l.jpg"),
      "https://cdn.myanimelist.net/images/anime/1517/142072.jpg",
      "and so is the `l`",
    );
    assert.equal(sharpMalImage("https://cdn.myanimelist.net/x.jpg"), "https://cdn.myanimelist.net/x.jpg", "a picture with nothing to unfold is returned as it is");
    assert.equal(sharpMalImage(""), "", "and nothing stays nothing");
    const entry = mapMalAccountEntry({ ...row(1517), anime_image_path: "https://cdn.myanimelist.net/r/100x140/images/anime/1517/142072.jpg" });
    assert.equal(entry.media.coverImage.large, "https://cdn.myanimelist.net/images/anime/1517/142072.jpg", "an imported entry carries the sharp one");
    assert.equal(entry.media.bannerImage, "https://cdn.myanimelist.net/images/anime/1517/142072.jpg", "and its banner follows the same picture");
  }],
  ["invalid usernames fail without any upstream request", async () => {
    const cache = fixtureCache({ 0: [] });
    await assert.rejects(createMalAccountResolver({ cache })("../bad"), (error) => error.status === 400);
    assert.equal(cache.calls.length, 0);
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try {
    await fn();
    console.log("ok   -", name);
  } catch (error) {
    failed++;
    console.log("FAIL -", name, "\n     ", error.stack || error.message);
  }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
