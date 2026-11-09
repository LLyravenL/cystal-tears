// MAL id <-> AniList id.
//
// The pairs live in id-map.js, a flat array: [mal, anilist, mal, anilist, …]. That file is built
// from @kawaiioverflow/arm by scripts/build-id-map.mjs. Reading the package directly put two
// megabytes of titles and episode counts into the page's first load for the sake of these numbers.
import { ID_PAIRS as pairs } from "./id-map.js";

const malToAniListMap = new Map();
const aniListToMalMap = new Map();
for (let i = 0; i < pairs.length; i += 2) {
  malToAniListMap.set(pairs[i], pairs[i + 1]);
  aniListToMalMap.set(pairs[i + 1], pairs[i]);
}

/**
 * Translates a MyAnimeList (MAL) ID to an AniList ID.
 * @param {number} malId - The MAL ID from Tenrai.
 * @returns {number|null} The corresponding AniList ID, or null if not found.
 */
export function getAniListId(malId) {
  return malToAniListMap.get(malId) || null;
}

/** MAL id for an AniList-only import, used by catalogue integrations keyed by MAL. */
export function getMalId(aniListId) {
  return aniListToMalMap.get(Number(aniListId)) || null;
}
