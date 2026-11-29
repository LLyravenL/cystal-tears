import assert from "node:assert/strict";
import { buildTitleBannerQuery, mapTitleBannerMedia } from "../src/title-banners.js";

const request = buildTitleBannerQuery({ aniListId: 28851, malId: 28851, search: "ignored" });
assert.equal(request.variables.id, 28851, "use a known AniList ID before title text or MAL fallback");
assert.match(request.query, /bannerImage/);
assert.match(request.query, /recommendations\(sort: RATING_DESC, perPage: 5\)/);
assert.doesNotMatch(request.query, /coverImage|TMDB/i, "the banner shelf must not borrow posters or TMDB art");

const malRequest = buildTitleBannerQuery({ malId: 28851 });
assert.equal(malRequest.variables.idMal, 28851);
assert.match(malRequest.query, /Media\(idMal: \$idMal, type: ANIME\)/);
const searchRequest = buildTitleBannerQuery({ search: "A Silent Voice" });
assert.equal(searchRequest.variables.search, "A Silent Voice");
assert.equal(buildTitleBannerQuery({}), null);

const mapped = mapTitleBannerMedia({
  id: 28851,
  idMal: 28851,
  title: { english: "A Silent Voice" },
  bannerImage: "https://s4.anilist.co/banner/silent-voice.jpg",
  // Even when present, this is never an artwork fallback.
  coverImage: { extraLarge: "https://s4.anilist.co/cover/poster.jpg" },
  recommendations: { nodes: [
    { mediaRecommendation: { id: 1, idMal: 100, title: { romaji: "Related title" }, bannerImage: "https://s4.anilist.co/banner/related.jpg" } },
    { mediaRecommendation: { id: 2, idMal: 101, title: { english: "No landscape art" }, bannerImage: "" } },
    { mediaRecommendation: { id: 3, idMal: 102, isAdult: true, title: { english: "Adult result" }, bannerImage: "https://s4.anilist.co/banner/adult.jpg" } },
  ] },
});
assert.equal(mapped.mediaId, 28851);
assert.equal(mapped.current.title, "A Silent Voice");
assert.equal(mapped.items.length, 2, "only actual non-adult title banners are shown");
assert.deepEqual(mapped.items.map((item) => item.bannerImage), [
  "https://s4.anilist.co/banner/silent-voice.jpg",
  "https://s4.anilist.co/banner/related.jpg",
]);
assert.equal(mapped.items[0].isCurrent, true);
assert.equal(mapped.items[1].isCurrent, false);
assert.equal(mapTitleBannerMedia({ isAdult: true, bannerImage: "https://s4.anilist.co/banner/adult.jpg" }).items.length, 0);
assert.equal(mapTitleBannerMedia({ id: 10, title: { english: "Poster only" }, coverImage: { extraLarge: "poster.jpg" } }).items.length, 0);

console.log("title banner art: AniList title banners only, adult-safe, with no TMDB/cover fallback.");
