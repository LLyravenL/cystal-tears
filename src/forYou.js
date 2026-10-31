// src/forYou.js
// "For You" on the home page. AniList recommendations are the primary source; if they
// yield nothing usable (error, rate limit, empty), the same seeds are tried on Tenrai.
// Pure helpers, with the network loaders injected, so they can be tested without a browser.
import { mapAniListAnime } from "./catalogue.js";
import { mapTenraiRecommendations } from "./recommendations.js";

// Only the fields the cards use. A smaller query keeps AniList complexity low.
const RECOMMENDATION_FIELDS = `recommendations(sort: RATING_DESC, perPage: 10) {
        nodes {
          mediaRecommendation {
            id
            idMal
            title { english romaji native }
            coverImage { large }
            format
            seasonYear
            averageScore
            isAdult
          }
        }
      }`;

export const FOR_YOU_QUERY = `
  query ($idMal: Int) {
    Media(idMal: $idMal) ${RECOMMENDATION_FIELDS}
  }
`;

/**
 * One AniList request for every seed (aliased Media lookups). This counts as a single request
 * against the shared server budget, instead of one request per seed.
 */
export function forYouBatchQuery(seeds) {
  const parts = seeds.map((id, i) => `s${i}: Media(idMal: ${Number(id)}, type: ANIME) ${RECOMMENDATION_FIELDS}`);
  return `query { ${parts.join(" ")} }`;
}

/** Batch response -> one payload per seed, shaped like a FOR_YOU_QUERY response. */
export function splitBatch(payload, seeds) {
  const data = payload?.data || {};
  return seeds.map((_, i) => ({ data: { Media: data[`s${i}`] || null } }));
}

/** Seeds sent to AniList per request. Every saved and imported title is used; they are sent in chunks. */
export const FOR_YOU_CHUNK = 10;
/** Seeds tried on Tenrai when AniList gives nothing usable (Tenrai is one request per seed). */
export const FOR_YOU_TENRAI_SEEDS = 10;

/** Fisher-Yates shuffle. Returns a new array; `random` returns numbers in [0, 1). */
export function shuffled(items, random = Math.random) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Picks up to `max` MAL ids to ask about.
 * Without options: manual titles first (MAL-id order), then imported titles by AniList score.
 * With `random`: `recent` ids (just saved) go first, then all other saved and imported titles
 * are shuffled together, so every title can be picked over several loads.
 * @param {Object<string, any>} list  The saved list, keyed by MAL id.
 * @param {number} max
 * @param {{random?: () => number, recent?: Array<string|number>}} options
 */
export function forYouSeeds(list, max = Infinity, options = {}) {
  const { random = null, recent = [] } = options;
  const recentIds = new Set(recent.map(String));
  const fresh = [];
  const manual = [];
  const imported = [];
  for (const key of Object.keys(list || {})) {
    const id = Number(key);
    if (!Number.isInteger(id) || id < 1) continue;
    const item = list[key];
    if (item && item.isImported === true) {
      imported.push({ id, score: Number(item.importedScore) || 0 });
    } else if (recentIds.has(key)) {
      fresh.push({ id, score: 10 });
    } else {
      manual.push({ id, score: 10 });
    }
  }
  if (random) {
    // Every saved and imported title is in one shuffled pool, so each one gets its turn.
    const pool = shuffled(manual.concat(imported), random);
    return fresh.concat(pool).slice(0, max).map((x) => x.id);
  }
  imported.sort((a, b) => b.score - a.score);
  return fresh.concat(manual, imported).slice(0, max).map((x) => x.id);
}

/** AniList /api/anilist body -> title-page cards (adult-rated and MAL-less entries removed). */
export function anilistCards(payload) {
  const nodes = payload?.data?.Media?.recommendations?.nodes || [];
  const cards = [];
  for (const node of nodes) {
    const media = node?.mediaRecommendation;
    if (!media || media.isAdult || !media.idMal) continue;
    cards.push(mapAniListAnime(media));
  }
  return cards;
}

/** Tenrai /anime/{id}/recommendations body -> title-page cards. */
export function tenrainCards(payload) {
  const votes = new Map();
  const items = payload && Array.isArray(payload.data) ? payload.data : [];
  for (const item of items) {
    if (item && item.entry && item.entry.mal_id) votes.set(item.entry.mal_id, Number(item.votes) || 0);
  }
  return mapTenraiRecommendations(payload, 10).map((card) => ({ ...card, recommendedBy: votes.get(card.id) ?? 0 }));
}

/**
 * Merges per-seed card lists into one ranked list.
 * Titles suggested by more seeds rank higher; ties use the average score.
 * Anything already on the list (excluded) is skipped.
 * @param {Array<Array<object>>} perSeed  One card list per seed.
 * @param {Set<string>|Object} excluded  MAL ids already on the list.
 */
export function rankCards(perSeed, excluded, limit = 24) {
  const skip = excluded instanceof Set ? excluded : new Set(Object.keys(excluded || {}));
  const tally = new Map();

  for (const cards of perSeed || []) {
    const seenForSeed = new Set();
    for (const card of cards || []) {
      if (!card || card.id == null) continue;
      const key = String(card.id);
      if (skip.has(key) || seenForSeed.has(key)) continue;
      seenForSeed.add(key);
      const hit = tally.get(key);
      if (hit) hit.count += 1;
      else tally.set(key, { count: 1, card });
    }
  }

  return Array.from(tally.values())
    .sort((a, b) => b.count - a.count || (b.card.averageScore || 0) - (a.card.averageScore || 0))
    .slice(0, limit)
    .map((x) => x.card);
}

/** Convenience for AniList payloads only (kept for callers and tests). */
export function rankForYou(payloads, excluded, limit = 24) {
  return rankCards((payloads || []).map(anilistCards), excluded, limit);
}

/**
 * Per-title cache of AniList recommendations, so a title is only fetched again after it expires.
 * `storage` is anything with getItem/setItem (localStorage in the app). Failures are ignored.
 */
export function createRecCache(storage, { ttlMs = 7 * 24 * 3600 * 1000, now = Date.now, prefix = "ct-foryou-v1-" } = {}) {
  return {
    get(id) {
      try {
        const raw = storage.getItem(prefix + id);
        if (!raw) return null;
        const { at, cards } = JSON.parse(raw);
        if (!Array.isArray(cards) || now() - at > ttlMs) return null;
        return cards;
      } catch {
        return null;
      }
    },
    set(id, cards) {
      try {
        storage.setItem(prefix + id, JSON.stringify({ at: now(), cards }));
      } catch {
        // Storage full or disabled: the next load simply fetches again.
      }
    },
  };
}

/**
 * Loads For You from every seed (all saved and imported titles).
 * Titles already in the cache (loaders.cache) are not requested again. The rest go to AniList
 * in chunks of FOR_YOU_CHUNK. If a chunk fails, the chunks before it are still used.
 * If AniList gives nothing usable, the first FOR_YOU_TENRAI_SEEDS seeds are tried on Tenrai.
 * @param {number[]} seeds
 * @param {Set<string>|Object} excluded  MAL ids already on the list.
 * @param {{anilistBatch: (ids:number[])=>Promise<any>, tenrai: (id:number)=>Promise<any>, cache?: {get:(id:number)=>any[]|null, set:(id:number, cards:object[])=>void}}} loaders
 * @param {number} limit
 * @param {(() => number)|null} random  When given, the returned cards are shuffled with it.
 * @returns {Promise<{cards: object[], source: "anilist"|"tenrai"|null, error: string}>}
 */
export async function loadForYou(seeds, excluded, loaders, limit = 24, random = null) {
  if (!seeds || !seeds.length) return { cards: [], source: null, error: "" };
  const finish = (cards) => (random ? shuffled(cards, random) : cards);
  // Sorted so the same set of seeds always makes the same requests.
  const ordered = seeds.slice().sort((a, b) => a - b);
  const cache = loaders.cache || null;

  const perSeed = new Map();
  const missing = [];
  for (const id of ordered) {
    const hit = cache ? cache.get(id) : null;
    if (hit) perSeed.set(id, hit);
    else missing.push(id);
  }

  let anilistError = null;
  for (let i = 0; i < missing.length && !anilistError; i += FOR_YOU_CHUNK) {
    const ids = missing.slice(i, i + FOR_YOU_CHUNK);
    try {
      const parts = splitBatch(await loaders.anilistBatch(ids), ids);
      parts.forEach((part, j) => {
        const cards = anilistCards(part);
        perSeed.set(ids[j], cards);
        if (cache) cache.set(ids[j], cards);
      });
    } catch (e) {
      anilistError = e;
    }
  }

  const lists = ordered.filter((id) => perSeed.has(id)).map((id) => perSeed.get(id));
  const fromAniList = rankCards(lists, excluded, limit);
  if (fromAniList.length) return { cards: finish(fromAniList), source: "anilist", error: "" };

  const tenraiSeeds = ordered.slice(0, FOR_YOU_TENRAI_SEEDS);
  const tenraiResults = await Promise.allSettled(tenraiSeeds.map((id) => loaders.tenrai(id)));
  const tenraiLists = tenraiResults
    .filter((r) => r.status === "fulfilled")
    .map((r) => tenrainCards(r.value));
  const fromTenrai = rankCards(tenraiLists, excluded, limit);
  if (fromTenrai.length) return { cards: finish(fromTenrai), source: "tenrai", error: "" };

  // Report an error only when every source failed.
  const allTenraiFailed = tenraiResults.every((r) => r.status === "rejected");
  const error = anilistError && allTenraiFailed
    ? (anilistError.message || "Could not load recommendations right now.")
    : "";
  return { cards: [], source: null, error };
}
