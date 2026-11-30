import assert from "node:assert/strict";
import { buildTitleBannerQuery, mapTitleBannerMedia, preferredTitleBackdrop, userTitleBackdrop, userTitleBackdropCandidates, HOURGLASS_BANNER_ORIGINAL } from "../src/title-banners.js";

const natsuiroBanner = "/api/hourglass-banner";
assert.equal(HOURGLASS_BANNER_ORIGINAL, "https://files.catbox.moe/uhsqvs.png");
assert.deepEqual(userTitleBackdropCandidates(622, 622), [natsuiroBanner, HOURGLASS_BANNER_ORIGINAL]);
assert.deepEqual(userTitleBackdropCandidates(437, 622), []);
assert.equal(userTitleBackdrop(622, 622), natsuiroBanner);
assert.equal(userTitleBackdrop("622"), natsuiroBanner);
assert.equal(userTitleBackdrop(null, 622), natsuiroBanner, "AniList-only imports get the same banner");
assert.equal(userTitleBackdrop(437, 622), "", "a known conflicting MAL ID takes precedence");
for (const id of [null, 0, 621, 623, "622abc"]) assert.equal(userTitleBackdrop(id), "", "other titles do not receive the custom image");

assert.equal(preferredTitleBackdrop(437), "/tmdb-img/t/p/w1280/xB25nutjNGH0J4y06HD9V6uoCYt.jpg", "Perfect Blue uses the selected TMDB alternative");
assert.equal(preferredTitleBackdrop("437"), preferredTitleBackdrop(437));
for (const id of [null, 0, 438, "Perfect Blue", "437abc"]) assert.equal(preferredTitleBackdrop(id), "", "other titles retain their usual backdrop");

const request = buildTitleBannerQuery({ aniListId: 28851, malId: 28851, search: "ignored" });
assert.equal(request.variables.id, 28851, "use a known AniList ID before title text or MAL fallback");
assert.match(request.query, /bannerImage/);
assert.doesNotMatch(request.query, /recommendations|coverImage|TMDB/i, "only this title's landscape banner is requested");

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
  // A poster must never be substituted when this title has no actual landscape banner.
  coverImage: { extraLarge: "https://s4.anilist.co/cover/poster.jpg" },
});
assert.equal(mapped.mediaId, 28851);
assert.equal(mapped.current.title, "A Silent Voice");
assert.equal(mapped.current.bannerImage, "https://s4.anilist.co/banner/silent-voice.jpg");
assert.equal(mapTitleBannerMedia({ isAdult: true, bannerImage: "https://s4.anilist.co/banner/adult.jpg" }).current, null);
assert.equal(mapTitleBannerMedia({ id: 10, title: { english: "Poster only" }, coverImage: { extraLarge: "poster.jpg" } }).current, null);

console.log("title banner art: one title-specific AniList fallback only; no recommendation art strip.");
