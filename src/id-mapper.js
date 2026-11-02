// src/id-mapper.js
import { arm } from '@kawaiioverflow/arm';

// Build a fast lookup map (MAL ID -> AniList ID) once on startup.
const malToAniListMap = new Map();
const aniListToMalMap = new Map();
for (const entry of arm) {
  if (entry.mal_id && entry.anilist_id) {
    malToAniListMap.set(entry.mal_id, entry.anilist_id);
    aniListToMalMap.set(entry.anilist_id, entry.mal_id);
  }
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