import { VISUAL_NOVELS } from "./visual-novels.js";
import { isStoryTag, rankRecommendations } from "./vn-recommendations.js";
import "abortcontroller-polyfill/dist/abortcontroller-polyfill-only.js";

// VNDB (Kana API) — the archive behind the Visual Novels table.
//
// https://api.vndb.org/kana — POST only, no key needed, CORS-open, so the browser can talk
// to it directly; our same-origin gateway is preferred for older phones.
//
// Two things this file is strict about:
//
//   1. Conservative content filtering: erotic/nudity tags and unrated or explicit
//      artwork are rejected. Missing moderation metadata is not treated as safe.
//      This relies on upstream community ratings, not a guarantee about every scene.
//
//   2. Surviving a bad field. VNDB rejects a whole request over one unknown field name, and
//      those names do change. Each call therefore walks a ladder of narrower queries and
//      returns the first that the API accepts, so a schema change degrades the detail
//      instead of emptying the page.

// The same-origin gateway first (server/vndb-gateway.mjs), then VNDB directly. Old phones
// were losing the direct request, which is why a title page could open with no synopsis.
const ENDPOINTS = ["/api/vndb/vn", "https://api.vndb.org/kana/vn"];
let preferred = 0;

const FIELDS = {
  full: [
    "id", "title", "alttitle", "released", "rating", "votecount",
    "length", "length_minutes", "description",
    "developers.id", "developers.name", "tags.id", "tags.name", "tags.rating", "tags.category", "tags.spoiler",
    "image.url", "image.dims", "image.sexual", "image.violence",
    "screenshots.url", "screenshots.dims", "screenshots.sexual", "screenshots.violence",
  ].join(","),
  mid: [
    "id", "title", "alttitle", "released", "rating", "votecount", "length",
    "description", "developers.id", "developers.name", "tags.id", "tags.name", "tags.rating", "tags.category", "tags.spoiler",
    "screenshots.url", "screenshots.dims", "screenshots.sexual", "screenshots.violence",
    "image.url", "image.dims", "image.sexual", "image.violence",
  ].join(","),
};

const CONTENT = { 0: "All ages", 1: "Suggestive", 2: "Explicit" };

const LENGTH_BUCKET = {
  1: "< 2 h",
  2: "2–10 h",
  3: "10–30 h",
  4: "30–50 h",
  5: "> 50 h",
};

/* ------------------------------------------------------------------ transport */

async function post(body, signal) {
  const order = [ENDPOINTS[preferred], ...ENDPOINTS.filter((_, i) => i !== preferred)];
  let last = null;

  for (const url of order) {
    let timeout;
    let onAbort;
    try {
      const request = fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal,
      });
      const res = await Promise.race([request, new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error("vndb: request timed out")), 15000);
        onAbort = () => {
          const error = new Error("Request aborted");
          error.name = "AbortError";
          reject(error);
        };
        if (signal?.aborted) onAbort();
        else signal?.addEventListener("abort", onAbort);
      })]);

      if (!res.ok) {
        // A bad field is a bad field everywhere; don't spend a second request proving it.
        const definitive = res.status >= 400 && res.status < 500 && res.status !== 404 && res.status !== 429;
        const text = await res.text().catch(() => "");
        const error = new Error(`vndb ${res.status} ${text.slice(0, 120)}`);
        if (definitive) throw error;
        last = error;
        continue;
      }

      const data = await res.json();
      preferred = ENDPOINTS.indexOf(url);
      return data;
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      if (/^vndb 4\d\d/.test(err?.message || "")) throw err;
      last = err;
    } finally {
      clearTimeout(timeout);
      if (onAbort) signal?.removeEventListener("abort", onAbort);
    }
  }
  throw last || new Error("vndb: no response");
}

/** Walk a ladder of requests; the first one the API accepts wins. */
async function query(attempts, signal) {
  let last = null;
  for (const body of attempts) {
    try {
      const data = await post(body, signal);
      if (Array.isArray(data?.results)) return data.results;
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      last = err;
    }
  }
  throw last || new Error("vndb: no response");
}

/* ------------------------------------------------------------------ shaping */

const https = (url) => (url ? (url.startsWith("//") ? `https:${url}` : url) : null);

// Pictures come through our own origin. A VNDB cover served cross-origin is a TLS handshake to
// a CDN the older Android WebViews on this site's phones refuse, which is why a table could show
// every title and no artwork; /api/vndb/img hands the phone the same bytes over the connection it
// is already using. Anything that is not a VNDB picture is left exactly as it was.
export function picture(url) {
  const full = https(url);
  if (!full) return null;
  if (!/^https:\/\/(t|s)\.vndb\.org\//i.test(full)) return full;
  return `/api/vndb/img?u=${encodeURIComponent(full)}`;
}

/** VNDB descriptions are BBCode; the page only wants the readable sentence. */
export function plainText(value) {
  if (!value) return "";
  return value
    .replace(/\[spoiler\][\s\S]*?\[\/spoiler\]/gi, "")
    .replace(/\[url=[^\]]*\]([\s\S]*?)\[\/url\]/gi, "$1")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\s*\n+\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function yearOf(released) {
  const match = /^(\d{4})/.exec(released || "");
  return match ? match[1] : "";
}

export function lengthLabel(minutes, bucket) {
  if (Number.isFinite(minutes) && minutes > 0) {
    const hours = minutes / 60;
    if (hours < 1) return "< 1 h";
    if (hours < 10) return `≈ ${Math.round(hours)} h`;
    return `≈ ${Math.round(hours)} h`;
  }
  return LENGTH_BUCKET[bucket] || "";
}

// VNDB sexual ratings are continuous (0–2), not integer content certificates.
// Reject unrated artwork and nude/explicit ratings; mild suggestive art stays allowed.
export function safeArtwork(image) {
  return Boolean(image?.url && Number.isFinite(image.sexual) && image.sexual < 1.5
    && Number.isFinite(image.violence) && image.violence < 2);
}
export function landscapeArtwork(image) {
  return safeArtwork(image) && Array.isArray(image.dims) && image.dims[0] > image.dims[1];
}

const EXPLICIT_TAG = /nukige|hentai|pornograph|nudity|nude|explicit sex|sex scenes?|sexual intercourse|masturbation|penetration|blowjob|handjob/i;
const MILD_TAG = /^(ecchi|fanservice|sexual jokes|sexual humor|suggestive content|kissing)$/i;
export function isPresentable(vn) {
  if (!vn?.id || vn.content_rating === 2 || (!Array.isArray(vn.tags) || !vn.tags.length)) return false;
  // Missing moderation metadata must not silently mean safe.
  if (vn.tags.some((tag) => !tag.category)) return false;
  if (vn.tags.some((tag) => EXPLICIT_TAG.test(tag.name || "") ||
    ((tag.rating ?? 0) >= 1 && tag.category === "ero" && !MILD_TAG.test(tag.name || "")))) return false;
  if (vn.image && !safeArtwork(vn.image)) return false;
  return true;
}

export function normalise(vn) {
  if (!isPresentable(vn)) return null;
  const cover = safeArtwork(vn.image) ? picture(vn.image.url) : null;
  const shots = (vn.screenshots || [])
    .filter(landscapeArtwork)
    .map((s) => picture(s.url));

  const heavy = (vn.tags || [])
    .filter((t) => t?.id && (t.rating ?? 0) >= 1.6 && t.category === "cont" && (t.spoiler ?? 0) < 1)
    .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));

  return {
    id: vn.id,
    source: "vndb",
    title: vn.title || "Untitled",
    alttitle: vn.alttitle || "",
    cover,
    screens: shots,
    year: yearOf(vn.released),
    released: vn.released || "",
    rating: Number.isFinite(vn.rating) ? vn.rating : null,
    votecount: vn.votecount ?? 0,
    length: lengthLabel(vn.length_minutes, vn.length),
    content: CONTENT[vn.content_rating] || "",
    developer: vn.developers?.[0]?.name || "",
    developerId: vn.developers?.[0]?.id || null,
    description: plainText(vn.description),
    tags: heavy.slice(0, 16).map((t) => t.name),
    tagIds: heavy.filter((t) => isStoryTag(t.name)).slice(0, 6).map((t) => t.id),
    playlistId: null,
    firstVideoId: null,
  };
}

const slug = (value) => (value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

/* ------------------------------------------------------------------ calls */

/** Search the archive; explicit-rated artwork is filtered out. */
export async function searchNovels(text, { limit = 12, signal } = {}) {
  const term = (text || "").trim();
  if (term.length < 2) return [];
  const attempts = [
    {
      filters: ["search", "=", term],
      fields: FIELDS.full,
      sort: "searchrank",
      results: limit,
    },
    { filters: ["search", "=", term], fields: FIELDS.mid, results: limit },
  ];

  const results = await query(attempts, signal);
  return results.filter(isPresentable).map(normalise).filter(Boolean);
}

/** One entry by VNDB id (v17, v41 …). */
export async function fetchNovel(id, { signal } = {}) {
  if (!id) return null;
  const attempts = [
    { filters: ["id", "=", id], fields: FIELDS.full, results: 1 },
    { filters: ["id", "=", id], fields: FIELDS.mid, results: 1 },
  ];
  const results = await query(attempts, signal);
  const first = results[0];
  return first && isPresentable(first) ? normalise(first) : null;
}

/**
 * The six prints on the table are ours (2K covers, a walkthrough each), so their detail
 * comes from the archive by title rather than by id — the ids were never hard-coded.
 */
export async function findNovelByTitle(title, { signal } = {}) {
  const results = await searchNovels(title, { limit: 12, signal });
  if (!results.length) return null;
  const wanted = slug(title);
  // Do not silently substitute a sequel, fan game or unrelated search hit as a seed.
  return results.filter((n) => slug(n.title) === wanted || slug(n.alttitle) === wanted)
    .sort((a, b) => (b.votecount || 0) - (a.votecount || 0))[0] || null;
}

/** Read ONLY non-erotic story metadata for a saved favourite. A beloved original
 * may have adult editions; that must not erase its story preferences or expose its art. */
export async function resolveRecommendationSeed(key, { signal, includeDetails = false } = {}) {
  const curated = VISUAL_NOVELS.find((n) => n.title.toLowerCase() === String(key).toLowerCase());
  key = curated?.archiveTitle || key;
  const byId = /^v\d+$/.test(key || "");
  const results = await query([{
    filters: [byId ? "id" : "search", "=", key],
    fields: "id,title,alttitle,titles.title,tags.id,tags.name,tags.rating,tags.category,tags.spoiler,developers.id,developers.name"
      + (includeDetails ? ",description,released,rating,votecount,length,length_minutes" : ""),
    results: byId ? 1 : 12,
    sort: byId ? "id" : "searchrank",
  }], signal);
  const raw = results.find((n) => byId ? n.id === key : slug(n.title) === slug(key) || slug(n.alttitle) === slug(key) || n.titles?.some((t) => slug(t.title) === slug(key)));
  if (!raw) return null;
  const storyTags = (raw.tags || []).filter((t) => t.category === "cont" && (t.spoiler ?? 0) < 1 && t.rating >= 1.6)
    .sort((a, b) => b.rating - a.rating);
  return { id: raw.id, title: raw.title, source: "vndb", developer: raw.developers?.[0]?.name || "",
    developerId: raw.developers?.[0]?.id || null,
    tags: storyTags.slice(0, 16).map((t) => t.name),
    tagIds: storyTags.filter((t) => isStoryTag(t.name)).slice(0, 6).map((t) => t.id),
    ...(includeDetails ? { description: plainText(raw.description), released: raw.released || "",
      rating: raw.rating ?? null, votecount: raw.votecount || 0,
      length: lengthLabel(raw.length_minutes, raw.length) } : {}) };
}

// Only our six curated walkthroughs may use story-only details for an adult original.
// This never returns its artwork or turns that original into a discovery candidate.
export async function fetchCuratedDetails(novel, { signal } = {}) {
  const curated = VISUAL_NOVELS.find((entry) => entry.id === novel?.id && entry.title === novel?.title);
  if (!curated) return null;
  return resolveRecommendationSeed(curated.title, { signal, includeDetails: true });
}

/** Everything else by one developer — the button that replaced the artwork toggle. */
export async function searchByDeveloper(developerId, { limit = 24, signal } = {}) {
  if (!developerId) return [];
  const attempts = [
    {
      filters: ["developer", "=", ["id", "=", developerId]],
      fields: FIELDS.full,
      sort: "rating",
      reverse: true,
      results: limit,
    },
    { filters: ["developer", "=", ["id", "=", developerId]], fields: FIELDS.mid, sort: "rating", reverse: true, results: limit },
  ];

  const results = await query(attempts, signal);
  return results.filter(isPresentable).map(normalise).filter(Boolean);
}

/** VNClub contributes candidate IDs and ranks, never unmoderated artwork/details. */
async function clubNeighbours(novel, { signal, limit }) {
  if (!/^v\d+$/.test(novel.id || "")) return [];
  let timer;
  try {
    const response = await Promise.race([
      fetch(`/api/vnclub/similar/${novel.id}`, { signal }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Recommendation timeout")), 9000); }),
    ]);
    if (!response.ok) return [];
    const data = await response.json();
    if (data.source !== "vnclub" || data.seedId !== novel.id || !Array.isArray(data.candidates)) return [];
    const rows = data.candidates.filter((row) => /^v\d+$/.test(row.id || "")
      && ["content", "readers"].includes(row.type) && Number.isInteger(row.rank) && row.rank >= 0 && row.rank < 12).slice(0, 24);
    const ids = [...new Set(rows.map((row) => row.id))].filter((id) => id !== novel.id);
    if (!ids.length) return [];
    const filters = ids.length === 1 ? ["id", "=", ids[0]] : ["or", ...ids.map((id) => ["id", "=", id])];
    const raw = await query([
      { filters, fields: FIELDS.full, results: 24 },
      { filters, fields: FIELDS.mid, results: 24 },
    ], signal);
    const candidates = raw.map(normalise).filter((n) => n && ids.includes(n.id)).map((n) => ({ ...n,
      recommendationSignals: rows.filter((row) => row.id === n.id).map((row) => ({
        seedId: novel.id, type: row.type, rank: row.rank, source: "vnclub",
      })),
    }));
    return rankRecommendations(candidates, [novel], { limit });
  } finally { clearTimeout(timer); }
}

/**
 * Neighbours: the same archive tags first, then the same developer. Whatever comes back is
 * filtered like everything else, so an explicit cover can't slip in through a tag.
 */
export async function similarNovels(novel, { limit = 6, signal } = {}) {
  if (!novel) return [];
  // Narrow search results and locally curated titles may not contain discovery metadata.
  if (!novel.tags?.length || (!novel.tagIds?.length && !novel.developerId)) {
    novel = (await resolveRecommendationSeed(/^v\d+$/.test(novel.id || "") ? novel.id : novel.title, { signal })) || novel;
  }
  try {
    const club = await clubNeighbours(novel, { signal, limit });
    if (club.length) return club;
  } catch (error) {
    if (signal?.aborted || error?.name === "AbortError") throw error;
    // A third-party outage must not disable our own story-affinity fallback.
  }
  const pool = new Map();
  let failure = null;
  // Retrieve neighbours from several tags, then verify multi-tag story affinity.
  // Never return a high-rated title merely because it shares one broad tag.
  for (const tag of (novel.tagIds || []).slice(0, 3)) {
    try {
      const results = await query([
        { filters: ["tag", "=", tag], fields: FIELDS.full, sort: "rating", reverse: true, results: 24 },
        { filters: ["tag", "=", tag], fields: FIELDS.mid, sort: "rating", reverse: true, results: 24 },
      ], signal);
      for (const raw of results) {
        const candidate = normalise(raw);
        if (candidate) pool.set(candidate.id, candidate);
      }
    } catch (error) {
      if (error?.name === "AbortError") throw error;
      failure = error;
    }
  }
  if (novel.developerId) {
    try {
      for (const candidate of await searchByDeveloper(novel.developerId, { limit: 24, signal })) pool.set(candidate.id, candidate);
    } catch (error) {
      if (error?.name === "AbortError") throw error;
      failure = error;
    }
  }
  const ranked = rankRecommendations([...pool.values()], [novel], { limit });
  if (!ranked.length && failure) throw failure;
  return ranked;
}

/** Popularity is readership (vote count), not the highest average rating. */
export async function popularNovels({ signal } = {}) {
  const results = await query([
    { filters: ["id", ">=", "v1"], fields: FIELDS.full, sort: "votecount", reverse: true, results: 24 },
    { filters: ["id", ">=", "v1"], fields: FIELDS.mid, sort: "votecount", reverse: true, results: 24 },
  ], signal);
  return results.filter(isPresentable).map(normalise);
}
