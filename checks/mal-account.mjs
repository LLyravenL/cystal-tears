// MyAnimeList public-account mapping/resolver checks. All upstream responses are fixtures.
import assert from "node:assert/strict";
import {
  createMalAccountResolver,
  estimateMalWatchMinutes,
  mapMalAccountEntry,
  mapMalApiListEntry,
  parseMalApiProfile,
  parseMalAppInfo,
  parseMalDate,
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
      if (url.includes("/load.json")) {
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
  ["official MAL v2 list records map into the profile library entry shape", () => {
    const entry = mapMalApiListEntry({
      node: {
        id: 5114,
        title: "Fullmetal Alchemist: Brotherhood",
        alternative_titles: { en: "Fullmetal Alchemist: Brotherhood", ja: "鋼の錬金術師 FULLMETAL ALCHEMIST" },
        main_picture: { medium: "https://cdn.myanimelist.net/images/anime/1223/96541.jpg", large: "https://cdn.myanimelist.net/images/anime/1223/96541l.jpg" },
        media_type: "tv",
        num_episodes: 64,
        average_episode_duration: 1440,
        start_date: "2009-04-05",
        start_season: { year: 2009, season: "spring" },
        mean: 9.1,
        genres: [{ name: "Action" }],
        studios: [{ name: "Bones" }],
        status: "finished_airing",
      },
      list_status: { status: "completed", score: 10, num_episodes_watched: 64, num_times_rewatched: 1, updated_at: "2024-01-02T03:04:05+00:00", finish_date: "2023-12-30" },
    });
    assert.equal(entry.media.idMal, 5114);
    assert.equal(entry.status, "COMPLETED");
    assert.equal(entry.progress, 64);
    assert.equal(entry.repeat, 1);
    assert.equal(entry.media.duration, 24);
    assert.equal(entry.media.seasonYear, 2009);
    assert.deepEqual(entry.media.genres, ["Action"]);
    assert.deepEqual(entry.media.studios, { nodes: [{ name: "Bones" }] });
  }],
  ["watch-time estimate uses only MAL list progress, rewatch counts and known runtimes", () => {
    assert.equal(estimateMalWatchMinutes([
      { progress: 5, repeat: 1, media: { episodes: 12, duration: 24 } },
      { progress: 0, repeat: 0, media: { episodes: 24, duration: null } },
    ]), 408);
    assert.equal(estimateMalWatchMinutes([{ progress: 2, media: { duration: null } }]), null);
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
  ["the official MAL API fills missing avatar and watched stats", async () => {
    const payload = {
      id: 42,
      name: "User",
      picture: "https://cdn.myanimelist.net/images/userimages/456.jpg",
      anime_statistics: { num_days_watched: 34.25, num_episodes: 2048, mean_score: 8.1 },
    };
    assert.deepEqual(parseMalApiProfile(payload), {
      avatar: payload.picture,
      minutesWatched: Math.round(34.25 * 24 * 60),
      episodesWatched: 2048,
      meanScore: 8.1,
    });
    assert.equal(parseMalApiProfile({ anime_statistics: {} }).minutesWatched, null, "missing MAL stats are not misreported as zero");
    const apiRow = {
      node: { id: 101, title: "Official API title", main_picture: { medium: "https://cdn.myanimelist.net/images/anime/1/1.jpg" }, media_type: "tv", num_episodes: 12 },
      list_status: { status: "watching", score: 8, num_episodes_watched: 5, updated_at: "2024-01-02T03:04:05+00:00" },
    };
    const cache = fixtureCache({ 0: [row(1)] }, (url) => {
      if (url.includes("/users/User/animelist")) return JSON.stringify({ data: [apiRow], paging: {} });
      if (url.includes("/users/User?fields=picture,anime_statistics")) return JSON.stringify(payload);
      return "<html><body>Profile stats unavailable</body></html>";
    });
    const account = await createMalAccountResolver({ cache, clientId: "test-client" })("User");
    assert.equal(account.entries[0].media.idMal, 101, "official MAL list API supplies the entries");
    assert.equal(account.user.avatar.large, payload.picture);
    assert.equal(account.user.statistics.anime.minutesWatched, Math.round(34.25 * 24 * 60));
    const apiCall = cache.requests.find(({ url }) => url.includes("api.myanimelist.net/v2/users/User?fields=picture,anime_statistics"));
    assert(apiCall, "the official MAL endpoint is queried when its profile page omits data");
    assert.equal(apiCall.headers["X-MAL-CLIENT-ID"], "test-client", "the site's official MAL client ID authenticates the read-only API request");
    const listCall = cache.requests.find(({ url }) => url.includes("api.myanimelist.net/v2/users/User/animelist"));
    assert.equal(listCall.headers["X-MAL-CLIENT-ID"], "test-client", "the same official API loads the read-only list");
    assert(!cache.calls.some((url) => url.includes("/animelist/User/load.json")), "the official API prevents reliance on the fragile legacy list endpoint");
    assert(!cache.calls.some((url) => url.includes("malappinfo.php")), "official API results avoid fallback requests");
  }],
  ["missing MAL hours fall back to a clearly marked runtime estimate from the direct MAL list", async () => {
    const row = {
      node: { id: 101, title: "Five watched episodes", main_picture: {}, media_type: "tv", num_episodes: 12, average_episode_duration: 1440 },
      list_status: { status: "watching", score: 0, num_episodes_watched: 5, num_times_rewatched: 0 },
    };
    const apiProfile = { id: 42, name: "User", picture: "https://cdn.myanimelist.net/images/userimages/456.jpg", anime_statistics: {} };
    const cache = fixtureCache({ 0: [] }, (url) => {
      if (url.includes("/users/User/animelist")) return JSON.stringify({ data: [row], paging: {} });
      if (url.includes("/users/User?fields=picture,anime_statistics")) return JSON.stringify(apiProfile);
      return "<html><body>Public profile statistics unavailable</body></html>";
    });
    const account = await createMalAccountResolver({ cache, clientId: "test-client" })("User");
    assert.equal(account.user.avatar.large, apiProfile.picture);
    assert.equal(account.user.statistics.anime.minutesWatched, 120);
    assert.equal(account.user.statistics.anime.minutesWatchedEstimated, true);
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
    assert.equal(cache.calls.filter((url) => url.includes("/load.json")).length, 2);
    assert.ok(cache.calls[0].includes("offset=0"));
    assert.ok(cache.calls[1].includes("offset=300"));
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
    await assert.rejects(createMalAccountResolver({ cache, clientId: "test-client" })("User"), (error) => {
      assert.match(error.publicMessage, /MyAnimeList is reachable, but rejected the app server request/);
      assert.match(error.publicMessage, /official MAL API HTTP 403/);
      assert.match(error.publicMessage, /public MAL list HTTP 403/);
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
