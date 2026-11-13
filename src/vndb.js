import "abortcontroller-polyfill/dist/abortcontroller-polyfill-only.js";

// VNDB (Kana API) — the archive behind the Visual Novels table.
//
// https://api.vndb.org/kana — POST only, no key needed, CORS-open, so the browser can talk
// to it directly; our same-origin gateway is preferred for older phones.
//
// Two things this file is strict about:
//
//   1. Artwork safety. VNDB carries adult titles. Every result is checked on the way
//      out: covers and screenshots flagged explicit are dropped. Kana does not expose a
//      VN content_rating field; artwork safety does not imply an all-ages story.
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
    "developers.id", "developers.name", "tags.id", "tags.name", "tags.rating", "tags.category",
    "image.url", "image.sexual", "image.violence",
    "screenshots.url", "screenshots.sexual", "screenshots.violence",
  ].join(","),
  mid: [
    "id", "title", "alttitle", "released", "rating", "votecount", "length",
    "description", "developers.id", "developers.name", "tags.id", "tags.name", "tags.rating",
    "image.url", "image.sexual", "image.violence",
  ].join(","),
  lite: ["id", "title", "image.url", "image.sexual", "image.violence"].join(","),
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

/**
 * Explicit content never leaves this function.
 * content_rating 2 is explicit; image.sexual/violence 2 is an explicit picture.
 */
export function isPresentable(vn) {
  if (!vn || !vn.id) return false;
  if (vn.content_rating === 2) return false;
  if ((vn.image?.sexual ?? 0) >= 2) return false;
  if ((vn.image?.violence ?? 0) >= 2) return false;
  return Boolean(vn.image?.url);
}

export function normalise(vn) {
  if (!vn) return null;
  const cover = picture(vn.image?.url);
  const shots = (vn.screenshots || [])
    .filter((s) => (s?.sexual ?? 0) < 2 && (s?.violence ?? 0) < 2 && s?.url)
    .map((s) => picture(s.url));

  const tags = (vn.tags || [])
    .filter((t) => t?.name && (t.rating ?? 0) >= 1.6 && (t.category ?? "cont") !== "ero")
    .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
    .slice(0, 8)
    .map((t) => t.name);

  const heavy = (vn.tags || [])
    .filter((t) => t?.id && (t.rating ?? 0) >= 1.6 && (t.category ?? "cont") !== "ero")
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
    tags: heavy.slice(0, 8).map((t) => t.name),
    tagIds: heavy.slice(0, 3).map((t) => t.id),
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
    { filters: ["search", "=", term], fields: FIELDS.lite, results: limit },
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
    { filters: ["id", "=", id], fields: FIELDS.lite, results: 1 },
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
  const rank = (n) => {
    const candidate = slug(n.title);
    if (candidate === wanted) return 0;
    if (candidate.startsWith(wanted) || wanted.startsWith(candidate)) return 1;
    return 2;
  };
  // A fan expansion can outrank the game it extends; the vote count settles those ties.
  return [...results].sort((a, b) => rank(a) - rank(b) || (b.votecount || 0) - (a.votecount || 0))[0];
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

/**
 * Neighbours: the same archive tags first, then the same developer. Whatever comes back is
 * filtered like everything else, so an explicit cover can't slip in through a tag.
 */
export async function similarNovels(novel, { limit = 6, signal } = {}) {
  if (!novel) return [];
  // Narrow search results and locally curated titles may not contain discovery metadata.
  if (!novel.tagIds?.length && !novel.developerId) {
    novel = (/^v\d+$/.test(novel.id || "")
      ? await fetchNovel(novel.id, { signal })
      : await findNovelByTitle(novel.title, { signal })) || novel;
  }
  const notSelf = (n) => n && n.id !== novel.id && slug(n.title) !== slug(novel.title);
  let failure = null;
  for (const tag of (novel.tagIds || []).slice(0, 3)) {
    const attempts = [
      {
        filters: ["tag", "=", tag],
        fields: FIELDS.full,
        sort: "rating",
        reverse: true,
        results: limit + 2,
      },
      { filters: ["tag", "=", tag], fields: FIELDS.mid, sort: "rating", reverse: true, results: limit + 2 },
    ];
    try {
      const results = await query(attempts, signal);
      const out = results.filter(isPresentable).map(normalise).filter(notSelf);
      if (out.length) return out.slice(0, limit);
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      failure = err;
    }
  }

  if (novel.developerId) {
    try {
      const out = (await searchByDeveloper(novel.developerId, { limit: limit + 2, signal })).filter(notSelf);
      if (out.length) return out.slice(0, limit);
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      failure = err;
    }
  }

  if (failure) throw failure;
  return [];
}

/** Popularity is readership (vote count), not the highest average rating. */
export async function popularNovels({ signal } = {}) {
  const results = await query([
    { filters: ["id", ">=", "v1"], fields: FIELDS.full, sort: "votecount", reverse: true, results: 24 },
    { filters: ["id", ">=", "v1"], fields: FIELDS.mid, sort: "votecount", reverse: true, results: 24 },
  ], signal);
  return results.filter(isPresentable).map(normalise);
}
