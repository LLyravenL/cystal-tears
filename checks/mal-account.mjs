// MyAnimeList public-account mapping/resolver checks. All upstream responses are fixtures.
import assert from "node:assert/strict";
import {
  createMalAccountResolver,
  mapMalAccountEntry,
  parseMalDate,
  parseMalProfile,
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
    async get(request) {
      const { url } = request;
      calls.push(url);
      requests.push(request);
      if (url.includes("/load.json")) {
        const offset = Number(new URL(url).searchParams.get("offset"));
        const value = typeof listPages === "function" ? listPages(offset) : listPages[offset] || [];
        return { status: 200, body: Buffer.from(typeof value === "string" ? value : JSON.stringify(value)) };
      }
      if (profile instanceof Error) throw profile;
      const value = typeof profile === "function" ? profile(url) : profile;
      if (value instanceof Error) throw value;
      return { status: 200, body: Buffer.from(typeof value === "string" ? value : JSON.stringify(value)) };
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
  ["MAL Open Graph metadata supplies the avatar when there is no image element", () => {
    const avatar = "https://cdn.myanimelist.net/s/common/userimages/og-avatar.jpg?size=large";
    const markup = `<html><head><meta content="${avatar}" property="og:image"></head></html>`;
    assert.equal(parseMalProfile(markup).avatar, avatar);
  }],
  ["avatar parser recognizes lazy, legacy-CDN, protocol-relative and escaped MAL user images", () => {
    const cases = [
      ['<div class="user-image"><img class="lazyload" data-src="https://cdn.myanimelist.net/images/userimages/42.jpg?t=123"></div>', "https://cdn.myanimelist.net/images/userimages/42.jpg?t=123"],
      ['<div class="user-profile"><img src="https://myanimelist.cdn-dena.com/images/userimages/43.jpg"></div>', "https://myanimelist.cdn-dena.com/images/userimages/43.jpg"],
      ['<div class="user-image"><img src="//cdn.myanimelist.net/s/common/userimages/44.jpg"></div>', "https://cdn.myanimelist.net/s/common/userimages/44.jpg"],
      [String.raw`{"avatar":"https:\/\/cdn.myanimelist.net\/images\/userimages\/45.jpg"}`, "https://cdn.myanimelist.net/images/userimages/45.jpg"],
    ];
    for (const [markup, expected] of cases) assert.equal(parseMalProfile(markup).avatar, expected);
    assert.equal(parseMalProfile('<img src="https://cdn.myanimelist.net/images/anime/1.jpg">').avatar, "", "anime cover art is not accepted as an avatar");
  }],
  ["a Jikan avatar fallback fills the profile picture when MAL returns no avatar markup", async () => {
    const cache = fixtureCache({ 0: [row(1)] }, (url) => url.includes("api.jikan.moe")
      ? JSON.stringify({ data: { images: { jpg: { image_url: "https://cdn.myanimelist.net/images/userimages/777.jpg" } } } })
      : "<html><body>Profile markup without an avatar</body></html>");
    const account = await createMalAccountResolver({ cache })("User");
    assert.equal(account.user.avatar.large, "https://cdn.myanimelist.net/images/userimages/777.jpg");
    assert.ok(cache.calls.some((url) => url === "https://api.jikan.moe/v4/users/User/full"));
    assert.deepEqual(account.avatarDiagnostics, {
      malProfileStatus: 200,
      malAvatarFound: false,
      jikanStatus: 200,
      jikanAvatarFound: true,
    });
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
    assert.equal(account.user.statistics.anime.minutesWatchedApproximate, false);
    assert.equal(account.entries.find((entry) => entry.media.id === 300).media.title.romaji, "Title 300");
    assert.equal(cache.calls.filter((url) => url.includes("/load.json")).length, 2);
    assert.ok(cache.calls[0].includes("offset=0"));
    assert.ok(cache.calls[1].includes("offset=300"));
    const profileRequest = cache.requests.find((request) => request.url.endsWith("/profile/User"));
    assert.ok(profileRequest.headers["User-Agent"].startsWith("Mozilla/"), "profile HTML uses browser-style headers to avoid MAL stripping the avatar markup");
    assert.equal(profileRequest.headers["Accept-Language"], "en-US,en;q=0.9");
    assert.ok(profileRequest.headers.Accept.includes("text/html"));
  }],
  ["a profile outage does not discard a successfully loaded public list", async () => {
    const cache = fixtureCache({ 0: [row(1, { score: 9 })] }, Object.assign(new Error("down"), { status: 502 }));
    const account = await createMalAccountResolver({ cache })("User");
    assert.equal(account.entries.length, 1);
    assert.equal(account.user.statistics.anime.episodesWatched, 12);
    assert.equal(account.user.statistics.anime.minutesWatched, 288, "estimate 12 episodes at 24 minutes each");
    assert.equal(account.user.statistics.anime.minutesWatchedApproximate, true);
    assert.equal(account.user.statistics.anime.meanScore, 9);
    assert.deepEqual(account.avatarDiagnostics, {
      malProfileStatus: 502,
      malAvatarFound: false,
      jikanStatus: 502,
      jikanAvatarFound: false,
    });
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
  ["malformed successful responses are reported as upstream failures", async () => {
    const cache = fixtureCache({ 0: "not json" });
    await assert.rejects(createMalAccountResolver({ cache })("User"), (error) => error.status === 502);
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
