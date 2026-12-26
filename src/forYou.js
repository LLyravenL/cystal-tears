// src/forYou.js
// "For You" on the home page. AniList recommendations are the primary source; if they
// yield nothing usable (error, rate limit, empty), the same seeds are tried on Tenrai.
// Pure helpers, with the network loaders injected, so they can be tested without a browser.
import { mapAniListAnime } from "./catalogue.js";
import { isExcludedAnime } from "./excluded-titles.js";
import { mapTenraiRecommendations } from "./recommendations.js";

// Candidate artwork plus story signals used by the relevance scorer.
const RECOMMENDATION_FIELDS = `recommendations(sort: RATING_DESC, perPage: 10) {
        nodes {
          rating
          mediaRecommendation {
            id
            idMal
            title { english romaji native }
            coverImage { extraLarge large }
            format
            seasonYear
            averageScore
            popularity
            genres
            tags { name rank isGeneralSpoiler isMediaSpoiler }
            studios { nodes { name isAnimationStudio } }
            isAdult
          }
        }
      }`;

export const FOR_YOU_QUERY = `
  query ($idMal: Int) {
    Media(idMal: $idMal, type: ANIME) { ${RECOMMENDATION_FIELDS} }
  }
`;

/**
 * One AniList request for every seed (aliased Media lookups). This counts as a single request
 * against the shared server budget, instead of one request per seed.
 */
export function forYouBatchQuery(seeds) {
  const parts = seeds.map((id, i) => `s${i}: Media(idMal: ${Number(id)}, type: ANIME) { ${RECOMMENDATION_FIELDS} }`);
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
/**
 * Titles that supply recommendation edges. Every title on the list feeds the taste profile, but
 * edges are the expensive part (one lookup per title), so only the strongest-rated ones are
 * crawled; the rest still steer the ranking through their genres.
 */
export const FOR_YOU_EDGE_SEEDS = 40;

/** Fisher-Yates shuffle. Returns a new array; `random` returns numbers in [0, 1). */
export function shuffled(items, random = Math.random) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Whole days since the epoch. For You is re-shuffled once per day from this number. */
export const dayNumber = (date = Date.now()) => Math.floor(date / 86400000);

/**
 * Deterministic PRNG (mulberry32) seeded by the day, so the same day always presents the
 * same hand and tomorrow brings a new one. Falls back to nothing random outside a browser.
 * @param {number} day
 * @returns {() => number} numbers in [0, 1)
 */
export function dailyRandom(day = dayNumber()) {
  let a = (Number(day) * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A stable 32-bit fingerprint of the saved list: every MAL id plus the rating that gives it its
 * weight. Adding, removing or re-rating a title changes the number, which is what tells For You
 * to hand out a new order immediately instead of waiting for tomorrow.
 * @param {Object<string, any>} list  The saved list, keyed by MAL id.
 * @returns {number} unsigned 32-bit hash
 */
/** Canonical MAL namespace for recommendation queries. AniList-only records
 * must be resolved, never silently queried as an unrelated MAL number. */
export function canonicalSavedList(list, resolveMal = () => null) {
  const out = {};
  for (const [key, item] of Object.entries(list || {})) {
    const id = Number(item?.idMal) || Number(resolveMal(item?.idAniList)) || (!item?.idAniList ? Number(key) : 0);
    if (!Number.isInteger(id) || id < 1) continue;
    if (!out[id] || (out[id].isImported && !item?.isImported)) out[id] = item;
  }
  return out;
}

export function listFingerprint(list) {
  const parts = [];
  for (const key of Object.keys(list || {})) {
    const id = Number(key);
    if (!Number.isInteger(id) || id < 1) continue;
    const item = list[key];
    // Imported titles carry a rating, so a re-scored import reshuffles too.
    const rating = item && item.isImported ? Math.round((Number(item.importedScore) || 0) * 10) : 0;
    parts.push(`${id}:${rating}:${item?.idMal || ""}:${item?.idAniList || ""}`);
  }
  parts.sort();
  let hash = 0x811c9dc5;
  for (const part of parts) {
    for (let i = 0; i < part.length; i++) {
      hash ^= part.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    // A separator so "12:3" and "1:23" cannot hash the same.
    hash ^= 0x2c;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * The For You shuffle seed: the day, folded together with the list fingerprint. Same day and
 * same list give the same shelf; a new day gives a new one; a changed list gives a new one now.
 * @param {number} day
 * @param {number} fingerprint
 * @returns {number}
 */
export function shelfSeed(day, fingerprint = 0) {
  const d = Number(day) || 0;
  const f = Number(fingerprint) || 0;
  return (((d * 2654435761) >>> 0) ^ ((f * 40503) >>> 0)) >>> 0;
}

/** List titles per taste request. Fifty ids fit one AniList Page query comfortably. */
export const TASTE_CHUNK = 50;

/**
 * One AniList request for full comparison features (genres, ranked tags, format and studios) for
 * up to TASTE_CHUNK list titles. Aliased Media lookups let the whole list cost a few bounded
 * requests instead of one request per title.
 */
export function tasteBatchQuery(ids) {
  const list = (ids || []).map(Number).filter((id) => Number.isInteger(id) && id > 0);
  const parts = list.map((id, i) => `s${i}: Media(idMal: ${id}, type: ANIME) { idMal genres format tags { name rank isGeneralSpoiler isMediaSpoiler } studios { nodes { name isAnimationStudio } } }`);
  return `query { ${parts.join(" ")} }`;
}

/** Taste payload -> [{ id, genres }], skipping titles AniList does not know. */
export function tasteGenres(payload) {
  const data = payload?.data;
  if (!data || typeof data !== "object") return [];
  return Object.values(data)
    .filter((m) => m && Number.isInteger(Number(m.idMal)) && Number(m.idMal) > 0)
    .map((m) => ({ id: Number(m.idMal), genres: Array.isArray(m.genres) ? m.genres.filter(Boolean) : [],
      signals: { genres: Array.isArray(m.genres) ? m.genres : [], tags: Array.isArray(m.tags) ? m.tags : [], format: m.format, studios: m.studios } }));
}

/**
 * Whole-list taste profile: how strongly each genre is represented on the list, weighted by
 * how much the owner rated that title. The strongest genre is 1, everything else scales under it.
 * @param {number[]} seeds  Every list id that was looked up.
 * @param {Map<number, number>|null} weights  id -> rating weight (default 1).
 * @param {Map<number, string[]>} genresById
 * @returns {Map<string, number>}
 */
/**
 * Build the shelf from the list's *clusters* of genres, not from single genre labels. AniList
 * splits "cute" across Comedy, Slice of Life, Romance and Mahou Shoujo, so a per-genre cap can
 * still fill the row with cute shows; a per-cluster cap cannot.
 *
 * Each cluster gets a share of the shelf proportional to how much of the list it represents, the
 * best cards of each cluster are shuffled (so the order changes daily without losing quality),
 * and the row is filled one cluster at a time so no kind of anime can take it over.
 */
export function spreadByCluster(cards, profile, limit = 24, random = Math.random) {
  const list = (cards || []).filter(Boolean);
  if (!list.length) return [];
  const clusters = genreClusters(profile);
  if (!clusters.length) return shuffled(list, random).slice(0, limit);

  const map = profile instanceof Map ? profile : new Map(Object.entries(profile || {}));
  const buckets = clusters.map((cluster) => ({ ...cluster, queue: [] }));
  const owner = new Map();
  buckets.forEach((cluster, index) => {
    for (const genre of cluster.genres) owner.set(genre, index);
  });
  const loose = [];
  for (const card of list) {
    let target = -1;
    let best = 0;
    for (const genre of card.genres || []) {
      const index = owner.get(genre);
      if (index == null) continue;
      const weight = map.get(genre) || 0;
      if (weight > best) {
        best = weight;
        target = index;
      }
    }
    if (target >= 0) buckets[target].queue.push(card);
    else loose.push(card);
  }

  // Only clusters that actually have candidates vote on the split, otherwise a dry cluster's
  // share silently hands extra slots to whoever is left.
  const active = buckets.filter((bucket) => bucket.queue.length);
  const totalWeight = active.reduce((sum, bucket) => sum + bucket.weight, 0) || 1;
  for (const bucket of active) {
    const head = Math.min(bucket.queue.length, Math.max(3, Math.ceil(bucket.queue.length / 2)));
    bucket.queue = [...shuffled(bucket.queue.slice(0, head), random), ...bucket.queue.slice(head)];
    bucket.exact = (limit * bucket.weight) / totalWeight;
    bucket.share = Math.floor(bucket.exact);
    bucket.taken = 0;
  }
  // Largest-remainder shares: the row is split in proportion to the list, every kind of anime it
  // contains gets at least one card, and the shares always add up to exactly `limit`.
  let assigned = active.reduce((sum, bucket) => sum + bucket.share, 0);
  const byRemainder = [...active].sort((a, b) => (b.exact - Math.floor(b.exact)) - (a.exact - Math.floor(a.exact)));
  for (const bucket of byRemainder) {
    if (assigned >= limit) break;
    bucket.share += 1;
    assigned += 1;
  }
  for (const bucket of [...active].sort((a, b) => b.share - a.share)) {
    if (bucket.share > 0) continue;
    // Give a zero-share cluster one slot at the expense of the largest, so no kind is missing.
    const donor = active.find((other) => other.share >= 2 && other !== bucket);
    if (!donor) break;
    donor.share -= 1;
    bucket.share = 1;
  }

  // Which kind of anime leads the row changes with the day, so no cluster is always on top.
  const rotating = active.length ? active : buckets;
  const offset = rotating.length ? Math.floor(random() * rotating.length) : 0;

  const chosen = [];
  while (chosen.length < limit) {
    const open = rotating.filter((bucket) => bucket.queue.length && bucket.taken < bucket.share);
    if (!open.length) break;
    for (let step = 0; step < open.length; step += 1) {
      if (chosen.length >= limit) break;
      const bucket = open[(step + offset) % open.length];
      if (!bucket.queue.length || bucket.taken >= bucket.share) continue;
      chosen.push(bucket.queue.shift());
      bucket.taken += 1;
    }
  }
  // Anything left (clusters that ran dry, or cards outside the profile's genres) fills the gaps.
  if (chosen.length < limit) {
    for (const bucket of buckets) while (bucket.queue.length && chosen.length < limit) chosen.push(bucket.queue.shift());
  }
  if (chosen.length < limit) {
    for (const card of loose) {
      if (chosen.length >= limit) break;
      chosen.push(card);
    }
  }
  return chosen;
}

/**
 * The line under the "For You" heading: what the shelf was actually built from.
 * `profileCount` is how many rated titles the connected profile contributed as seeds — the shelf
 * is built from those too, even when nothing was imported.
 */
export function forYouSubtitle(manualList, profileCount = 0) {
  const items = Object.values(manualList || {});
  const imported = items.filter((item) => item && item.isImported === true);
  const saved = items.length - imported.length;
  const rated = Math.max(0, Number(profileCount) || 0);
  if (!items.length) {
    if (!rated) return "";
    return `Based on ${rated} ${rated === 1 ? "title" : "titles"} from your connected profile`;
  }
  if (imported.length) {
    const providers = new Set(imported.map((item) => item.importProvider || "anilist"));
    const provider = providers.size === 1
      ? (imported[0].importProvider === "mal" ? "MyAnimeList" : "AniList")
      : "";
    const origin = provider ? `your imported ${provider} list` : "your imported list";
    const count = `${imported.length} ${imported.length === 1 ? "title" : "titles"}`;
    return saved > 0
      ? `Based on ${origin} · ${count} · ${saved} saved here`
      : `Based on ${origin} · ${count}`;
  }
  if (saved > 0) {
    const savedLine = `the ${saved} ${saved === 1 ? "title" : "titles"} you saved`;
    return rated
      ? `Based on ${savedLine} · plus ${rated} from your profile`
      : `Based on ${savedLine}`;
  }
  return "";
}

export function buildTasteProfile(seeds, weights, genresById) {
  const totals = new Map();
  for (const raw of seeds || []) {
    const id = Number(raw);
    const genres = genresById?.get?.(id);
    if (!Array.isArray(genres) || !genres.length) continue;
    const weight = Math.max(0.1, Number(weights?.get?.(id) ?? 1) || 1);
    for (const genre of genres) totals.set(genre, (totals.get(genre) || 0) + weight);
  }
  const peak = Math.max(0, ...totals.values());
  if (!peak) return new Map();
  const profile = new Map([...totals].map(([genre, weight]) => [genre, weight / peak]));
  // Kept for genre clustering: which genres appear *together* on the list is what separates a
  // "cute comedy" cluster from a "horror" cluster.
  if (genresById) profile.byId = genresById;
  return profile;
}

/**
 * Group the list's genres into clusters by how often they appear on the same title. Comedy +
 * Slice of Life + Romance end up in one cluster, Horror + Mystery + Thriller in another, Sports +
 * Drama in a third — so the shelf can be balanced against *kinds* of anime rather than against
 * AniList's genre labels, which split "cute" across several of them.
 */
export function genreClusters(profile) {
  const map = profile instanceof Map ? profile : new Map(Object.entries(profile || {}));
  if (!map.size) return [];
  const byId = profile?.byId;
  const singles = [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([genre, weight]) => ({ genres: new Set([genre]), weight, label: genre }));
  if (!byId || !byId.size) return singles;

  const counts = new Map();
  const pair = new Map();
  for (const genres of byId.values()) {
    const unique = [...new Set(Array.isArray(genres) ? genres : [])].filter((genre) => map.has(genre));
    for (const genre of unique) counts.set(genre, (counts.get(genre) || 0) + 1);
    for (let i = 0; i < unique.length; i += 1) {
      for (let j = i + 1; j < unique.length; j += 1) {
        const [a, b] = unique[i] < unique[j] ? [unique[i], unique[j]] : [unique[j], unique[i]];
        const key = `${a}|${b}`;
        pair.set(key, (pair.get(key) || 0) + 1);
      }
    }
  }

  const parent = new Map([...map.keys()].map((genre) => [genre, genre]));
  const find = (genre) => {
    let node = genre;
    while (parent.get(node) !== node) {
      parent.set(node, parent.get(parent.get(node)));
      node = parent.get(node);
    }
    return node;
  };
  for (const [key, shared] of pair) {
    const [a, b] = key.split("|");
    const smaller = Math.min(counts.get(a) || 0, counts.get(b) || 0);
    // Genres that travel together on most titles belong to the same cluster.
    if (smaller && shared / smaller >= 0.5) {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent.set(ra, rb);
    }
  }

  const groups = new Map();
  for (const genre of map.keys()) {
    const root = find(genre);
    if (!groups.has(root)) groups.set(root, new Set());
    groups.get(root).add(genre);
  }

  // A cluster's weight is how *many titles* on the list belong to it — counted once per title, so
  // a show carrying Comedy + Slice of Life + Romance does not outvote three separate genres.
  const clusters = [...groups.values()].map((genres) => ({
    genres,
    titles: 0,
    weight: [...genres].reduce((sum, genre) => sum + (map.get(genre) || 0), 0),
    label: [...genres].sort((a, b) => (map.get(b) || 0) - (map.get(a) || 0))[0],
  }));
  const totalTitles = byId.size || 0;
  if (totalTitles) {
    for (const genres of byId.values()) {
      const hit = clusters.find((cluster) => (Array.isArray(genres) ? genres : []).some((genre) => cluster.genres.has(genre)));
      if (hit) hit.titles += 1;
    }
    for (const cluster of clusters) cluster.weight = (cluster.titles || 0) / totalTitles;
  }
  return clusters.sort((a, b) => b.weight - a.weight);
}

/** How much of a candidate's genre mix the profile already loves, 0..1. */
export function genreAffinity(card, profile) {
  const genres = card?.genres || [];
  if (!profile?.size || !genres.length) return 0;
  let sum = 0;
  for (const genre of genres) sum += profile.get(genre) || 0;
  return sum / genres.length;
}

/** The strongest few genres in a profile, used to look outside the recommendation graph. */
export function topGenres(profile, count = 3, minimum = 0.35) {
  if (!profile?.size) return [];
  return [...profile.entries()]
    .filter(([, weight]) => weight >= minimum)
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([genre]) => genre);
}

/**
 * Discovery query: the best-scoring anime in the genres the whole list already loves. This is
 * what finds titles no single one of your favourites is linked to, purely from the analysis.
 */
export function genreDiscoveryQuery(genres, perPage = 24, tags = []) {
  const list = (genres || [])
    .filter((genre) => typeof genre === "string" && genre.trim())
    .map((genre) => JSON.stringify(genre.trim()))
    .join(",");
  const tagList = (tags || [])
    .filter((tag) => typeof tag === "string" && tag.trim())
    .map((tag) => JSON.stringify(tag.trim()))
    .join(",");
  const tagFilter = tagList ? `, tag_in: [${tagList}]` : "";
  return `query { Page(perPage: ${perPage}) { media(genre_in: [${list}]${tagFilter}, type: ANIME, isAdult: false, sort: SCORE_DESC) { id idMal title { english romaji native } coverImage { extraLarge large } format seasonYear averageScore popularity genres tags { name rank isGeneralSpoiler isMediaSpoiler } studios { nodes { name isAnimationStudio } } isAdult countryOfOrigin } } }`;
}

/** Discovery payload -> cards (adult titles and MAL-less entries removed). */
export function discoveryCards(payload) {
  const media = payload?.data?.Page?.media;
  if (!Array.isArray(media)) return [];
  const cards = [];
  for (const item of media) {
    if (!item || !item.idMal || isExcludedAnime(item)) continue;
    const card = mapAniListAnime(item);
    if (card) cards.push(card);
  }
  return cards;
}

/**
 * Every MAL id the connected profile already lists, in any status — watching, completed,
 * planning, paused and dropped alike. For You must never hand back one of these.
 * @param {Array<object>} entries  account.entries from either provider
 * @returns {Set<string>}
 */
export function profileMediaIds(entries) {
  const ids = new Set();
  for (const entry of entries || []) {
    const idMal = Number(entry?.media?.idMal);
    if (Number.isInteger(idMal) && idMal > 0) ids.add(String(idMal));
  }
  return ids;
}

/** A title, reduced to the letters and digits that identify it. */
export function titleKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Everything the connected profile already holds, in every status: watching, completed, planning,
 * paused, dropped and rewatching all count the same — the shelf may not suggest a title the
 * profile has already decided about.
 *
 * Two id spaces, because AniList and MyAnimeList number the same show differently: a title saved
 * through one catalogue must not slip back in through the other. Normalised titles catch what the
 * numbers cannot — an entry AniList has no MAL mapping for, or a season that was renumbered.
 *
 * @param {Array<object>} entries  account.entries from either provider
 * @returns {{ ids: Set<string>, titles: Set<string> }}
 */
export function profileExclusion(entries) {
  const ids = new Set();
  const titles = new Set();
  for (const entry of Array.isArray(entries) ? entries : []) {
    const media = entry?.media;
    if (!media) continue;
    for (const raw of [media.idMal, media.id]) {
      const id = Number(raw);
      if (Number.isInteger(id) && id > 0) ids.add(String(id));
    }
    const title = media.title || {};
    for (const value of [title.english, title.romaji, title.native, typeof media.title === "string" ? media.title : ""]) {
      const key = titleKey(value);
      if (key) titles.add(key);
    }
  }
  return { ids, titles };
}

/** How many profile titles may seed the crawl. The rest still steer it through their genres. */
export const PROFILE_SEED_LIMIT = 40;

/**
 * The profile's own opinion, as seeds for the crawl.
 *
 * Rated 7-10 titles come first, strongest first: those are the ones a person would point at and
 * say "more like this". Unrated titles follow (a huge planning list still says something about
 * taste). Titles rated below 5, and anything dropped, never seed — asking for more of what was
 * abandoned is how a shelf turns into the same three shows forever.
 *
 * This is what makes For You reflect a connected profile even when imports are switched off: the
 * profile is already being read for what to exclude, so it can also be read for what to look for.
 *
 * @param {Array<object>} entries
 * @param {{limit?: number}} [options]
 * @returns {Array<{id: number, score: number, weight: number}>}
 */
export function profileSeeds(entries, { limit = PROFILE_SEED_LIMIT } = {}) {
  const rated = [];
  const unrated = [];
  for (const entry of Array.isArray(entries) ? entries : []) {
    const media = entry?.media;
    const idMal = Number(media?.idMal);
    if (!Number.isInteger(idMal) || idMal < 1) continue;
    if (media.isAdult) continue;
    if (String(entry?.status || "").toUpperCase() === "DROPPED") continue;
    const score = Number(entry?.score);
    if (Number.isFinite(score) && score > 0) {
      if (score < 5) continue; // disliked: a reason to avoid, never a reason to look for more
      if (score >= 7) rated.push({ id: idMal, score: Math.min(10, score) });
      continue; // 5-6 is neutral: it neither seeds nor is avoided
    }
    unrated.push({ id: idMal, score: 0 });
  }
  rated.sort((a, b) => b.score - a.score);
  return rated.concat(unrated).slice(0, Math.max(0, limit)).map((row) => ({
    ...row,
    // The same scale the shelf uses for an imported rating: a 7/10 votes at 0.4, a 10/10 at 0.95.
    // An unrated title still describes taste, but it never outranks one that was actually rated.
    weight: row.score >= 7 ? 0.4 + (0.55 * (row.score - 7)) / 3 : 0.35,
  }));
}

/** Negative profile examples: subtract the neighbourhood of titles the viewer explicitly rejected. */
export function profileNegativeSeeds(entries, { limit = 30 } = {}) {
  const rows = [];
  for (const entry of Array.isArray(entries) ? entries : []) {
    const media = entry?.media;
    const id = Number(media?.idMal);
    if (!Number.isInteger(id) || id < 1 || media?.isAdult) continue;
    const status = String(entry?.status || "").toUpperCase();
    const score = Number(entry?.score) || 0;
    let weight = 0;
    if (status === "DROPPED" && score < 7) weight = -0.8;
    else if (score > 0 && score < 5) weight = -0.6;
    if (weight) rows.push({ id, weight, updatedAt: Number(entry?.updatedAt) || 0 });
  }
  return rows
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight) || b.updatedAt - a.updatedAt)
    .slice(0, Math.max(0, limit))
    .map(({ id, weight }) => ({ id, weight }));
}

/**
 * Genres behind explicit negative feedback: dropped or rated below 5. A pause is not a dislike.
 *
 * A shelf built only from what someone loves keeps suggesting the thing they keep abandoning. This
 * is the other half of the taste profile — a map of how much to *subtract* from a candidate that
 * leans on those genres. Nothing is ever hidden for being in one of them; it just stops being
 * promoted for it.
 *
 * @param {Array<object>} entries
 * @returns {Map<string, number>} genre -> 0..1
 */
export function buildAvoidProfile(entries) {
  const totals = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    const media = entry?.media;
    if (!media) continue;
    const status = String(entry?.status || "").toUpperCase();
    const score = Number(entry?.score);
    let weight = 0;
    if (status === "DROPPED" && (!Number.isFinite(score) || score < 7)) weight = 1;
    else if (Number.isFinite(score) && score > 0 && score < 5) weight = 0.75;
    if (!weight) continue;
    for (const genre of Array.isArray(media.genres) ? media.genres : []) {
      if (typeof genre !== "string" || !genre) continue;
      totals.set(genre, (totals.get(genre) || 0) + weight);
    }
  }
  const peak = Math.max(0, ...totals.values());
  if (!peak) return new Map();
  return new Map([...totals].map(([genre, weight]) => [genre, weight / peak]));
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
    if (!media || !media.idMal || isExcludedAnime(media)) continue;
    if (node.rating != null && Number(node.rating) <= 0) continue;
    // AniList's community vote count is a stronger edge than a raw "appeared in this seed's top ten".
    cards.push({ ...mapAniListAnime(media), recommendationRating: Math.max(0, Number(node.rating) || 0) });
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
 * Merges per-seed card lists into a signed item-to-item ranking. Each candidate receives positive
 * contributions from liked seeds and negative contributions from explicitly disliked profile
 * titles. It then compares each candidate's weighted tags, genres, studios and format against the
 * entire list; a community recommendation link or popularity score cannot bypass the content-match
 * confidence gate.
 *
 * A candidate that leans on genres the profile has turned away from (`avoid`) is pushed back, so
 * "more of what you love" does not quietly become "more of what you keep dropping".
 *
 * Anything already on the list or on the profile is skipped — by MAL id, by AniList id and by
 * title, because the two catalogues do not always agree on the numbers.
 *
 * @param {Array<Array<object>>} perSeed  One card list per seed.
 * @param {Set<string>|Object} excluded  Ids already on the list or the profile.
 * @param {number} limit
 * @param {{weights?: number[]|Map<number, number>|null, profile?: Map<string, number>|null,
 *          avoid?: Map<string, number>|null, titles?: Set<string>|null, seedDetails?: Map,
 *          negativeDetails?: Map, negativeSeeds?: Array}} options
 *   `seedDetails` contains the analysed positive My List; `negativeDetails` contains explicit
 *   dropped/low-score examples. `profile`, `avoid` and `titles` are supplementary legacy signals.
 */
const GENERIC_TAGS = /^(male protagonist|female protagonist|primarily .+ cast|shounen|shoujo|seinen|josei|school|heterosexual)$/i;
function storyTags(media) {
  return new Map((media?.tags || []).filter(t => t?.name && !t.isGeneralSpoiler && !t.isMediaSpoiler && !GENERIC_TAGS.test(t.name) && (t.rank ?? 50) >= 40)
    .map(t => [t.name, (t.rank ?? 50) / 100]));
}

/** Build a weighted story-theme profile across every analysed title, not just the closest seed. */
export function buildStoryProfile(seedDetails, weights = null) {
  const totals = new Map();
  let totalWeight = 0;
  for (const [id, seed] of [...(seedDetails || [])].sort((a, b) => Number(a[0]) - Number(b[0]))) {
    const tags = storyTags(seed);
    if (!tags.size) continue;
    const weight = Math.max(0.1, Number(weights?.get?.(Number(id)) ?? 1) || 1);
    totalWeight += weight;
    for (const [tag, strength] of tags) totals.set(tag, (totals.get(tag) || 0) + strength * weight);
  }
  if (!totalWeight) return new Map();
  return new Map([...totals].map(([tag, strength]) => [tag, strength / totalWeight]));
}

/** The few specific story tags supported by multiple titles, used to find additional candidates. */
export function topTasteTags(seedDetails, weights = null, count = 4) {
  const totals = new Map();
  const support = new Map();
  let totalWeight = 0;
  for (const [id, media] of seedDetails || []) {
    const weight = Math.max(0.1, Number(weights?.get?.(Number(id)) ?? 1) || 1);
    const tags = storyTags(media);
    if (!tags.size) continue;
    totalWeight += weight;
    for (const [name, strength] of tags) {
      totals.set(name, (totals.get(name) || 0) + strength * weight);
      support.set(name, (support.get(name) || 0) + 1);
    }
  }
  const titleCount = seedDetails?.size || 0;
  const minimumTitles = titleCount >= 4 ? 2 : 1;
  return [...totals]
    .filter(([name]) => (support.get(name) || 0) >= minimumTitles)
    .sort((a, b) => (b[1] / (totalWeight || 1)) - (a[1] / (totalWeight || 1)))
    .slice(0, Math.max(0, count))
    .map(([name]) => name);
}

/** How much a candidate's story tags match themes recurring across the whole list. */
export function storyProfileAffinity(candidate, profile) {
  const tags = storyTags(candidate);
  if (!tags.size || !profile?.size) return 0;
  const total = [...tags.values()].reduce((sum, value) => sum + value, 0);
  if (!total) return 0;
  let match = 0;
  for (const [tag, strength] of tags) match += strength * (profile.get(tag) || 0);
  return match / total;
}

/** Compare story themes against each saved title, not a bag of broad genres. */
export function storyAffinity(candidate, seed) {
  const a = storyTags(candidate), b = storyTags(seed);
  const shared = [...a.keys()].filter(tag => b.has(tag));
  const intersection = shared.reduce((sum, tag) => sum + Math.min(a.get(tag), b.get(tag)), 0);
  const mass = [...a.values(), ...b.values()].reduce((sum, weight) => sum + weight, 0);
  const genresA = new Set(candidate?.genres || []), genresB = new Set(seed?.genres || []);
  const genreShared = [...genresA].filter(g => genresB.has(g)).length;
  const union = new Set([...genresA, ...genresB]).size;
  // One generic genre alone is not evidence of story resemblance.
  if (shared.length < 2 && !(shared.length >= 1 && genreShared >= 2)) return 0;
  return .8 * (mass ? 2 * intersection / mass : 0) + .2 * (union ? genreShared / union : 0);
}

const tasteFeatureKey = (kind, value) => `${kind}:${String(value || "").trim().toLocaleLowerCase().replace(/\s+/g, " ")}`;

/** Extract interpretable, non-spoiler signals; generic tags carry little personal information. */
export function tasteFeatureVector(media, inverseFrequency = new Map()) {
  const vector = new Map();
  const add = (kind, value, base) => {
    if (!value) return;
    const key = tasteFeatureKey(kind, value);
    const idf = inverseFrequency.get(key) ?? 1;
    vector.set(key, Math.max(vector.get(key) || 0, base * idf));
  };
  for (const genre of media?.genres || []) add("genre", genre, 0.55);
  for (const tag of media?.tags || []) {
    if (!tag?.name || tag.isGeneralSpoiler || tag.isMediaSpoiler || GENERIC_TAGS.test(tag.name) || (tag.rank ?? 50) < 40) continue;
    add("tag", tag.name, Math.max(0.35, Math.min(1, (tag.rank ?? 50) / 100)));
  }
  for (const studio of media?.studios?.nodes || []) {
    if (studio?.name && studio.isAnimationStudio !== false) add("studio", studio.name, 0.3);
  }
  if (media?.format && media.format !== "TV") add("format", media.format, 0.16);
  return vector;
}

const vectorNorm = (vector) => Math.sqrt([...vector.values()].reduce((sum, value) => sum + value * value, 0));
function cosineSimilarity(a, b) {
  if (!a?.size || !b?.size) return 0;
  let dot = 0;
  for (const [key, value] of a) dot += value * (b.get(key) || 0);
  const denom = vectorNorm(a) * vectorNorm(b);
  return denom ? Math.max(0, Math.min(1, dot / denom)) : 0;
}

/**
 * Learn a per-list model from every analysed title. Rare, high-rank, non-spoiler tags matter more
 * than catalogue-wide labels; each title is normalized before its rating weight is applied, so a
 * tag-heavy series cannot drown out the rest of My List.
 */
export function buildTasteModel(seedDetails, weights = null) {
  const rows = [...(seedDetails || [])].map(([id, media]) => ({ id: Number(id), media }));
  const documentFrequency = new Map();
  for (const { media } of rows) {
    for (const key of tasteFeatureVector(media).keys()) documentFrequency.set(key, (documentFrequency.get(key) || 0) + 1);
  }
  const count = Math.max(1, rows.length);
  const inverseFrequency = new Map([...documentFrequency].map(([key, frequency]) => [
    key,
    1 + Math.log((count + 1) / (frequency + 1)),
  ]));
  const profiles = [];
  const centroid = new Map();
  let totalWeight = 0;
  for (const { id, media } of rows) {
    const vector = tasteFeatureVector(media, inverseFrequency);
    const norm = vectorNorm(vector);
    if (!norm) continue;
    const unit = new Map([...vector].map(([key, value]) => [key, value / norm]));
    const weight = Math.max(0.1, Number(weights?.get?.(id) ?? 1) || 1);
    profiles.push({ id, unit, weight });
    totalWeight += weight;
    for (const [key, value] of unit) centroid.set(key, (centroid.get(key) || 0) + value * weight);
  }
  if (totalWeight) for (const [key, value] of centroid) centroid.set(key, value / totalWeight);
  return { inverseFrequency, profiles, centroid };
}

/** Compare one candidate with the whole list and its individual titles; return transparent 0..1 signals. */
export function compareToTaste(candidate, model) {
  if (!model?.profiles?.length) return { score: 0, profile: 0, nearest: 0, support: 0, evidence: false };
  const vector = tasteFeatureVector(candidate, model.inverseFrequency);
  if (!vector.size) return { score: 0, profile: 0, nearest: 0, support: 0, evidence: false };
  const profile = cosineSimilarity(vector, model.centroid);
  const matches = model.profiles.map(seed => {
    const shared = [...vector.keys()].filter(key => seed.unit.has(key));
    const sharedTags = shared.filter(key => key.startsWith("tag:")).length;
    const sharedGenres = shared.filter(key => key.startsWith("genre:")).length;
    const sharedStudios = shared.filter(key => key.startsWith("studio:")).length;
    return {
      similarity: cosineSimilarity(vector, seed.unit), weight: seed.weight,
      evidence: sharedTags > 0 || sharedGenres >= 2 || (sharedGenres > 0 && sharedStudios > 0),
    };
  });
  const ranked = matches.slice().sort((a, b) => b.similarity - a.similarity);
  const nearest = ranked[0]?.similarity || 0;
  const top = ranked.slice(0, 3);
  const topAverage = top.reduce((sum, match) => sum + match.similarity * match.weight, 0)
    / (top.reduce((sum, match) => sum + match.weight, 0) || 1);
  const allWeight = matches.reduce((sum, match) => sum + match.weight, 0) || 1;
  const support = matches.reduce((sum, match) => sum + (match.similarity >= 0.16 ? match.weight : 0), 0) / allWeight;
  const bestWeightShare = (ranked[0]?.weight || 0) / allWeight;
  const evidence = matches.some(match => match.evidence && match.similarity >= 0.08);
  return { score: 0.55 * profile + 0.3 * topAverage + 0.15 * support, profile, nearest, support, bestWeightShare, evidence };
}

export function rankCards(perSeed, excluded, limit = 24, options = {}) {
  const skip = excluded instanceof Set ? excluded : new Set(Object.keys(excluded || {}));
  const { weights = null, profile = null, avoid = null, titles = null, seedDetails = null, seedWeights = null } = options;
  const skipTitles = titles instanceof Set && titles.size ? titles : null;
  const tally = new Map();
  const lists = perSeed || [];
  const totalSourceWeight = lists.reduce((sum, _, index) => sum + Math.max(0.1, Number(weights?.[index]) || 1), 0) || 1;
  let seedIndex = 0;

  for (const cards of lists) {
    const weight = Math.max(0.1, Number(weights?.[seedIndex]) || 1);
    const candidates = cards || [];
    const sourceDetail = options.graphFallback && options.sourceIds ? seedDetails?.get(Number(options.sourceIds[seedIndex])) : null;
    const sourceModel = sourceDetail ? buildTasteModel(new Map([[0, sourceDetail]])) : null;
    const peakRecommendationRating = Math.max(0, ...candidates.map(card => Number(card?.recommendationRating ?? card?.recommendedBy) || 0));
    seedIndex += 1;
    const seenForSeed = new Set();
    for (const card of candidates) {
      if (!card || card.id == null) continue;
      // A recommendation edge is useful evidence, but do not let it override clearly
      // contradictory metadata. Missing metadata is different from a known mismatch.
      if (sourceModel?.profiles.length && tasteFeatureVector(card).size) {
        const comparison = compareToTaste(card, sourceModel);
        const sharedGenre = (card.genres || []).some(genre => (sourceDetail.genres || []).includes(genre));
        if (!comparison.evidence && !sharedGenre) continue;
      }
      const key = String(card.id);
      if (skip.has(key) || seenForSeed.has(key)) continue;
      // The same show carrying the other catalogue's number still counts as "already there".
      if (card.idAniList && skip.has(String(card.idAniList))) continue;
      if (skipTitles) {
        const headings = [card.title?.english, card.title?.romaji].map(titleKey).filter(Boolean);
        if (headings.some((heading) => skipTitles.has(heading))) continue;
      }
      seenForSeed.add(key);
      const rating = Number(card.recommendationRating ?? card.recommendedBy) || 0;
      const edgeQuality = peakRecommendationRating > 0 && rating > 0
        ? 0.5 + 0.5 * Math.log1p(rating) / Math.log1p(peakRecommendationRating)
        : 1;
      const contribution = weight * edgeQuality;
      const hit = tally.get(key);
      if (hit) { hit.votes += contribution; hit.sourceSupport += weight; }
      else tally.set(key, { votes: contribution, sourceSupport: weight, card });
    }
  }

  const entries = Array.from(tally.values());
  const peakVotes = entries.reduce((max, x) => Math.max(max, x.votes), 0) || 1;
  const rich = !!seedDetails?.size && [...seedDetails.values()].some(seed => storyTags(seed).size);
  const tasteModel = options.tasteModel || buildTasteModel(seedDetails, seedWeights);
  const negativeTasteModel = options.negativeTasteModel || buildTasteModel(options.negativeDetails || new Map());
  const hasTasteModel = tasteModel.profiles.length > 0;
  const storyProfile = options.storyProfile || (rich ? buildStoryProfile(seedDetails, seedWeights) : null);
  const allSeedWeight = seedDetails ? [...seedDetails.keys()].reduce((sum, id) => sum + Math.max(0.1, Number(seedWeights?.get?.(Number(id)) ?? 1) || 1), 0) : 0;
  const negativeEvidence = new Map();
  for (const signal of options.negativeSeeds || []) {
    const cards = signal?.cards || [];
    const maxRating = Math.max(0, ...cards.map(card => Number(card?.recommendationRating ?? card?.recommendedBy) || 0));
    for (const card of cards) {
      if (!card?.id) continue;
      const rating = Number(card.recommendationRating ?? card.recommendedBy) || 0;
      const strength = maxRating > 0 && rating > 0
        ? 0.5 + 0.5 * Math.log1p(rating) / Math.log1p(maxRating)
        : 1;
      negativeEvidence.set(String(card.id), (negativeEvidence.get(String(card.id)) || 0) + Math.abs(signal.weight || 0) * strength);
    }
  }
  const totalNegativeWeight = Math.max(0.1, (options.negativeSeeds || []).reduce((sum, signal) => sum + Math.abs(Number(signal?.weight) || 0), 0));

  const ranked = entries
    .map((entry) => {
      const matches = seedDetails ? [...seedDetails].sort((a, b) => Number(a[0]) - Number(b[0])).map(([id, seed]) => ({ id, fit: storyAffinity(entry.card, seed), weight: Math.max(0.1, Number(seedWeights?.get?.(Number(id)) ?? 1) || 1) })).filter(m => m.fit > 0).sort((a,b) => b.fit*b.weight-a.fit*a.weight) : [];
      const strongest = matches[0];
      const storyFit = strongest ? strongest.fit * (.7 + .3 * strongest.weight) : 0;
      const tasteMatch = compareToTaste(entry.card, tasteModel);
      const fit = hasTasteModel ? .7 * tasteMatch.score + .3 * storyFit : storyFit;
      const wholeListFit = storyProfileAffinity(entry.card, storyProfile);
      const genreFit = genreAffinity(entry.card, profile);
      const supportWeight = matches.reduce((sum, match) => sum + match.weight, 0);
      const support = allSeedWeight ? Math.min(1, supportWeight / allSeedWeight) : 0;
      const votes = entry.votes / peakVotes;
      const graphConsensus = Math.min(1, entry.sourceSupport / totalSourceWeight);
      const avoided = avoid && avoid.size ? genreAffinity(entry.card, avoid) : 0;
      const negativeGraphFit = Math.min(1, (negativeEvidence.get(String(entry.card.id)) || 0) / totalNegativeWeight);
      const negativeContentMatch = compareToTaste(entry.card, negativeTasteModel);
      const negativeContentFit = negativeContentMatch.evidence ? negativeContentMatch.score : 0;
      const negativeFit = Math.max(negativeGraphFit, negativeContentFit);
      const detailCount = seedDetails?.size || 0;
      const minimumSupport = detailCount <= 3 ? 0.25 : Math.min(0.2, 2 / detailCount);
      const corroborated = matches.length >= 2 && support >= minimumSupport;
      const smallListDirectMatch = detailCount > 0 && detailCount <= 3 && fit >= 0.7;
      const storyEvidence = tasteMatch.evidence
        || (fit >= 0.35 && (corroborated || (wholeListFit >= 0.15 && matches.length > 0) || smallListDirectMatch))
        || wholeListFit >= 0.15
        || (genreFit >= 0.7 && votes >= 0.75);
      return {
        ...entry,
        storyEvidence,
        negativeGraphFit,
        negativeContentFit,
        tasteMatch,
        score: hasTasteModel ? (
          .2 * votes + .08 * graphConsensus + .1 * fit + .3 * wholeListFit + .07 * genreFit + .08 * Number(storyEvidence) + .14 * support + .03 * ((entry.card.averageScore || 0) / 100) - .22 * avoided - .25 * negativeFit
        ) : Math.max(0,
          0.4 * votes
          + 0.45 * genreFit
          + 0.15 * Math.min(1, (entry.card.averageScore || 0) / 100)
          // Strong negative feedback should outweigh broad popularity and remove poor-fit titles.
          - 0.35 * avoided
          - 0.35 * negativeFit),
      };
    })
    .filter((entry) => options.graphFallback
      ? entry.score >= 0 && entry.negativeGraphFit < 0.75 && entry.negativeContentFit < 0.6
        && (!avoid?.size || genreAffinity(entry.card, avoid) < 0.65)
      : options.discoveryFallback
      ? hasTasteModel && entry.tasteMatch.evidence && entry.tasteMatch.score >= 0.08
        && entry.negativeGraphFit < 0.75 && entry.negativeContentFit < 0.6
        && (!avoid?.size || genreAffinity(entry.card, avoid) < 0.65)
      : hasTasteModel
      ? entry.score >= 0.16 && entry.tasteMatch.evidence && entry.tasteMatch.score >= 0.12
        && (entry.tasteMatch.support >= 0.15 || (entry.tasteMatch.nearest >= 0.55 && entry.tasteMatch.bestWeightShare >= 0.15))
      : profile?.size
        ? entry.score >= 0.3 && genreAffinity(entry.card, profile) >= 0.45
          && (!avoid || genreAffinity(entry.card, avoid) < 0.65)
        : entry.score >= 0)
    .sort((a, b) => b.score - a.score || b.votes - a.votes || (b.card.averageScore || 0) - (a.card.averageScore || 0));

  // The pool is kept genre-diverse on the way out: without this, a list that leans on one genre
  // fills the whole pool with it and the daily shuffle has nothing else to draw from.
  const genres = profile instanceof Map ? profile.size : 0;
  if (!genres) return ranked.slice(0, limit).map((x) => x.card);
  const perGenrePool = Math.max(4, Math.ceil(limit / Math.max(2, genres)) + 2);
  const kept = [];
  const deferred = [];
  const genreCount = new Map();
  for (const entry of ranked) {
    if (kept.length >= limit) {
      deferred.push(entry);
      continue;
    }
    const primary = (entry.card.genres || []).find((genre) => profile.has(genre));
    if (primary && (genreCount.get(primary) || 0) >= perGenrePool) {
      deferred.push(entry);
      continue;
    }
    if (primary) genreCount.set(primary, (genreCount.get(primary) || 0) + 1);
    kept.push(entry);
  }
  for (const entry of deferred) {
    if (kept.length >= limit) break;
    kept.push(entry);
  }
  return kept.map((x) => x.card);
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
 * Fetches comparison metadata for every supplied title and turns the positive subset into a taste profile.
 * Titles are cached (options.tasteCache); failed chunks leave entries unanalyzed, never treated as negative evidence.
 * Without a `taste` loader the profile is null and ranking falls back to plain vote counts.
 */
const LOOKUP_CONCURRENCY = 2;

/** Run network batches in small waves: overlap latency without flooding AniList's shared budget. */
async function runWaves(items, worker, shouldStop = () => false, concurrency = LOOKUP_CONCURRENCY) {
  const results = [];
  for (let i = 0; i < items.length; i += concurrency) {
    if (shouldStop()) break;
    const wave = items.slice(i, i + concurrency);
    results.push(...await Promise.all(wave.map((item, index) => worker(item, i + index))));
  }
  return results;
}

async function loadTasteProfile(seeds, loaders, options = {}) {
  if (typeof loaders.taste !== "function") return null;
  const cache = options.tasteCache || null;
  const genresById = new Map();
  const details = options.details;
  const missing = [];
  for (const id of seeds) {
    const hit = cache ? cache.get(id) : null;
    if (Array.isArray(hit)) genresById.set(id, hit);
    else if (hit?.genres) { genresById.set(id, hit.genres); details?.set(id, hit); }
    else missing.push(id);
  }

  const chunks = [];
  for (let i = 0; i < missing.length; i += TASTE_CHUNK) chunks.push(missing.slice(i, i + TASTE_CHUNK));
  await runWaves(chunks, async (ids) => {
    try {
      for (const item of tasteGenres(await loaders.taste(ids))) {
        genresById.set(item.id, item.genres);
        if (item.signals) details?.set(item.id, item.signals);
        if (cache) cache.set(item.id, item.signals || item.genres);
      }
      // Remember titles AniList has no genres for, so they are not asked about again.
      for (const id of ids) if (!genresById.has(id) && cache) cache.set(id, []);
    } catch {
      // Taste is a bonus: one bad chunk must not empty the shelf.
    }
  }, options.cancelled);

  return buildTasteProfile(options.profileSeeds || seeds, options.weights || null, genresById);
}

async function loadRecommendationEdges(edgeSeeds, loaders, cache, cancelled) {
  const perSeed = new Map();
  const missing = [];
  for (const id of edgeSeeds) {
    const hit = cache ? cache.get(id) : null;
    if (hit) perSeed.set(id, hit);
    else missing.push(id);
  }
  const chunks = [];
  for (let i = 0; i < missing.length; i += FOR_YOU_CHUNK) chunks.push(missing.slice(i, i + FOR_YOU_CHUNK));

  let error = null;
  let failures = 0;
  for (let i = 0; i < chunks.length;) {
    if (cancelled?.()) break;
    // If one request in a wave failed, probe the next chunk alone before opening concurrency again.
    const width = failures === 1 ? 1 : LOOKUP_CONCURRENCY;
    const batch = chunks.slice(i, i + width);
    i += batch.length;
    const wave = await Promise.all(batch.map(async (ids) => {
      try {
        const parts = splitBatch(await loaders.anilistBatch(ids), ids);
        parts.forEach((part, index) => {
          const cards = anilistCards(part);
          perSeed.set(ids[index], cards);
          if (cache) cache.set(ids[index], cards);
        });
        return { ok: true };
      } catch (e) {
        error ||= e;
        return { ok: false };
      }
    }));
    // Evaluate each wave in seed order so the existing consecutive-failure circuit breaker stays deterministic.
    for (const result of wave) {
      failures = result.ok ? 0 : failures + 1;
      if (failures >= 2) break;
    }
    if (failures >= 2) break;
  }
  return { perSeed, error };
}

/**
 * Loads For You from every seed (all saved and imported titles).
 *
 * 1. Fetches ranked tags, genres, studios and format for every positive list title, then builds a
 *    rarity-weighted, rating-weighted feature model; explicit dislikes are analysed separately.
 * 2. Collects recommendation neighbours from positive seeds and, when present, negative profile
 *    examples; community votes and seed ratings refine these edges.
 * 3. Compares each candidate to the whole-list model and its individual titles, suppressing weak
 *    or contradictory matches instead of filling the shelf with catalogue popularity.
 * 4. When a `random` source is given, rotates only among the resulting high-confidence pool.
 *
 * Titles already in the cache (loaders.cache) are not requested again. The rest go to AniList
 * in chunks of FOR_YOU_CHUNK; a failing chunk is skipped, not fatal, and two failures in a row
 * stop the crawl so a rate limit is not hammered. If AniList gives nothing usable, the
 * heaviest seeds are tried on Tenrai.
 * @param {number[]} seeds
 * @param {Set<string>|Object} excluded  MAL ids already on the list.
 * @param {{anilistBatch: (ids:number[])=>Promise<any>, tenrai: (id:number)=>Promise<any>, taste?: (ids:number[])=>Promise<any>, cache?: {get:(id:number)=>any[]|null, set:(id:number, cards:object[])=>void}}} loaders
 * @param {number} limit
 * @param {(() => number)|null} random  When given, the returned cards are shuffled with it.
 * @param {{weights?: Map<number, number>|null, tasteCache?: {get:(id:number)=>any[]|null, set:(id:number, values:string[])=>void}|null}} options
 * @returns {Promise<{cards: object[], source: "anilist"|"tenrai"|null, error: string}>}
 */
export async function loadForYou(seeds, excluded, loaders, limit = 24, random = null, options = {}) {
  if (!seeds || !seeds.length) return { cards: [], source: null, error: "" };
  // Sorted so the same set of seeds always makes the same requests.
  const ordered = [...new Set(seeds)].sort((a, b) => a - b);
  const cache = loaders.cache || null;
  const weights = options.weights || null;
  // A shuffled shelf is drawn from a wide pool, so it can walk through the list's genres without
  // the quality falling off a cliff.
  const pool = random ? Math.max(limit, limit * 3) : limit;
  const weightOf = (id) => Math.max(0.1, Number(weights?.get?.(id) ?? 1) || 1);
  // The daily hand is spread across the genres on the list, not just the strongest one.
  const finish = (cards) => {
    if (!random) return cards.slice(0, limit);
    if (!seedDetails.size || ![...seedDetails.values()].some(seed => storyTags(seed).size)) return spreadByCluster(cards, profile, limit, random);
    // Daily variety only among near-ranked matches; never shuffle broad fillers above them.
    return cards.map((card, index) => ({card, order: index + random() * 5})).sort((a,b) => a.order-b.order).slice(0,limit).map(x=>x.card);
  };

  if (options.cancelled?.()) return { cards: [], source: null, error: "" };
  const avoid = options.avoid instanceof Map && options.avoid.size ? options.avoid : null;
  const titles = options.titles instanceof Set && options.titles.size ? options.titles : null;
  // Edges are limited to the titles the owner rated highest, while the whole list still informs
  // genre and story analysis. Keep each upstream lane at two requests in flight.
  const edgeSeeds = ordered.length > FOR_YOU_EDGE_SEEDS
    ? seeds.slice().sort((a, b) => weightOf(b) - weightOf(a)).slice(0, FOR_YOU_EDGE_SEEDS).sort((a, b) => a - b)
    : ordered;
  const negativeSeeds = (options.negativeSeeds || []).filter(row => Number.isInteger(Number(row?.id)) && Number(row.weight) < 0).slice(0, 30);
  const negativeIds = negativeSeeds.map(row => Number(row.id)).filter(id => !edgeSeeds.includes(id));
  const requestedSeeds = [...new Set([...edgeSeeds, ...negativeIds])].sort((a, b) => a - b);
  const analysedIds = [...new Set([...ordered, ...negativeIds])];
  const allDetails = new Map();
  // Start edge collection alongside full-list positive and negative taste analysis.
  const tastePromise = loadTasteProfile(analysedIds, loaders, { ...options, details: allDetails, profileSeeds: ordered });
  const edgePromise = loadRecommendationEdges(requestedSeeds, loaders, cache, options.cancelled);
  const profile = await tastePromise;
  if (options.cancelled?.()) return { cards: [], source: null, error: "" };
  const seedDetails = new Map(ordered.filter(id => allDetails.has(id)).map(id => [id, allDetails.get(id)]));
  const negativeDetails = new Map(negativeIds.filter(id => allDetails.has(id)).map(id => [id, allDetails.get(id)]));
  // Use whatever metadata is available; recommendation edges still provide list-based
  // suggestions when individual titles cannot be looked up.
  const tasteModel = buildTasteModel(seedDetails, weights);

  // Titles that match the whole-list taste but sit outside any one favourite's graph.
  const discoveryGenres = topGenres(profile).filter((genre) => !avoid || (avoid.get(genre) || 0) < 0.5);
  const discoveryTags = topTasteTags(seedDetails, weights, 3);
  const discoveryPromise = typeof loaders.byGenre === "function" && discoveryGenres.length
    ? Promise.resolve().then(() => loaders.byGenre(discoveryGenres, discoveryTags)).then(discoveryCards).catch(() => [])
    : Promise.resolve([]);
  const [{ perSeed, error: anilistError }, discovery] = await Promise.all([edgePromise, discoveryPromise]);
  if (options.cancelled?.()) return { cards: [], source: null, error: "" };
  const storyProfile = buildStoryProfile(seedDetails, weights);
  const seedIds = edgeSeeds.filter((id) => perSeed.has(id));
  const lists = seedIds.map((id) => perSeed.get(id));
  const seedWeights = seedIds.map(weightOf);
  const negativeEvidence = negativeSeeds
    .filter(row => !edgeSeeds.includes(Number(row.id)) && perSeed.has(Number(row.id)))
    .map(row => ({ weight: Number(row.weight), cards: perSeed.get(Number(row.id)) }));
  if (discovery.length) {
    lists.push(discovery);
    seedWeights.push(0.6);
  }
  const fromAniList = rankCards(lists, excluded, pool, { weights: seedWeights, profile, avoid, titles, seedDetails, seedWeights: weights, storyProfile, negativeSeeds: negativeEvidence, negativeDetails, tasteModel });
  // Community recommendation edges are tied directly to saved titles. Use them as a
  // fallback when metadata is incomplete or the content gate is too restrictive; never
  // treat the generic discovery pool as an edge.
  const edgeFallback = rankCards(seedIds.map(id => perSeed.get(id)), excluded, pool, { weights: seedIds.map(weightOf), sourceIds: seedIds, profile, avoid, titles, seedDetails, seedWeights: weights, storyProfile, negativeSeeds: negativeEvidence, negativeDetails, tasteModel, graphFallback: true });
  // Discovery still needs specific content evidence; popularity or one broad genre is
  // not enough. This allows a close match to one niche favourite on a diverse list.
  const discoveryFallback = rankCards([discovery], excluded, pool, { profile, avoid, titles, seedDetails, seedWeights: weights, storyProfile, negativeSeeds: negativeEvidence, negativeDetails, tasteModel, discoveryFallback: true });
  const combinedAniList = [];
  const seen = new Set();
  for (const card of [...fromAniList, ...discoveryFallback, ...edgeFallback]) {
    if (!seen.has(card.id)) { seen.add(card.id); combinedAniList.push(card); }
  }
  if (combinedAniList.length) return { cards: finish(combinedAniList), source: "anilist", error: "" };

  if (options.cancelled?.()) return { cards: [], source: null, error: "" };
  // Heaviest seeds first: those are the titles the owner actually rated highest. The fallback
  // uses the list itself, since a failed AniList crawl leaves no cached cards to rank.
  const tenraiSeeds = ordered
    .slice()
    .sort((a, b) => weightOf(b) - weightOf(a))
    .slice(0, FOR_YOU_TENRAI_SEEDS);
  const tenraiResults = await Promise.allSettled(tenraiSeeds.map((id) => loaders.tenrai(id)));
  const tenraiIds = tenraiSeeds.filter((_, i) => tenraiResults[i].status === "fulfilled");
  const tenraiLists = tenraiResults
    .filter((r) => r.status === "fulfilled")
    .map((r) => tenrainCards(r.value));
  // Tenrai only returns titles and votes. Enrich its candidates with AniList features before
  // comparing them, otherwise its fallback would bypass the same-list relevance gate.
  const fallbackIds = [...new Set(tenraiLists.flatMap(cards => cards.map(card => Number(card.idMal)).filter(Boolean)))];
  const fallbackDetails = new Map();
  await loadTasteProfile(fallbackIds, loaders, { ...options, details: fallbackDetails, profileSeeds: [] });
  const enrichedTenraiLists = tenraiLists.map(cards => cards.map(card => {
    const detail = fallbackDetails.get(Number(card.idMal));
    return detail ? { ...card, ...detail } : card;
  }));
  const fromTenrai = rankCards(enrichedTenraiLists, excluded, pool, { weights: tenraiIds.map(weightOf), sourceIds: tenraiIds, profile, avoid, titles, seedDetails, seedWeights: weights, storyProfile, negativeSeeds: negativeEvidence, negativeDetails, tasteModel });
  if (fromTenrai.length) return { cards: finish(fromTenrai), source: "tenrai", error: "" };
  const tenraiFallback = rankCards(enrichedTenraiLists, excluded, pool, { weights: tenraiIds.map(weightOf), sourceIds: tenraiIds, profile, avoid, titles, seedDetails, seedWeights: weights, storyProfile, negativeSeeds: negativeEvidence, negativeDetails, tasteModel, graphFallback: true });
  if (tenraiFallback.length) return { cards: finish(tenraiFallback), source: "tenrai", error: "" };

  // Report an error only when every source failed.
  const allTenraiFailed = tenraiResults.every((r) => r.status === "rejected");
  const error = anilistError && allTenraiFailed
    ? (anilistError.message || "Could not load recommendations right now.")
    : "";
  return { cards: [], source: null, error: error || (seedDetails.size ? "No close matches are available right now. Your list is saved; try again when the catalogue has more recommendations." : "") };
}
