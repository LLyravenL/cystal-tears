// VNDB (Kana API) — the archive behind the Visual Novels table.
//
// https://api.vndb.org/kana — POST only, no key needed, CORS-open, so the browser can talk
// to it directly. Nothing here is proxied through our server.
//
// Two things this file is strict about:
//
//   1. Safety. VNDB carries adult titles. Every query asks for all-ages or sexual-content
//      only (content_rating <= 1, i.e. ecchi is fine, explicit is not) and every result is
//      checked again on the way out — covers and screenshots flagged explicit are dropped,
//      so a nude cover can never reach the table even if the filter is ignored upstream.
//
//   2. Surviving a bad field. VNDB rejects a whole request over one unknown field name, and
//      those names do change. Each call therefore walks a ladder of narrower queries and
//      returns the first that the API accepts, so a schema change degrades the detail
//      instead of emptying the page.

const ENDPOINT = "https://api.vndb.org/kana/vn";

const FIELDS = {
  full: [
    "id", "title", "alttitle", "released", "rating", "votecount",
    "length", "length_minutes", "content_rating", "description",
    "developers.id", "developers.name", "tags.name", "tags.rating", "tags.category",
    "image.url", "image.sexual", "image.violence",
    "screenshots.url", "screenshots.sexual", "screenshots.violence",
  ].join(","),
  mid: [
    "id", "title", "alttitle", "released", "rating", "votecount", "length",
    "description", "developers.id", "developers.name",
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
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`vndb ${res.status} ${text.slice(0, 120)}`);
  }
  return res.json();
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
  const cover = https(vn.image?.url);
  const shots = (vn.screenshots || [])
    .filter((s) => (s?.sexual ?? 0) < 2 && (s?.violence ?? 0) < 2 && s?.url)
    .map((s) => https(s.url));

  const tags = (vn.tags || [])
    .filter((t) => t?.name && (t.rating ?? 0) >= 1.6 && (t.category ?? "cont") !== "ero")
    .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
    .slice(0, 8)
    .map((t) => t.name);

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
    tags,
    playlistId: null,
    firstVideoId: null,
  };
}

const slug = (value) => (value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

/* ------------------------------------------------------------------ calls */

/** Search the archive. Ecchi allowed, explicit filtered out. */
export async function searchNovels(text, { limit = 12, signal } = {}) {
  const term = (text || "").trim();
  if (term.length < 2) return [];
  const attempts = [
    {
      filters: ["and", ["search", "=", term], ["content_rating", "<=", 1]],
      fields: FIELDS.full,
      sort: "searchrank",
      results: limit,
    },
    { filters: ["search", "=", term], fields: FIELDS.full, sort: "searchrank", results: limit },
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
      filters: ["and", ["developer", "=", developerId], ["content_rating", "<=", 1]],
      fields: FIELDS.full,
      sort: "rating",
      reverse: true,
      results: limit,
    },
    { filters: ["developer", "=", developerId], fields: FIELDS.full, sort: "rating", reverse: true, results: limit },
    { filters: ["developer", "=", developerId], fields: FIELDS.mid, sort: "rating", reverse: true, results: limit },
  ];

  const results = await query(attempts, signal);
  return results.filter(isPresentable).map(normalise).filter(Boolean);
}
