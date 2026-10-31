// src/forYou.js
// "For You" on the home page: AniList recommendations seeded from the user's list.
// Pure helpers only, so they can be tested without a browser.
import { mapAniListAnime } from "./catalogue.js";

export const FOR_YOU_QUERY = `
  query ($idMal: Int) {
    Media(idMal: $idMal) {
      recommendations(sort: RATING_DESC, perPage: 10) {
        nodes {
          mediaRecommendation {
            id
            idMal
            title { english romaji native }
            coverImage { extraLarge large }
            bannerImage
            format
            episodes
            duration
            seasonYear
            averageScore
            genres
            status
            isAdult
            studios(isMain: true) { nodes { name } }
          }
        }
      }
    }
  }
`;

/**
 * Picks up to `max` MAL ids to ask AniList about.
 * Hearted titles come first (explicit intent), then imported titles by AniList score.
 * @param {Object<string, any>} list  The saved list, keyed by MAL id.
 */
export function forYouSeeds(list, max = 6) {
  const manual = [];
  const imported = [];
  for (const key of Object.keys(list || {})) {
    const id = Number(key);
    if (!Number.isInteger(id) || id < 1) continue;
    const item = list[key];
    if (item && item.isImported === true) {
      imported.push({ id, score: Number(item.importedScore) || 0 });
    } else {
      manual.push({ id, score: 10 });
    }
  }
  imported.sort((a, b) => b.score - a.score);
  return manual.concat(imported).slice(0, max).map((x) => x.id);
}

/**
 * Merges the per-seed AniList responses into one ranked list.
 * - Titles recommended by more of the seeds rank higher; ties use AniList's average score.
 * - Anything already on the list, adult-rated, or without a MAL id is skipped.
 * @param {Array<any>} payloads  Parsed /api/anilist bodies: { data: { Media } }
 * @param {Set<string>|Object} excluded  MAL ids already on the list.
 */
export function rankForYou(payloads, excluded, limit = 24) {
  const skip = excluded instanceof Set ? excluded : new Set(Object.keys(excluded || {}));
  const tally = new Map();

  for (const payload of payloads || []) {
    const nodes = payload?.data?.Media?.recommendations?.nodes || [];
    const seenForSeed = new Set();
    for (const node of nodes) {
      const media = node?.mediaRecommendation;
      if (!media || media.isAdult || !media.idMal) continue;
      const key = String(media.idMal);
      if (skip.has(key) || seenForSeed.has(key)) continue;
      seenForSeed.add(key);
      const hit = tally.get(key);
      if (hit) hit.count += 1;
      else tally.set(key, { count: 1, media });
    }
  }

  return Array.from(tally.values())
    .sort((a, b) => b.count - a.count || (b.media.averageScore || 0) - (a.media.averageScore || 0))
    .slice(0, limit)
    .map((x) => mapAniListAnime(x.media));
}
