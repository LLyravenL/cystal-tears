import { VISUAL_NOVELS, EXTRA_WALKTHROUGHS, walkthroughFor } from "./visual-novels.js";
import { mapConcurrent } from "./vn-loading.js";
import { cachedDiscovery } from "./vn-discovery-cache.js";
import { isStoryTag, rankRecommendations } from "./vn-recommendations.js";
import "abortcontroller-polyfill/dist/abortcontroller-polyfill-only.js";

// VNDB (Kana API) — the archive behind the Visual Novels table.
//
// https://api.vndb.org/kana — POST only, no key needed, CORS-open, so the browser can talk
// to it directly; our same-origin gateway is preferred for older phones.
//
// Two things this file is strict about:
//
//   1. Story-led mature novels are allowed; pornography-focused titles are filtered.
//      Explicit/unrated artwork is hidden without discarding the story metadata.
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
    "id", "title", "alttitle", "titles.title", "released", "rating", "votecount",
    "length", "length_minutes", "description",
    "developers.id", "developers.name", "tags.id", "tags.name", "tags.rating", "tags.category", "tags.spoiler",
    "image.url", "image.dims", "image.sexual", "image.violence",
    "screenshots.url", "screenshots.dims", "screenshots.sexual", "screenshots.violence",
  ].join(","),
  mid: [
    "id", "title", "alttitle", "titles.title", "released", "rating", "votecount", "length",
    "description", "developers.id", "developers.name", "tags.id", "tags.name", "tags.rating", "tags.category", "tags.spoiler",
    "screenshots.url", "screenshots.dims", "screenshots.sexual", "screenshots.violence",
    "image.url", "image.dims", "image.sexual", "image.violence",
  ].join(","),
};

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
      if (!Array.isArray(data?.results)) throw new Error("vndb: invalid response shape");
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

// Cache raw successful discovery pools; moderation and ranking still run for every caller.
function discoveryQuery(attempts, signal) {
  return cachedDiscovery(JSON.stringify(attempts), () => query(attempts, signal), signal);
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

// Mature story-led games (including horror/eroge editions) are allowed. Block
// pornography-focused catalogue categories, not every game with adult scenes.
const EXPLICIT_FOCUS = /^(nukige|hentai|pornography|pornographic game|sex-focused game)$/i;
export function isPresentable(vn) {
  if (!vn?.id || !Array.isArray(vn.tags) || !vn.tags.length) return false;
  if (vn.tags.some((tag) => !tag.category)) return false;
  return !vn.tags.some((tag) => EXPLICIT_FOCUS.test(tag.name || "") && (tag.rating ?? 0) >= 1);
}

export function normalise(vn) {
  if (!isPresentable(vn)) return null;
  const walkthrough = walkthroughFor(vn);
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
    aliases: (vn.titles || []).map(t => t.title).filter(Boolean),
    cover,
    screens: shots,
    year: yearOf(vn.released),
    released: vn.released || "",
    rating: Number.isFinite(vn.rating) ? vn.rating : null,
    votecount: vn.votecount ?? 0,
    length: lengthLabel(vn.length_minutes, vn.length),
    content: vn.tags.some((t) => t.category === "ero" && t.rating >= 1) ? "Mature themes" : "Visual novel",
    developer: vn.developers?.[0]?.name || "",
    developerId: vn.developers?.[0]?.id || null,
    description: plainText(vn.description),
    tags: heavy.slice(0, 24).map((t) => t.name),
    tagSignals: heavy.slice(0, 24).map(({ id, name, rating }) => ({ id, name, rating })),
    tagIds: heavy.filter((t) => isStoryTag(t.name)).slice(0, 6).map((t) => t.id),
    playlistId: walkthrough?.playlistId || null,
    firstVideoId: walkthrough?.firstVideoId || null,
    ...(walkthrough?.edition ? { edition: walkthrough.edition, year: walkthrough.year, released: String(walkthrough.year) } : {}),
  };
}

const slug = (value) => (value || "").toLowerCase().replace(/[^a-z0-9\u0080-\uffff]/g, "");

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
  return results.filter((n) => slug(n.title) === wanted || slug(n.alttitle) === wanted || n.aliases?.some(name => slug(name) === wanted))
    .sort((a, b) => (b.votecount || 0) - (a.votecount || 0))[0] || null;
}

/** Home prints use the same moderated original artwork as search, with bundled
 * covers only as an offline fallback. Keep local keys and curated playback links. */
export async function hydrateHomeNovel(novel, { signal } = {}) {
  const found = await findNovelByTitle(novel.archiveTitle || novel.title, { signal });
  if (!found) return novel;
  return { ...found, ...novel, source: "curated", vndbId: found.id,
    cover: found.cover || novel.cover, card: found.cover || novel.cover, fallbackCover: novel.cover,
    screens: found.screens || [], description: found.description,
    tags: found.tags, tagIds: found.tagIds, tagSignals: found.tagSignals,
    developerId: found.developerId, rating: found.rating, votecount: found.votecount };
}

/** Read ONLY non-erotic story metadata for a saved favourite. A beloved original
 * may have adult editions; that must not erase its story preferences or expose its art. */
export async function resolveRecommendationSeed(key, { signal, includeDetails = false } = {}) {
  const curated = [...VISUAL_NOVELS, ...EXTRA_WALKTHROUGHS].find((n) => n.title.toLowerCase() === String(key).toLowerCase());
  key = curated?.archiveTitle || key;
  const byId = /^v\d+$/.test(key || "");
  const results = await discoveryQuery([{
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
  return { id: raw.id, title: raw.title, alttitle: raw.alttitle || "", titles: raw.titles || [], source: "vndb", developer: raw.developers?.[0]?.name || "",
    developerId: raw.developers?.[0]?.id || null,
    tags: storyTags.slice(0, 24).map((t) => t.name),
    tagSignals: storyTags.slice(0, 24).map(({ id, name, rating }) => ({ id, name, rating })),
    tagIds: storyTags.filter((t) => isStoryTag(t.name)).slice(0, 6).map((t) => t.id),
    ...(includeDetails ? { description: plainText(raw.description), released: raw.released || "",
      rating: raw.rating ?? null, votecount: raw.votecount || 0,
      length: lengthLabel(raw.length_minutes, raw.length) } : {}) };
}

// Only our six curated walkthroughs may use story-only details for an adult original.
// This never returns its artwork or turns that original into a discovery candidate.
export async function fetchCuratedDetails(novel, { signal } = {}) {
  const curated = [...VISUAL_NOVELS, ...EXTRA_WALKTHROUGHS].find((entry) => entry.id === novel?.id && entry.title === novel?.title);
  if (!curated) return null;
  const full = await hydrateHomeNovel(curated, { signal });
  if (full.vndbId) return full;
  return resolveRecommendationSeed(curated.title, { signal, includeDetails: true });
}

/** Individually-rated screenshots, fetched separately from discovery/cover queries.
 * Curated walkthroughs can show safe stills without importing an adult edition's cover. */
export async function fetchNovelScreens(id, { signal, limit = 3 } = {}) {
  if (!/^v\d+$/.test(id || "")) return [];
  const results = await query([{
    filters: ["id", "=", id],
    fields: "id,screenshots.url,screenshots.dims,screenshots.sexual,screenshots.violence",
    results: 1,
  }], signal);
  return [...new Set((results.find((n) => n.id === id)?.screenshots || [])
    .filter(landscapeArtwork).map((image) => picture(image.url)))].slice(0, limit);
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

  const results = await discoveryQuery(attempts, signal);
  return results.filter(isPresentable).map(normalise).filter(Boolean);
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
  const pool = new Map();
  let failure = null;
  // Fetch intersections first. A top-rated list for one generic tag often never
  // contains the more specific stories that actually resemble the seed.
  const tags = (novel.tagIds || []).slice(0, 4);
  const filters = [];
  if (tags.length >= 2) filters.push(["and", ["tag", "=", tags[0]], ["tag", "=", tags[1]]]);
  if (tags.length >= 3) filters.push(["and", ["tag", "=", tags[0]], ["tag", "=", tags[2]]]);
  // Single-tag pools supplement intersections, but still must pass affinity scoring.
  filters.push(...tags.slice(0, 2).map((tag) => ["tag", "=", tag]));
  // Run studio and tag pools together, not a studio waterfall after every tag.
  const jobs = filters.map(filter => async () => {
    const results = await discoveryQuery([
      { filters: filter, fields: FIELDS.full, sort: "rating", reverse: true, results: 24 },
      { filters: filter, fields: FIELDS.mid, sort: "rating", reverse: true, results: 24 },
    ], signal);
    for (const raw of results) {
      const candidate = normalise(raw);
      if (candidate) pool.set(candidate.id, candidate);
    }
  });
  if (novel.developerId) jobs.unshift(async () => {
    for (const candidate of await searchByDeveloper(novel.developerId, { limit: 24, signal })) pool.set(candidate.id, candidate);
  });
  await mapConcurrent(jobs, 3, async job => {
    try { await job(); }
    catch (error) {
      if (error?.name === "AbortError") throw error;
      failure = error;
    }
  });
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

// Follow VNDB's explicit, official series relations on demand. Story order is constrained only
// by prequel/sequel and original/fandisc links; otherwise release dates are a fallback, not canon.
export async function relatedSeries(id, { signal, limit = 15 } = {}) {
  if (!/^v\d+$/.test(id || '')) return [];
  const fields = 'id,title,alttitle,released,rating,votecount,developers.id,developers.name,tags.id,tags.name,tags.rating,tags.category,tags.spoiler,image.url,image.dims,image.sexual,image.violence,relations.id,relations.relation,relations.relation_official';
  const cap = Math.max(1, Math.min(20, Math.floor(Number(limit) || 15)));
  const allowed = new Set(['preq', 'seq', 'ser', 'side', 'par', 'fan', 'orig', 'alt', 'set', 'char']);
  const pending = [id], queued = new Set([id]), found = new Map(), links = [];
  while (pending.length && found.size < cap) {
    if (signal?.aborted) { const error = new Error('Request aborted'); error.name = 'AbortError'; throw error; }
    const batch = pending.splice(0, Math.min(3, cap - found.size));
    const rows = await mapConcurrent(batch, 3, async (key) => {
      const [row] = await query([{ filters: ['id', '=', key], fields, results: 1 }], signal);
      return row?.id === key ? row : null;
    });
    for (const row of rows) {
      if (!row) continue;
      const item = normalise(row);
      if (!item && row.id !== id) continue; // Keep the same moderation as the VN archive.
      found.set(row.id, item || { id: row.id, title: row.title || 'Current story', source: 'vndb', released: row.released || '' });
      for (const rel of row.relations || []) {
        if (!/^v\d+$/.test(rel.id || '') || rel.relation_official === false || !allowed.has(rel.relation)) continue;
        links.push({ from: row.id, to: rel.id, type: rel.relation });
        if (!queued.has(rel.id) && queued.size < cap) { queued.add(rel.id); pending.push(rel.id); }
      }
    }
  }
  const edges = new Map([...found.keys()].map(key => [key, new Set()]));
  const indegree = new Map([...found.keys()].map(key => [key, 0]));
  for (const { from, to, type } of links) {
    if (!found.has(from) || !found.has(to)) continue;
    const pair = type === 'preq' || type === 'orig' ? [to, from] : type === 'seq' || type === 'fan' ? [from, to] : null;
    if (pair && pair[0] !== pair[1] && !edges.get(pair[0]).has(pair[1])) {
      edges.get(pair[0]).add(pair[1]); indegree.set(pair[1], indegree.get(pair[1]) + 1);
    }
  }
  const compare = (a, b) => (a.released || '9999').localeCompare(b.released || '9999') || a.title.localeCompare(b.title);
  const ordered = [], remaining = new Set(found.keys());
  while (remaining.size) {
    const available = [...remaining].filter(key => indegree.get(key) === 0).map(key => found.get(key)).sort(compare);
    // Cyclic/inconsistent metadata cannot establish an order; fall back to release date.
    const next = available[0] || [...remaining].map(key => found.get(key)).sort(compare)[0];
    remaining.delete(next.id); ordered.push({ ...next, isCurrent: next.id === id });
    for (const target of edges.get(next.id)) indegree.set(target, indegree.get(target) - 1);
  }
  return ordered;
}
