// src/forYou.js
// "For You" — the home shelf, and the reason this site exists. Everything here is built around
// one idea: read the owner's *whole* list, describe their taste as precisely as AniList allows,
// and only then go looking for titles.
//
// The pipeline, in order:
//
//   1. TASTE. Every saved, imported and connected-profile title is looked up (chunks of 50, three
//      requests in flight, cached for a month) for genres, tags (with rank), format, episode count
//      and year. Ratings weight the whole thing: a 10/10 counts far more than a 7/10, and a tag
//      carried by one title counts for less than one carried by many. The result is a profile of
//      genres, tags, typical length, era and format — not just "you like Action".
//   2. NEGATIVES. Titles the connected profile lists as dropped or on-hold, and that were never
//      saved here, teach the opposite: their genres are pushed down, and a candidate that
//      matches them strongly is thrown out.
//   3. CANDIDATES. The strongest-rated list titles supply AniList's recommendation edges, and one
//      discovery request asks for high-scoring titles inside the owner's top tags — that is what
//      finds things no single favourite links to.
//   4. DETAILS. The best 60 candidates get one more request for their tags, prequel/parent ids
//      and popularity; then the shelf itself is checked the same way, so what is finally shown
//      has been verified rather than assumed.
//   5. FACETS. A list with Death Note, Azumanga Daioh, One Outs and Petshop of Horrors is not one
//      taste, it is four. The list is clustered (IDF-weighted tag similarity) into up to five
//      segments, each with its own tag/genre/era profile, and each segment gets its own discovery
//      request — so horror fans get horror, sports fans get sports, and the biggest cluster can
//      never take the whole shelf.
//   6. FILTER + RANK. Adult titles, music videos, junk-quality entries, sequences of shows the
//      owner has never seen, near-matches of dropped titles and the far-above-your-median
//      mainstream tier are removed. Candidates are scored against the facet they belong to, then
//      the shelf is composed round robin across facets, with franchise and genre caps.
//   6b. PRESENT. The order is shuffled only inside small quality bands, once a day (or when the
//      list changes), so variety never costs quality and every facet appears near the front.
//   6. PRESENT. The order is shuffled only inside small quality bands, once a day (or the moment
//      the list changes), so a better title never loses its place to randomness.
//
// Pure helpers with the network loaders injected, so every step can be tested without a browser.
import { mapAniListAnime } from "./catalogue.js";
import { mapTenraiRecommendations } from "./recommendations.js";

// ---------------------------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------------------------

// Lean fields for the recommendation edges: enough to rank roughly, cheap enough to ask about
// forty seeds in one request. Tags and relations are fetched later, for the shortlist only.
const RECOMMENDATION_FIELDS = `recommendations(sort: RATING_DESC, perPage: 15) {
        nodes {
          mediaRecommendation {
            id
            idMal
            title { english romaji native }
            coverImage { large }
            format
            episodes
            seasonYear
            averageScore
            popularity
            genres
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
/**
 * Titles that supply recommendation edges. Every title on the list feeds the taste profile, but
 * edges are the expensive part (one lookup per title), so only the strongest-rated ones are
 * crawled; the rest still steer the ranking through their genres and tags.
 */
export const FOR_YOU_EDGE_SEEDS = 60;
/** Shortlist that gets the expensive second look (tags, prequels, popularity). */
export const FOR_YOU_CANDIDATES = 80;
/** List titles per taste request. Fifty aliased lookups fit one request comfortably. */
export const TASTE_CHUNK = 50;
// Titles read for the taste model per run (the tail of the weakest picks is dropped past this),
// and how many of those requests may be in flight at once.
export const TASTE_MAX = 900;
export const TASTE_CONCURRENCY = 3;

// Anything below this is treated as filler unless it is genuinely popular.
const QUALITY_FLOOR = 62;
const POPULARITY_FLOOR = 2000;
const OBSCURE_FLOOR = 700;
// A side format (OVA/ONA/special) needs this much popularity to reach a TV-shaped profile.
const SIDE_FORMAT_POPULARITY = 3000;
// A title this far above the list's own median popularity is a blockbuster; it survives only on
// a real match with what the list is actually about.
const MAINSTREAM_CUTOFF = 0.55;
// A candidate this close to the dropped/on-hold pile, with almost no taste overlap, is a no.
const NEGATIVE_VETO = 0.6;
const NEGATIVE_TOLERANCE = 0.15;
// Formats that are never what someone means by "anime to watch".
const DEAD_FORMATS = new Set(["MUSIC"]);

// ---------------------------------------------------------------------------------------------
// Deterministic randomness: same day + same list = same shelf, a change = a new shelf
// ---------------------------------------------------------------------------------------------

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
 * Shuffles inside small bands instead of across the whole list: the top four trade places among
 * themselves, then the next four, and so on. The shelf still looks different every day, but a
 * strong match is never pushed below a weak one by luck.
 */
export function bandShuffle(items, random = Math.random, band = 4) {
  const out = [];
  const size = Math.max(1, Math.floor(band) || 1);
  for (let i = 0; i < items.length; i += size) out.push(...shuffled(items.slice(i, i + size), random));
  return out;
}

/** Whole days since the epoch. For You is re-shuffled once per day from this number. */
export const dayNumber = (date = Date.now()) => Math.floor(date / 86400000);

/**
 * Deterministic PRNG (mulberry32) seeded by the day, so the same day always presents the
 * same hand and tomorrow brings a new one.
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
export function listFingerprint(list) {
  const parts = [];
  for (const key of Object.keys(list || {})) {
    const id = Number(key);
    if (!Number.isInteger(id) || id < 1) continue;
    const item = list[key];
    // Imported titles carry a rating, so a re-scored import reshuffles too.
    const rating = item && item.isImported ? Math.round((Number(item.importedScore) || 0) * 10) : 0;
    parts.push(`${id}:${rating}`);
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

// ---------------------------------------------------------------------------------------------
// Reading the list: genres, tags, length, era
// ---------------------------------------------------------------------------------------------

/**
 * One AniList request for the taste of up to TASTE_CHUNK list titles at once. Aliased Media
 * lookups are used rather than a Page filter: the whole list costs a couple of requests instead
 * of one per title. Tags are what make the profile precise — "Iyashikei" and "Time Skip" say far
 * more about taste than "Drama" does.
 */
export function tasteBatchQuery(ids) {
  const list = (ids || []).map(Number).filter((id) => Number.isInteger(id) && id > 0);
  const parts = list.map((id, i) => `s${i}: Media(idMal: ${id}, type: ANIME) {
    idMal
    genres
    tags { name rank }
    format
    episodes
    seasonYear
    popularity
  }`);
  return `query { ${parts.join(" ")} }`;
}

/** Taste payload -> [{ id, genres }]. Kept for callers that only want the genres. */
export function tasteGenres(payload) {
  return tasteInfo(payload).map(({ id, genres }) => ({ id, genres }));
}

/** Taste payload -> [{ id, genres, tags, format, episodes, seasonYear }], skipping unknowns. */
export function tasteInfo(payload) {
  const data = payload?.data;
  if (!data || typeof data !== "object") return [];
  const out = [];
  for (const media of Object.values(data)) {
    const idMal = Number(media?.idMal);
    if (!Number.isInteger(idMal) || idMal < 1) continue;
    out.push({
      id: idMal,
      genres: Array.isArray(media.genres) ? media.genres.filter(Boolean) : [],
      tags: Array.isArray(media.tags)
        ? media.tags
            .filter((tag) => tag && typeof tag.name === "string")
            .map((tag) => ({ name: tag.name, rank: Math.max(1, Math.min(100, Number(tag.rank) || 50)) }))
        : [],
      format: media.format || "",
      episodes: Number(media.episodes) || 0,
      seasonYear: Number(media.seasonYear) || 0,
      popularity: Number(media.popularity) || 0,
    });
  }
  return out;
}

const median = (values) => {
  const list = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (!list.length) return 0;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : Math.round((list[mid - 1] + list[mid]) / 2);
};

/**
 * Whole-list taste profile.
 *
 * Genres and tags are accumulated with the owner's rating as the weight; tags are additionally
 * scaled by how central AniList says the tag is to that title (rank/100), so a show that is
 * "Iyashikei 100" counts more than one that merely brushes against it. Everything is normalised
 * so the strongest genre/tag is 1.
 *
 * @param {number[]} seeds  Every list id that was looked up.
 * @param {Map<number, number>|null} weights  id -> rating weight (default 1).
 * @param {Map<number, string[]|object>} infoById  genres array (legacy) or full taste object.
 */
export function buildTasteProfile(seeds, weights, infoById) {
  const genres = new Map();
  const tags = new Map();
  const tagCounts = new Map();
  const formats = new Map();
  const lengths = [];
  const years = [];
  const popularities = [];
  let counted = 0;
  let tagged = 0;

  for (const raw of seeds || []) {
    const id = Number(raw);
    const info = infoById?.get?.(id);
    if (!info) continue;
    const genreList = Array.isArray(info) ? info : info.genres;
    if (!Array.isArray(genreList) || !genreList.length) continue;
    const weight = Math.max(0.1, Number(weights?.get?.(id) ?? 1) || 1);
    counted += 1;

    for (const genre of genreList) genres.set(genre, (genres.get(genre) || 0) + weight);

    if (!Array.isArray(info)) {
      if (Array.isArray(info.tags) && info.tags.length) tagged += 1;
      for (const tag of info.tags || []) {
        const share = weight * ((Number(tag.rank) || 50) / 100);
        tags.set(tag.name, (tags.get(tag.name) || 0) + share);
        tagCounts.set(tag.name, (tagCounts.get(tag.name) || 0) + 1);
      }
      if (info.format) formats.set(info.format, (formats.get(info.format) || 0) + weight);
      if (info.episodes > 0) lengths.push(info.episodes);
      if (info.seasonYear > 0) years.push(info.seasonYear);
      if (info.popularity > 0) popularities.push(info.popularity);
    }
  }

  const normalise = (map) => {
    const peak = Math.max(0, ...map.values());
    if (!peak) return new Map();
    return new Map([...map].map(([key, value]) => [key, value / peak]));
  };

  // Evidence scaling: a tag carried by a single title should not define taste. Three or more
  // titles carrying it count in full; one title counts for just over half.
  const scaledTags = new Map();
  for (const [name, value] of normalise(tags)) {
    const seen = tagCounts.get(name) || 1;
    scaledTags.set(name, value * (0.5 + 0.5 * Math.min(1, seen / 3)));
  }
  const weightedTags = normalise(scaledTags);

  return {
    genres: normalise(genres),
    tags: weightedTags,
    tagCounts,
    tagged,
    formats: normalise(formats),
    medianEpisodes: median(lengths),
    medianYear: median(years),
    medianPopularity: median(popularities),
    count: counted,
  };
}

/** A profile from any source, or null. Accepts the old Map-of-genres shape too. */
function normaliseProfile(profile) {
  if (!profile) return null;
  if (profile instanceof Map) {
    if (!profile.size) return null;
    return { genres: profile, tags: new Map(), formats: new Map(), medianEpisodes: 0, medianYear: 0, count: profile.size };
  }
  if (!profile.genres?.size && !profile.tags?.size) return null;
  return profile;
}

/** How much of a candidate's genre mix the profile already loves, 0..1. */
export function genreAffinity(card, profile) {
  const genres = card?.genres || [];
  const map = profile instanceof Map ? profile : profile?.genres;
  if (!map?.size || !genres.length) return 0;
  let sum = 0;
  for (const genre of genres) sum += map.get(genre) || 0;
  return sum / genres.length;
}

/**
 * Tag affinity: the precise half of the match. Each candidate tag contributes the profile's
 * weight for it, scaled by how central that tag is to the candidate, averaged over the tags we
 * used — so a title that is *really* an Iyashikei scores higher than one carrying the tag loosely.
 */
export function tagAffinity(card, profile) {
  const tags = card?.tagRanks || [];
  const map = profile?.tags;
  if (!map?.size || !tags.length) return 0;
  let sum = 0;
  let used = 0;
  for (const tag of tags) {
    const weight = map.get(tag.name);
    if (weight == null) continue;
    sum += weight * ((Number(tag.rank) || 50) / 100);
    used += 1;
  }
  if (!used) return 0;
  // Reward breadth a little: matching four of your top tags beats matching one.
  const breadth = Math.min(1, used / 4);
  return Math.min(1, (sum / used) * (0.6 + 0.4 * breadth));
}

/** Combined taste affinity: tags lead, genres confirm. 0..1. */
export function affinity(card, profile) {
  const normalised = normaliseProfile(profile);
  if (!normalised) return 0;
  const tag = tagAffinity(card, normalised);
  const genre = genreAffinity(card, normalised);
  // Without tags (older cached titles) the genre signal carries the whole weight.
  if (!normalised.tags?.size) return genre;
  return 0.58 * tag + 0.42 * genre;
}

/** How strongly a candidate matches genres the owner dropped or put on hold. 0..1. */
export function negativeAffinity(card, negative) {
  const map = negative?.genres;
  const genres = card?.genres || [];
  if (!map?.size || !genres.length) return 0;
  let sum = 0;
  for (const genre of genres) sum += map.get(genre) || 0;
  return sum / genres.length;
}

/** The strongest few genres in a profile, used to look outside the recommendation graph. */
export function topGenres(profile, count = 3, minimum = 0.35) {
  const map = profile instanceof Map ? profile : profile?.genres;
  if (!map?.size) return [];
  return [...map.entries()]
    .filter(([, weight]) => weight >= minimum)
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([genre]) => genre);
}

/**
 * The tags that *define* the list, as opposed to tags that merely appear in it. A defining tag has
 * to be both heavy (a big share of the rating-weighted tag mass) and widespread (carried by most
 * of the titles), so "Female Protagonist" in 60% of someone's list outranks a niche tag that one
 * favourite happens to have. These are what the shelf is steered by.
 */
export function signatureTags(profile, count = 4, { minWeight = 0.45, minCoverage = 0.34 } = {}) {
  const map = profile?.tags;
  if (!map?.size) return [];
  const tagged = Number(profile?.tagged) || 0;
  const counts = profile?.tagCounts;
  const scored = [];
  for (const [name, weight] of map) {
    const seen = counts?.get?.(name) || 0;
    const coverage = tagged > 0 ? seen / tagged : 0;
    // Three titles is the minimum evidence before a tag may steer the whole shelf.
    if (seen < 3 || coverage < minCoverage || weight < minWeight) continue;
    scored.push([name, weight * Math.sqrt(coverage)]);
  }
  return scored.sort((a, b) => b[1] - a[1]).slice(0, count).map(([name]) => name);
}

/**
 * How much of the candidate is the *defining* part of the list: the fraction of signature tags it
 * carries centrally (rank 50+). 0 when there are no signature tags, so small lists are unaffected.
 */
export function signatureMatch(card, profile) {
  const signature = profile?.signature;
  if (!signature?.length) return 0;
  const tags = card?.tagRanks || [];
  if (!tags.length) return 0;
  let hits = 0;
  for (const name of signature) {
    const found = tags.find((tag) => tag.name === name);
    if (found && (Number(found.rank) || 0) >= 50) hits += 1;
  }
  return hits / signature.length;
}

/**
 * Marks a profile with the tags that define it and how strongly they do. Kept as one helper so
 * the engine and the tests always agree on what "signature" means.
 */
export function steeredProfile(profile) {
  if (!profile) return profile;
  profile.signature = signatureTags(profile, 4);
  // How much of the list the strongest defining tag covers (0..1): the harder the list leans on
  // it, the harder a title that lacks it is pushed down.
  profile.signatureStrength = profile.signature.length && profile.tagged
    ? Math.min(1, (profile.tagCounts?.get?.(profile.signature[0]) || 0) / profile.tagged)
    : 0;
  return profile;
}

// ---------------------------------------------------------------------------------------------
// Taste segments: a real list is several tastes at once
// ---------------------------------------------------------------------------------------------
//
// A list with Death Note, Azumanga Daioh, One Outs and Petshop of Horrors is not one taste, it is
// five. Judging the whole list as a single profile always collapses onto its biggest cluster —
// which is exactly how a "watch everything" list ends up being shown nothing but moe. So the list
// is split into segments (clusters of titles that share tags), each segment keeps its own profile,
// and the shelf is built from all of them in turn.

/** Most facets of a list we will model. */
export const SEGMENT_LIMIT = 5;
/** A segment needs at least this many titles (or 6% of a big list) to earn shelf space. */
const SEGMENT_MIN_SIZE = 3;
const SEGMENT_MIN_SHARE = 0.06;
/** Tag overlap (of the smaller set) needed to belong to the same segment. */
const SEGMENT_OVERLAP = 0.34;

/** Tags that describe a title strongly enough to cluster on. */
function tagSet(info) {
  const out = new Set();
  for (const tag of info?.tags || []) {
    if (!tag?.name) continue;
    if ((Number(tag.rank) || 0) >= 30) out.add(tag.name);
  }
  return out;
}

/**
 * Cosine similarity between two tag vectors. Tags are IDF-weighted, so a distinctive tag
 * ("Baseball", "Gore", "Iyashikei") says far more about a cluster than a generic one
 * ("Comedy", "Female Protagonist") that half the list carries.
 */
function similarity(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const weight of a.values()) na += weight * weight;
  for (const weight of b.values()) nb += weight * weight;
  for (const [tag, weight] of a) {
    const other = b.get(tag);
    if (other) dot += weight * other;
  }
  if (!dot) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/** Tag vector for a title, IDF-weighted by how many titles on the list carry the tag. */
function vectorise(tags, documentFrequency, total) {
  const out = new Map();
  for (const tag of tags) {
    const df = documentFrequency.get(tag) || 1;
    out.set(tag, Math.log(1 + total / df));
  }
  return out;
}

/**
 * Split the list into taste segments. Greedy: the heaviest unassigned title seeds a segment, then
 * everything that shares enough of its tags joins it. Tiny segments are folded into the closest
 * big one, so a stray title cannot create a facet of its own.
 */
export function buildSegments(profile, weights = null) {
  const infoById = profile?.infoById;
  if (!infoById || typeof infoById.get !== "function") return [];
  const items = [];
  for (const [id, info] of infoById) {
    if (!info || Array.isArray(info)) continue;
    const tags = tagSet(info);
    if (tags.size < 2) continue;
    items.push({ id: Number(id), info, tags, weight: Math.max(0.1, Number(weights?.get?.(id) ?? 1) || 1) });
  }
  if (items.length < SEGMENT_MIN_SIZE * 2) return [];

  // How many titles carry each tag: the basis for saying which tags are distinctive.
  const documentFrequency = new Map();
  for (const item of items) for (const tag of item.tags) documentFrequency.set(tag, (documentFrequency.get(tag) || 0) + 1);
  for (const item of items) item.vector = vectorise(item.tags, documentFrequency, items.length);

  items.sort((a, b) => b.weight - a.weight || b.tags.size - a.tags.size);
  const groups = [];
  const centroidOf = (group) => {
    const sum = new Map();
    for (const member of group.items) for (const [tag, weight] of member.vector) sum.set(tag, (sum.get(tag) || 0) + weight);
    for (const [tag, value] of sum) sum.set(tag, value / group.items.length);
    return sum;
  };
  for (const item of items) {
    let best = null;
    let bestScore = 0;
    for (const group of groups) {
      const score = similarity(item.vector, group.centroid);
      if (score > bestScore) {
        bestScore = score;
        best = group;
      }
    }
    if (best && bestScore >= SEGMENT_OVERLAP) {
      best.items.push(item);
      best.centroid = centroidOf(best);
    } else {
      groups.push({ items: [item], centroid: new Map(item.vector) });
    }
  }

  const minimum = Math.max(SEGMENT_MIN_SIZE, Math.ceil(items.length * SEGMENT_MIN_SHARE));
  const big = groups.filter((group) => group.items.length >= minimum);
  const small = groups.filter((group) => group.items.length < minimum);
  if (!big.length) return [];
  for (const group of small) {
    let target = big[0];
    let bestScore = -1;
    for (const candidate of big) {
      const score = similarity(group.centroid, candidate.centroid);
      if (score > bestScore) {
        bestScore = score;
        target = candidate;
      }
    }
    target.items.push(...group.items);
  }
  for (const group of big) group.centroid = centroidOf(group);

  // Which facet does each tag belong to? A tag shared by every facet labels none of them.
  const tagOwners = new Map();
  for (const group of big) {
    for (const item of group.items) for (const tag of item.tags) tagOwners.set(tag, (tagOwners.get(tag) || 0) + 1);
  }

  const segments = big.map((group, index) => {
    const subset = new Map(group.items.map((item) => [item.id, item.info]));
    const ids = group.items.map((item) => item.id);
    const seg = buildTasteProfile(ids, weights, subset);
    seg.index = index;
    seg.ids = ids;
    seg.size = ids.length;
    seg.weightSum = group.items.reduce((sum, item) => sum + item.weight, 0);
    // The label is the facet's most *distinctive* tag: heavy inside the facet, rare outside it.
    let label = "";
    let labelScore = 0;
    for (const [tag, weight] of seg.tags) {
      const owners = tagOwners.get(tag) || 1;
      const score = weight / owners;
      if (score > labelScore) {
        labelScore = score;
        label = tag;
      }
    }
    seg.label = label || topGenres(seg, 1, 0.3)[0] || "";
    if (!seg.label) seg.label = topGenres(seg, 1, 0.2)[0] || "";
    return seg;
  });

  segments.sort((a, b) => b.weightSum - a.weightSum);
  segments.forEach((segment, index) => { segment.index = index; });
  return segments.slice(0, SEGMENT_LIMIT);
}

/** The segment a candidate belongs to: the one it matches best. */
export function bestSegment(card, segments) {
  if (!segments?.length) return null;
  let best = null;
  let bestFit = 0;
  for (const segment of segments) {
    const fit = affinity(card, segment);
    if (fit > bestFit) {
      bestFit = fit;
      best = segment;
    }
  }
  return best ? { segment: best, fit: bestFit } : null;
}

/** The strongest few tags in a profile — the precise version of topGenres. */
export function topTags(profile, count = 3, minimum = 0.45) {
  const map = profile?.tags;
  if (!map?.size) return [];
  return [...map.entries()]
    .filter(([, weight]) => weight >= minimum)
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([tag]) => tag);
}

// ---------------------------------------------------------------------------------------------
// Looking outside the recommendation graph
// ---------------------------------------------------------------------------------------------

const DISCOVERY_FIELDS = `id idMal title { english romaji native } coverImage { large } format episodes seasonYear averageScore popularity genres isAdult tags { name rank }`;

/**
 * Discovery for one *defining* tag. Sorted by favourites rather than score: the question is
 * "what do people who love this tag actually keep", not "what has the highest average rating".
 * `minimumTagRank: 75` keeps the tag central to the result instead of incidental.
 */
export function tagDiscoveryQuery(tag, perPage = 30) {
  const name = String(tag || "").trim();
  if (!name) return "";
  return `query { Page(perPage: ${perPage}) { media(tag_in: [${JSON.stringify(name)}], type: ANIME, isAdult: false, minimumTagRank: 75, sort: FAVOURITES_DESC) { ${DISCOVERY_FIELDS} } } }`;
}

/**
 * Discovery query: the best-scoring anime inside the tags the whole list loves. Tags are used
 * before genres because they are the sharp version of the same question; genres are the fallback
 * when a list is too small to produce a tag profile.
 */
export function discoveryQuery(profile, perPage = 30) {
  const tags = topTags(profile, 3, 0.4);
  const genres = topGenres(profile, 2, 0.35);
  if (tags.length) {
    const list = tags.map((tag) => JSON.stringify(tag)).join(",");
    return `query { Page(perPage: ${perPage}) { media(tag_in: [${list}], type: ANIME, isAdult: false, sort: SCORE_DESC, minimumTagRank: 60) { ${DISCOVERY_FIELDS} } } }`;
  }
  return genreDiscoveryQuery(genres, perPage);
}

/** Genre-only discovery, kept for the fallback path and for callers that pass genres directly. */
export function genreDiscoveryQuery(genres, perPage = 24) {
  const list = (genres || [])
    .filter((genre) => typeof genre === "string" && genre.trim())
    .map((genre) => JSON.stringify(genre.trim()))
    .join(",");
  if (!list) return "";
  return `query { Page(perPage: ${perPage}) { media(genre_in: [${list}], type: ANIME, isAdult: false, sort: SCORE_DESC) { ${DISCOVERY_FIELDS} } } }`;
}

/** Discovery payload -> cards (adult titles and MAL-less entries removed). */
export function discoveryCards(payload) {
  const media = payload?.data?.Page?.media;
  if (!Array.isArray(media)) return [];
  const cards = [];
  for (const item of media) {
    if (!item || item.isAdult || !item.idMal) continue;
    const card = mapAniListAnime(item);
    if (!card) continue;
    card.popularity = Number(item.popularity) || 0;
    card.tagRanks = Array.isArray(item.tags)
      ? item.tags.filter((t) => t && t.name).map((t) => ({ name: t.name, rank: Number(t.rank) || 50 }))
      : [];
    cards.push(card);
  }
  return cards;
}

// ---------------------------------------------------------------------------------------------
// The second look: tags, prequels and popularity for the shortlist
// ---------------------------------------------------------------------------------------------

/** One request for the details that decide the final order. */
export function candidateBatchQuery(ids) {
  const list = (ids || []).map(Number).filter((id) => Number.isInteger(id) && id > 0);
  const parts = list.map((id, i) => `c${i}: Media(idMal: ${id}, type: ANIME) {
    idMal
    popularity
    averageScore
    format
    episodes
    seasonYear
    tags { name rank }
    relations { edges { relationType node { idMal } } }
  }`);
  return `query { ${parts.join(" ")} }`;
}

/**
 * Candidate payload -> Map(idMal -> { tags, prequelIds, popularity, averageScore, format,
 * episodes, seasonYear }). Prequel ids include PARENT relations, because a movie or special
 * usually needs its series first.
 */
/** Titles per details request. AniList dislikes very large aliased queries. */
export const DETAIL_CHUNK = 25;

/**
 * Fetch tag/prequel/popularity details for candidate ids, merging into `into` when supplied.
 * Chunked so a shortlist of eighty never becomes one enormous query.
 */
async function loadCandidateDetails(ids, loaders, into = null) {
  const out = into || new Map();
  const list = [...new Set(ids.map(Number).filter((id) => Number.isInteger(id) && id > 0))];
  const missing = list.filter((id) => !out.has(id));
  if (!missing.length || typeof loaders.details !== "function") return out;
  for (let i = 0; i < missing.length; i += DETAIL_CHUNK) {
    const batch = missing.slice(i, i + DETAIL_CHUNK);
    try {
      for (const [id, info] of candidateInfo(await loaders.details(batch), batch)) out.set(id, info);
    } catch {
      // The shelf still works without the second look, just less precisely.
    }
  }
  return out;
}

export function candidateInfo(payload, ids = null) {
  const data = payload?.data;
  const out = new Map();
  if (!data || typeof data !== "object") return out;
  for (const media of Object.values(data)) {
    const id = Number(media?.idMal);
    if (!Number.isInteger(id) || id < 1) continue;
    if (ids && !ids.includes(id)) continue;
    const prequelIds = [];
    for (const edge of media.relations?.edges || []) {
      const type = String(edge?.relationType || "");
      if (type !== "PREQUEL" && type !== "PARENT") continue;
      const parent = Number(edge?.node?.idMal);
      if (Number.isInteger(parent) && parent > 0) prequelIds.push(parent);
    }
    out.set(id, {
      tags: Array.isArray(media.tags)
        ? media.tags.filter((t) => t && t.name).map((t) => ({ name: t.name, rank: Number(t.rank) || 50 }))
        : [],
      prequelIds,
      popularity: Number(media.popularity) || 0,
      averageScore: Number(media.averageScore) || 0,
      format: media.format || "",
      episodes: Number(media.episodes) || 0,
      seasonYear: Number(media.seasonYear) || 0,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Reading the profile for exclusions and seeds
// ---------------------------------------------------------------------------------------------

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

/**
 * The titles someone actively turned away from: dropped, and on-hold entries that were never
 * saved here. Their genres become the negative profile — suggestions that look like them are
 * demoted, and a candidate that is all-but-identical to them is removed.
 * @param {Array<object>} entries  account.entries from either provider
 * @param {Set<string>|Object} savedIds  My List ids, which always count as positive.
 * @returns {{genres: Map<string, number>, titles: string[]}}
 */
export function negativeProfile(entries, savedIds) {
  const skip = savedIds instanceof Set ? savedIds : new Set(Object.keys(savedIds || {}));
  const totals = new Map();
  const titles = [];
  for (const entry of entries || []) {
    const status = String(entry?.status || "").toUpperCase();
    if (status !== "DROPPED" && status !== "PAUSED" && status !== "ON_HOLD") continue;
    const idMal = Number(entry?.media?.idMal);
    if (!Number.isInteger(idMal) || idMal < 1) continue;
    if (skip.has(String(idMal))) continue; // A title they saved here is not a negative.
    const genres = Array.isArray(entry?.media?.genres) ? entry.media.genres.filter(Boolean) : [];
    if (!genres.length) continue;
    titles.push(String(entry.media?.title?.english || entry.media?.title?.romaji || idMal));
    for (const genre of genres) totals.set(genre, (totals.get(genre) || 0) + 1);
  }
  const peak = Math.max(0, ...totals.values());
  const genres = peak ? new Map([...totals].map(([genre, n]) => [genre, n / peak])) : new Map();
  return { genres, titles };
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

// ---------------------------------------------------------------------------------------------
// Candidates
// ---------------------------------------------------------------------------------------------

/** Attach the extra fields the ranking needs, without losing what the card renders. */
function decorate(media) {
  const card = mapAniListAnime(media);
  if (!card) return null;
  card.popularity = Number(media.popularity) || 0;
  card.episodes = Number(media.episodes) || card.episodes || 0;
  card.tagRanks = Array.isArray(media.tags)
    ? media.tags.filter((t) => t && t.name).map((t) => ({ name: t.name, rank: Number(t.rank) || 50 }))
    : [];
  return card;
}

/** AniList /api/anilist body -> title-page cards (adult-rated and MAL-less entries removed). */
export function anilistCards(payload) {
  const nodes = payload?.data?.Media?.recommendations?.nodes || [];
  const cards = [];
  for (const node of nodes) {
    const media = node?.mediaRecommendation;
    if (!media || media.isAdult || !media.idMal) continue;
    const card = decorate(media);
    if (card) cards.push(card);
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

// ---------------------------------------------------------------------------------------------
// Gates and scoring
// ---------------------------------------------------------------------------------------------

/** Is this title something a real person would put on a watchlist? */
export function passesQualityGate(card, info = null) {
  if (!card || card.id == null) return false;
  if (card.isAdult) return false;
  if (DEAD_FORMATS.has(String(card.format || "").toUpperCase())) return false;
  const score = Number(info?.averageScore || card.averageScore || 0);
  const popularity = Number(info?.popularity || card.popularity || 0);
  if (score && score < QUALITY_FLOOR && popularity < POPULARITY_FLOOR) return false;
  // Nobody streams a title only a few hundred people have scored, unless it is genuinely loved.
  if (popularity && popularity < OBSCURE_FLOOR && score && score < 74) return false;
  return true;
}

/**
 * Would this be a sequel/parent of something the owner has not seen? Recommending "Season 3" to
 * someone who has never watched Season 1 is the most common way a shelf feels wrong, so any
 * candidate whose prequel is missing from the list is removed.
 */
export function blockBySequel(card, info, listIds) {
  const prequels = info?.prequelIds || card?.prequelIds || [];
  if (!prequels.length) return false;
  const seen = listIds instanceof Set ? listIds : new Set(Object.keys(listIds || {}));
  // "Season 3" carries both Season 1 and Season 2 as prequels; one of them on the list is enough.
  return !prequels.some((id) => seen.has(String(id)));
}

/** Normalised 0..1 quality, ignoring the bottom of AniList's scale. */
const qualityOf = (score) => Math.max(0, Math.min(1, ((Number(score) || 0) - 55) / 35));
/** Normalised 0..1 popularity on a log scale: ~100k+ saturates. */
// Popularity saturates at ~20k: past "people have heard of it", being bigger earns nothing.
export const popularityOf = (value) => {
  const pop = Number(value) || 0;
  if (pop <= 0) return 0;
  return Math.max(0, Math.min(1, Math.log10(1 + pop) / Math.log10(1 + 20000)));
};

/** How well a candidate's length and era match the list's own habits, 0..1. */
// Explicit sequel wording, used only when the relations could not be fetched at all: a card we
// cannot verify is left off rather than risk offering "Season 2" of a show you never started.
const SEQUEL_TITLE = /\b(season\s*\d+|part\s*\d+|\d+(?:st|nd|rd|th)\s+season|final season|next season|movie\s*\d+|ova\s*\d+|\bii+\b|\biii\b)\b/i;

export function unverifiedSequel(card) {
  const title = String(card?.title?.english || card?.title?.romaji || card?.title || "");
  return SEQUEL_TITLE.test(title);
}

export function fitOf(card, info, profile) {
  const episodes = Number(info?.episodes || card?.episodes || 0);
  const medianEpisodes = Number(profile?.medianEpisodes || 0);
  let lengthFit = 0.5;
  if (episodes > 0 && medianEpisodes > 0) {
    const ratio = episodes / medianEpisodes;
    lengthFit = ratio <= 1 ? 1 : Math.max(0, 1 - Math.abs(Math.log(ratio)) / 2);
  }
  const year = Number(info?.seasonYear || card?.seasonYear || 0);
  const medianYear = Number(profile?.medianYear || 0);
  let eraFit = 0.5;
  if (year > 0 && medianYear > 0) eraFit = Math.max(0, 1 - Math.abs(year - medianYear) / 25);
  // Format fit: a TV viewer should mostly be offered TV, not a stray OVA.
  const format = String(card?.format || info?.format || "").toUpperCase();
  let formatFit = 0.5;
  if (format && profile?.formats?.size) formatFit = Math.max(0.1, Number(profile.formats.get(format)) || 0.1);
  return 0.45 * lengthFit + 0.3 * eraFit + 0.25 * formatFit;
}

/** Side formats: rarely what someone means by "what should I watch next". */
export const SIDE_FORMATS = new Set(["OVA", "ONA", "SPECIAL", "TV_SHORT", "MUSIC"]);
/**
 * How "mainstream" a title is *for this list*: how many times more watched it is than the median
 * title the owner actually likes. A shounen blockbuster is normal for a shounen list and mainstream
 * for an iyashikei list — this is what lets the shelf judge that.
 */
export function mainstreamness(card, info, profile) {
  const pop = Number(info?.popularity || card?.popularity || 0);
  if (!pop) return 0;
  const baseline = Math.max(Number(profile?.medianPopularity) || 0, 25000);
  const ratio = pop / baseline;
  if (ratio < 3) return 0;
  return Math.min(1, (ratio - 3) / 17); // 20x the list's median counts as fully mainstream
}

/** True when the profile is built mostly from TV series, so side content should be demoted. */
export function prefersTv(profile) {
  const tv = Number(profile?.formats?.get?.("TV")) || 0;
  return tv >= 0.6;
}

/** The text under a For You card that says why it is there. */
function reasonFor(card, source) {
  if (source?.seedTitle) return `Because you loved ${source.seedTitle}`;
  if (source?.tag) return `Because you love ${source.tag}`;
  if (source?.genre) return `More ${source.genre}`;
  if (source?.voted) return "Because it fits your list";
  return "";
}

/**
 * Merges per-seed card lists into one ranked, filtered, diversified list.
 *
 * @param {Array<Array<object>>} perSeed  One card list per seed.
 * @param {Set<string>|Object} excluded  MAL ids already on the list.
 * @param {number} limit
 * @param {object} options
 * @param {Array<number>|number[]} [options.weights]  Aligned with perSeed, or keyed by seed id.
 * @param {object|Map<string, number>|null} [options.profile]  From buildTasteProfile.
 * @param {object|null} [options.negative]  From negativeProfile.
 * @param {Map<number, object>|null} [options.details]  From candidateInfo, for the shortlist.
 * @param {Set<string>|Object} [options.listIds]  Ids already on the list (for the sequel guard).
 * @param {Array<number>} [options.seedIds]  Aligned with perSeed, used for the "because" line.
 * @param {Map<number, string>} [options.seedTitles]  Seed id -> title, for the "because" line.
 * @param {Array<{card: object, tag?: string, genre?: string}>} [options.discovery]  Extra cards.
 */
export function rankCards(perSeed, excluded, limit = 24, options = {}) {
  const skip = excluded instanceof Set ? excluded : new Set(Object.keys(excluded || {}));
  const {
    weights = null, profile = null, negative = null, details = null, listIds = null,
    seedIds = null, seedTitles = null, seedGenres = null, discovery = [], allowMainstream = false,
    segments = null,
  } = options;
  const normalised = normaliseProfile(profile);
  const facets = Array.isArray(segments) ? segments.filter(Boolean) : [];
  const tvViewer = prefersTv(normalised);
  const tally = new Map();
  let seedIndex = 0;

  const previous = (index) => (seedIds && seedIds[index] != null ? Number(seedIds[index]) : null);

  for (const cards of perSeed || []) {
    const seedId = previous(seedIndex);
    const weight = Math.max(0.1, Number(weights?.[seedIndex] ?? (seedId != null ? weights?.get?.(seedId) : 1)) || 1);
    seedIndex += 1;
    const seenForSeed = new Set();
    for (const card of cards || []) {
      if (!card || card.id == null) continue;
      const key = String(card.id);
      if (skip.has(key) || seenForSeed.has(key)) continue;
      seenForSeed.add(key);
      const hit = tally.get(key);
      if (hit) {
        hit.votes += weight;
        if (seedId != null) hit.sources.push({ seedId, weight });
      } else {
        tally.set(key, { votes: weight, card, sources: seedId != null ? [{ seedId, weight }] : [] });
      }
    }
  }

  for (const extra of discovery || []) {
    const card = extra?.card;
    if (!card || card.id == null) continue;
    const key = String(card.id);
    if (skip.has(key)) continue;
    const hit = tally.get(key);
    // Discovery is a weak vote: it widens the pool without outvoting a real favourite.
    if (hit) hit.votes += 0.6;
    else tally.set(key, { votes: 0.6, card, sources: [], discovery: extra });
  }

  const peakVotes = Math.max(0, ...[...tally.values()].map((x) => x.votes)) || 1;

  const ranked = [...tally.values()]
    .map((entry) => {
      const detail = details?.get?.(Number(entry.card.id)) || null;
      // The shortlist details are authoritative when we have them.
      if (detail) {
        entry.card.tagRanks = detail.tags.length ? detail.tags : entry.card.tagRanks;
        entry.card.popularity = detail.popularity || entry.card.popularity;
        if (detail.averageScore) entry.card.averageScore = detail.averageScore;
        if (detail.episodes) entry.card.episodes = detail.episodes;
        if (detail.seasonYear) entry.card.seasonYear = detail.seasonYear;
        if (detail.format) entry.card.format = detail.format;
      }
      // Which facet of the list does this title belong to? The best-matching segment decides, so a
      // horror title is judged against the horror part of the list, not against the average of it.
      const match = facets.length ? bestSegment(entry.card, facets) : null;
      const segment = match?.segment || null;
      const taste = segment ? Math.max(match.fit, affinity(entry.card, normalised) * 0.5) : affinity(entry.card, normalised);
      const context = segment || normalised;
      const votes = entry.votes / peakVotes;
      const quality = qualityOf(entry.card.averageScore);
      const popularity = popularityOf(entry.card.popularity);
      const fit = fitOf(entry.card, detail, context);
      const negativeMatch = negativeAffinity(entry.card, negative);
      const mainstream = mainstreamness(entry.card, detail, context);
      const score = 0.5 * taste
        + 0.18 * votes
        + 0.13 * quality
        + 0.05 * popularity
        + 0.08 * fit
        + (normalised ? 0 : 0.06 * votes)
        - 0.3 * negativeMatch
        - 0.18 * mainstream;
      return {
        ...entry, detail, score, taste, mainstream, negativeMatch, votesNorm: votes,
        segmentIndex: segment ? segment.index : -1,
        segmentLabel: segment?.label || "",
      };
    })
    .filter((entry) => passesQualityGate(entry.card, entry.detail))
    .filter((entry) => {
      if (!tvViewer) return true;
      const format = String(entry.card.format || "").toUpperCase();
      if (!SIDE_FORMATS.has(format)) return true;
      // A TV-shaped profile still gets a side entry if it is genuinely well known.
      const popularity = Number(entry.card.popularity || entry.detail?.popularity || 0);
      return popularity >= SIDE_FORMAT_POPULARITY;
    })
    .filter((entry) => !(listIds && blockBySequel(entry.card, entry.detail, listIds)))
    .filter((entry) => !(entry.negativeMatch >= NEGATIVE_VETO && entry.taste <= NEGATIVE_TOLERANCE))
    // The one-in-everyone-already-watched tier is removed outright unless it genuinely matches the
    // part of the list it would be recommended for.
    .filter((entry) => allowMainstream
      || !(entry.mainstream >= MAINSTREAM_CUTOFF && entry.taste < 0.55))
    .sort((a, b) => b.score - a.score
      || b.votesNorm - a.votesNorm
      || (b.card.averageScore || 0) - (a.card.averageScore || 0));

  // ---- Compose the shelf from every facet in turn -------------------------------------------
  // Round robin, one title per segment per round: the biggest cluster cannot claim the whole row,
  // and a small-but-real part of the list (sports, horror, whatever it is) still gets its cards.
  const buckets = new Map();
  for (const entry of ranked) {
    const key = entry.segmentIndex;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(entry);
  }
  for (const bucket of buckets.values()) bucket.sort((a, b) => b.score - a.score);
  const order = [...buckets.keys()].sort((a, b) => (buckets.get(b)[0]?.score ?? 0) - (buckets.get(a)[0]?.score ?? 0));
  const cursors = new Map(order.map((key) => [key, 0]));

  const chosen = [];
  const picked = new Set();
  const franchiseCount = new Map();
  const genreCount = new Map();
  const segmentCount = new Map();
  const genreCap = Math.max(3, Math.ceil(limit / 4));
  const perSegmentCap = Math.max(2, Math.ceil(limit / Math.max(1, order.length)) + 1);

  const takeFrom = (key, { franchiseMax = 2, genreLimit = genreCap, segmentLimit = Infinity } = {}) => {
    const bucket = buckets.get(key);
    if (!bucket) return null;
    const cursor = cursors.get(key);
    for (let i = cursor; i < bucket.length; i += 1) {
      const entry = bucket[i];
      if (picked.has(entry)) continue;
      const franchise = franchiseKey(entry.card, entry.detail);
      if ((franchiseCount.get(franchise) || 0) >= franchiseMax) continue;
      const primary = primaryGenre(entry.card);
      if (primary && (genreCount.get(primary) || 0) >= genreLimit) continue;
      if ((segmentCount.get(key) || 0) >= segmentLimit) return null;
      // Commit.
      cursors.set(key, i + 1);
      picked.add(entry);
      franchiseCount.set(franchise, (franchiseCount.get(franchise) || 0) + 1);
      if (primary) genreCount.set(primary, (genreCount.get(primary) || 0) + 1);
      segmentCount.set(key, (segmentCount.get(key) || 0) + 1);
      return entry;
    }
    cursors.set(key, bucket.length);
    return null;
  };

  if (order.length > 1) {
    while (chosen.length < limit) {
      let placed = 0;
      for (const key of order) {
        if (chosen.length >= limit) break;
        const entry = takeFrom(key, { segmentLimit: perSegmentCap });
        if (entry) {
          chosen.push(entry);
          placed += 1;
        }
      }
      if (!placed) break;
    }
  }
  // Whatever is left (single cluster, or a facet that ran dry) is filled in plain score order.
  for (const entry of ranked) {
    if (chosen.length >= limit) break;
    if (picked.has(entry)) continue;
    const franchise = franchiseKey(entry.card, entry.detail);
    if ((franchiseCount.get(franchise) || 0) >= 2) continue;
    const primary = primaryGenre(entry.card);
    if (primary && (genreCount.get(primary) || 0) >= genreCap) continue;
    picked.add(entry);
    franchiseCount.set(franchise, (franchiseCount.get(franchise) || 0) + 1);
    if (primary) genreCount.set(primary, (genreCount.get(primary) || 0) + 1);
    chosen.push(entry);
  }
  // Last resort: widen the caps rather than hand back a short row.
  if (chosen.length < limit) {
    for (const entry of ranked) {
      if (chosen.length >= limit) break;
      if (picked.has(entry)) continue;
      picked.add(entry);
      chosen.push(entry);
    }
  }

  return chosen.map((entry) => {
    const strongest = entry.sources.slice().sort((a, b) => b.weight - a.weight)[0];
    const facetIds = entry.segmentIndex >= 0 ? new Set(facets[entry.segmentIndex]?.ids || []) : null;
    // Which favourite does this actually resemble? Same facet first, then the closest genres —
    // "because you loved One Outs" is a reason, "because you loved Corpse Party" is noise.
    let seedId = strongest?.seedId;
    let reasonScore = 0;
    if (seedGenres && entry.sources.length) {
      seedId = null;
      const cardGenres = entry.card.genres || [];
      for (const source of entry.sources) {
        const genres = seedGenres.get?.(source.seedId) || [];
        const overlap = genres.filter((genre) => cardGenres.includes(genre)).length;
        const inFacet = facetIds?.has(Number(source.seedId)) ? 1 : 0;
        const score = overlap * 2 + inFacet + Math.min(1, source.weight) * 0.5;
        if (score > reasonScore) {
          reasonScore = score;
          seedId = source.seedId;
        }
      }
      if (reasonScore < 2) seedId = null; // nothing in common: do not invent an ancestor
    }
    const seedTitle = seedId != null ? seedTitles?.get?.(seedId) : null;
    const genre = entry.discovery?.genre || primaryGenre(entry.card) || null;
    // The most useful reason names the facet of the list this title belongs to ("More horror"),
    // which is honest about why it is on the shelf.
    const label = entry.segmentLabel || "";
    const carries = label && (entry.card.tagRanks || [])
      .some((tag) => tag.name === label && (Number(tag.rank) || 0) >= 50);
    const tag = carries ? label : entry.discovery?.tag || null;
    const why = reasonFor(entry.card, { seedTitle: tag ? "" : seedTitle, tag, genre, voted: entry.sources.length > 0 });
    return why ? { ...entry.card, why } : entry.card;
  });
}

/**
 * A franchise key, so "Kaguya-sama", "Kaguya-sama: Love is War" and "Kaguya-sama Movie" all count
 * as one series. Subtitles after a colon or dash are dropped, as are season/part/movie suffixes;
 * a known prequel chain is the most reliable key of all.
 */
export function franchiseKey(card, info = null) {
  const prequel = info?.prequelIds?.[0];
  if (prequel) return `p${prequel}`;
  const raw = String(card?.title?.english || card?.title?.romaji || card?.title || "");
  const root = raw
    .split(/\s*[:–—-]\s*/)[0]
    .toLowerCase()
    .replace(/\b(season|part|cour|final|movie|the movie|ova|ona)\b.*$/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return root.split(" ").slice(0, 3).join(" ") || raw.toLowerCase();
}

/** The genre that best describes a card, used for the genre cap. */
function primaryGenre(card) {
  const genres = card?.genres || [];
  return genres.length ? genres[0] : "";
}

/** Convenience for AniList payloads only (kept for callers and tests). */
export function rankForYou(payloads, excluded, limit = 24, options = {}) {
  return rankCards((payloads || []).map(anilistCards), excluded, limit, options);
}

// ---------------------------------------------------------------------------------------------
// Caching
// ---------------------------------------------------------------------------------------------

/**
 * Per-title cache of AniList data, so a title is only fetched again after it expires.
 * `storage` is anything with getItem/setItem (localStorage in the app). Failures are ignored.
 */
export function createRecCache(storage, { ttlMs = 7 * 24 * 3600 * 1000, now = Date.now, prefix = "ct-foryou-v3-" } = {}) {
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
 * Fetches the taste of every title on the list and turns it into a profile.
 * Titles are cached (options.tasteCache) so nothing is looked up twice; a failing chunk simply
 * leaves its titles out of the profile instead of taking the whole shelf down.
 */
async function loadTasteProfile(allSeeds, loaders, options = {}) {
  if (typeof loaders.taste !== "function") return null;
  const cache = options.tasteCache || null;
  const weights = options.weights || null;
  // A very large profile is still read, but the tail of the weakest-rated titles is left off
  // first, so the request count stays bounded (and everything is cached for a month anyway).
  let seeds = allSeeds;
  if (seeds.length > TASTE_MAX) {
    const weightOf = (id) => Number(weights?.get?.(id) ?? 1) || 1;
    seeds = seeds
      .slice()
      .sort((a, b) => (weightOf(b) - weightOf(a)) || (a - b))
      .slice(0, TASTE_MAX)
      .sort((a, b) => a - b);
  }
  const infoById = new Map();
  const missing = [];
  for (const id of seeds) {
    const hit = cache ? cache.get(id) : null;
    if (hit && typeof hit === "object") infoById.set(id, hit);
    else missing.push(id);
  }

  const chunks = [];
  for (let i = 0; i < missing.length; i += TASTE_CHUNK) chunks.push(missing.slice(i, i + TASTE_CHUNK));
  // Three requests in flight: a 400-title first run takes seconds, not a minute, without
  // hammering the proxy hard enough to be rate-limited.
  let cursor = 0;
  const drain = async () => {
    while (cursor < chunks.length) {
      const ids = chunks[cursor++];
      try {
        for (const item of tasteInfo(await loaders.taste(ids))) {
          infoById.set(item.id, item);
          if (cache) cache.set(item.id, item);
        }
        // Remember titles AniList has nothing for, so they are not asked about again.
        for (const id of ids) if (!infoById.has(id) && cache) cache.set(id, { id, genres: [], tags: [], format: "", episodes: 0, seasonYear: 0 });
      } catch {
        // Taste is the heart of this feature, but one bad chunk must not empty the shelf.
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(TASTE_CONCURRENCY, Math.max(1, chunks.length)) }, drain));

  const profile = buildTasteProfile(seeds, weights, infoById);
  profile.infoById = infoById;
  profile.scanned = seeds.length;
  profile.requested = allSeeds.length;
  steeredProfile(profile);
  return profile;
}

// ---------------------------------------------------------------------------------------------
// The whole thing
// ---------------------------------------------------------------------------------------------

/**
 * Loads For You from every seed (all saved and imported titles).
 *
 * @param {number[]} seeds
 * @param {Set<string>|Object} excluded  MAL ids already on the list or the connected profile.
 * @param {object} loaders  anilistBatch, taste, tenrai, discovery, cache
 * @param {number} limit
 * @param {(() => number)|null} random  When given, the shelf is shuffled inside quality bands.
 * @param {object} options  weights, tasteCache, negative, listIds, seedTitles
 * @returns {Promise<{cards: object[], source: string|null, error: string, analysis: object}>}
 */
export async function loadForYou(seeds, excluded, loaders, limit = 24, random = null, options = {}) {
  const empty = { cards: [], source: null, error: "", analysis: { titles: 0, genres: 0, tags: 0, dropped: 0 } };
  if (!seeds || !seeds.length) return empty;
  // Sorted so the same set of seeds always makes the same requests.
  const ordered = seeds.slice().sort((a, b) => a - b);
  const cache = loaders.cache || null;
  const weights = options.weights || null;
  const weightOf = (id) => Math.max(0.1, Number(weights?.get?.(id) ?? 1) || 1);
  // The taste model reads the whole connected profile — every status except dropped/on-hold,
  // not only the titles that were imported into My List. Edges still come from `seeds`.
  const tasteSeeds = Array.isArray(options.tasteSeeds) && options.tasteSeeds.length
    ? [...new Set(options.tasteSeeds.map(Number).filter((id) => Number.isInteger(id) && id > 0))].sort((a, b) => a - b)
    : ordered;
  const profile = await loadTasteProfile(tasteSeeds, loaders, options);
  // The list is not one taste: split it into facets so no single cluster can own the shelf.
  const segments = profile ? buildSegments(profile, weights) : [];
  const negative = options.negative || null;
  const listIds = options.listIds instanceof Set
    ? options.listIds
    : new Set(Object.keys(options.listIds || {}).concat(ordered.map(String)));

  // 1. Discovery from the profile itself: titles in the owner's strongest tags that none of
  //    their favourites points at. One request, skipped when the profile is empty.
  const discovery = [];
  if (profile && typeof loaders.discovery === "function") {
    const topGenre = topGenres(profile, 1, 0.35)[0] || "";
    // One request per facet of the list: the two tags that facet is built on, sorted by what its
    // own fans favourite. A list of horror + sports + moe comedy therefore gets horror, sports and
    // moe results, instead of thirty variations of whichever cluster happens to be biggest.
    const queries = [];
    const seenQueries = new Set();
    for (const segment of segments.slice(0, 4)) {
      const tags = topTags(segment, 2, 0.3);
      const query = tags.length
        ? `query { Page(perPage: 24) { media(tag_in: [${tags.map((tag) => JSON.stringify(tag)).join(",")}], type: ANIME, isAdult: false, minimumTagRank: 65, sort: FAVOURITES_DESC) { ${DISCOVERY_FIELDS} } } }`
        : genreDiscoveryQuery(topGenres(segment, 2, 0.3), 24);
      if (!query || seenQueries.has(query)) continue;
      seenQueries.add(query);
      queries.push({ query, tag: segment.label || tags[0] || "", genre: tags.length ? "" : topGenre });
    }
    if (!queries.length) {
      const tags = topTags(profile, 3, 0.4);
      queries.push({ query: tags.length ? discoveryQuery(profile) : "", tag: tags[0] || "", genre: tags.length ? "" : topGenre });
    }
    queries.push({ query: genreDiscoveryQuery(topGenres(profile, 2, 0.3)), tag: "", genre: topGenre });

    const seenIds = new Set();
    for (const job of queries) {
      if (!job.query) continue;
      try {
        for (const card of discoveryCards(await loaders.discovery(job.query))) {
          if (seenIds.has(card.id)) continue;
          seenIds.add(card.id);
          discovery.push({ card, tag: job.tag, genre: job.genre });
        }
      } catch {
        // Discovery is a bonus; the recommendation graph still fills the shelf.
      }
    }
  }

  // 2. Edges from the strongest-rated titles.
  const edgeSeeds = ordered.length > FOR_YOU_EDGE_SEEDS
    ? ordered.slice().sort((a, b) => weightOf(b) - weightOf(a)).slice(0, FOR_YOU_EDGE_SEEDS).sort((a, b) => a - b)
    : ordered;

  const perSeed = new Map();
  const missing = [];
  for (const id of edgeSeeds) {
    const hit = cache ? cache.get(id) : null;
    if (hit) perSeed.set(id, hit);
    else missing.push(id);
  }

  let anilistError = null;
  let failures = 0;
  for (let i = 0; i < missing.length; i += FOR_YOU_CHUNK) {
    const ids = missing.slice(i, i + FOR_YOU_CHUNK);
    try {
      const parts = splitBatch(await loaders.anilistBatch(ids), ids);
      parts.forEach((part, j) => {
        const cards = anilistCards(part);
        perSeed.set(ids[j], cards);
        if (cache) cache.set(ids[j], cards);
      });
      failures = 0;
    } catch (e) {
      anilistError = anilistError || e;
      // One failed chunk does not throw away the chunks after it — but two in a row means
      // AniList is rate limiting, so the crawl stops instead of queuing doomed requests.
      if (++failures >= 2) break;
    }
  }

  const seedIds = edgeSeeds.filter((id) => perSeed.has(id));
  const seedLists = seedIds.map((id) => perSeed.get(id));
  const seedWeights = seedIds.map(weightOf);

  const rankOptions = {
    weights: seedWeights,
    profile,
    segments,
    negative,
    listIds,
    seedIds,
    seedTitles: options.seedTitles || null,
    seedGenres: profile?.infoById
      ? new Map([...profile.infoById].map(([id, info]) => [Number(id), Array.isArray(info) ? info : info?.genres || []]))
      : null,
    discovery,
  };

  // A first pass on the lean data decides which candidates deserve the second look.
  const rough = rankCards(seedLists, excluded, FOR_YOU_CANDIDATES, rankOptions);
  const detailIds = rough.map((card) => Number(card.id)).filter((id) => Number.isInteger(id) && id > 0);

  let details = null;
  if (detailIds.length && typeof loaders.details === "function") {
    details = await loadCandidateDetails(detailIds, loaders);
  }

  // A pooled shelf is drawn from a wider, already-filtered list; the shuffle only reorders
  // within quality bands, so nothing good is dropped for the sake of variety.
  const pool = Math.min(FOR_YOU_CANDIDATES, Math.max(limit, Math.round(limit * 1.5)));
  let ranked = rankCards(seedLists, excluded, pool, { ...rankOptions, details });

  // Verify the shelf itself: anything that would be shown but missed the shortlist pass gets its
  // relations and tags fetched too, so a sequel of an unseen show cannot slip through.
  if (ranked.length && typeof loaders.details === "function") {
    const unchecked = ranked
      .map((card) => Number(card.id))
      .filter((id) => Number.isInteger(id) && id > 0 && !(details && details.has(id)));
    if (unchecked.length) {
      const before = details?.size || 0;
      details = await loadCandidateDetails(unchecked, loaders, details || new Map());
      // Verification is a bonus: without new data the shelf is the same, just less certain.
      if (details.size > before) ranked = rankCards(seedLists, excluded, pool, { ...rankOptions, details });
    }
    if (details) {
      ranked = ranked.filter((card) => details.has(Number(card.id)) || !unverifiedSequel(card));
    }
  }

  // A full row beats a purist row: if the mainstream rule (or the sequel guard) left the shelf
  // short, the best mainstream titles are appended at the very end rather than shown first.
  if (ranked.length < limit) {
    const relaxed = rankCards(seedLists, excluded, pool, { ...rankOptions, details, allowMainstream: true });
    const have = new Set(ranked.map((card) => card.id));
    const isMainstream = (card) => mainstreamness(card, null, profile) >= MAINSTREAM_CUTOFF
      && signatureMatch(card, profile) < 0.5;
    // Anything the mainstream rule removed goes to the very back of the queue, so a niche title
    // is never pushed below a blockbuster just because the row was short.
    const tail = relaxed
      .filter((card) => !have.has(card.id))
      .filter((card) => !(details && !(details.has(Number(card.id)) || !unverifiedSequel(card))))
      .sort((a, b) => Number(isMainstream(a)) - Number(isMainstream(b)));
    for (const card of tail) {
      if (ranked.length >= limit) break;
      have.add(card.id);
      ranked.push(card);
    }
  }

  const analysis = {
    // The tags that define the list, shown in the heading so the model's reading is visible.
    signature: profile?.signature || [],
    // The facets of the list the shelf was built from (one per taste cluster).
    facets: segments.map((segment) => segment.label).filter(Boolean),
    titles: profile?.scanned ?? tasteSeeds.length,
    watchlist: ordered.length,
    genres: profile?.genres?.size || 0,
    tags: profile?.tags?.size || 0,
    dropped: negative?.titles?.length || 0,
    analysed: profile?.count || 0,
  };

  if (ranked.length) {
    const cards = random ? bandShuffle(ranked, random).slice(0, limit) : ranked.slice(0, limit);
    return { cards, source: "anilist", error: "", analysis };
  }

  // 3. Nothing usable from AniList: try the heaviest seeds on Tenrai.
  if (typeof loaders.tenrai === "function") {
    const tenraiSeeds = ordered
      .slice()
      .sort((a, b) => weightOf(b) - weightOf(a))
      .slice(0, FOR_YOU_TENRAI_SEEDS);
    const tenraiResults = await Promise.allSettled(tenraiSeeds.map((id) => loaders.tenrai(id)));
    const tenraiLists = tenraiResults
      .filter((r) => r.status === "fulfilled")
      .map((r) => tenrainCards(r.value));
    const fromTenrai = rankCards(tenraiLists, excluded, pool, { ...rankOptions, details });
    if (fromTenrai.length) {
      const cards = random ? bandShuffle(fromTenrai, random).slice(0, limit) : fromTenrai.slice(0, limit);
      return { cards, source: "tenrai", error: "", analysis };
    }
    const allTenraiFailed = tenraiResults.every((r) => r.status === "rejected");
    return { cards: [], source: null, error: anilistError && allTenraiFailed ? String(anilistError.message || anilistError) : "", analysis };
  }

  return { cards: [], source: null, error: anilistError ? String(anilistError.message || anilistError) : "", analysis };
}
