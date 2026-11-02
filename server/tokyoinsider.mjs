// Resolve title-page downloads against TokyoInsider's actual series index.
// No fuzzy/substring matching and no invented slugs: an uncertain match must not
// send a sequel, remake or movie to the original series' download page.
import { createUpstreamCache } from "./upstream-cache.mjs";

export const TOKYOINSIDER_ORIGIN = "https://www.tokyoinsider.com";
export const TOKYOINSIDER_INDEX_URL = `${TOKYOINSIDER_ORIGIN}/anime/list`;

const FORMATS = new Set(["TV", "MOVIE", "OVA", "ONA", "SPECIAL", "MUSIC"]);
const ORDINALS = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const ROMAN = { ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };

function entities(text) {
  const named = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
  return String(text).replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (all, entity) => {
    const key = entity.toLowerCase();
    if (named[key]) return named[key];
    const code = key[1] === "x" ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
    try { return Number.isFinite(code) ? String.fromCodePoint(code) : all; } catch { return all; }
  });
}

function textContent(html) {
  return entities(String(html).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function seriesUrl(href) {
  try {
    const url = new URL(entities(href), TOKYOINSIDER_ORIGIN);
    // Keep the href supplied by the index, including punctuation and its letter bucket.
    if (url.protocol !== "https:" || url.origin !== TOKYOINSIDER_ORIGIN || url.search || url.hash || url.username || url.password) return null;
    if (!/^\/anime\/[a-z0-9#@_-]+\/[^/]+\/?$/i.test(url.pathname)) return null;
    const slug = url.pathname.split("/")[3];
    if (!slug || slug === "." || slug === ".." || /%(2f|5c|00)/i.test(slug)) return null;
    url.pathname = url.pathname.replace(/\/$/, "");
    return url.href;
  } catch { return null; }
}

/** Parse the full HTML index, not search results or the episode links in its sidebar. */
export function parseTokyoInsiderIndex(html) {
  const entries = [];
  const seen = new Set();
  // The index puts each series anchor directly inside a c_h2 / c_h2b row.
  const row = /<div\b[^>]*class\s*=\s*["'][^"']*\bc_h2b?\b[^"']*["'][^>]*>\s*<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  for (const match of String(html || "").matchAll(row)) {
    const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(match[1]);
    const url = seriesUrl(href?.[1] ?? href?.[2] ?? href?.[3] ?? "");
    const title = textContent(match[2]);
    if (!url || !title || title.length > 500 || seen.has(url)) continue;
    seen.add(url);
    const info = titleInfo(title);
    entries.push({ title, url, name: info.title, format: info.format, year: info.year });
  }
  return entries;
}

function titleInfo(value) {
  let title = String(value || "").normalize("NFKC").trim();
  let format = null;
  let year = null;
  // These are catalogue metadata, not part of the series name. Other parentheses
  // (for example "Part 2" or "English Sub") must never be discarded.
  for (let i = 0; i < 4; i++) {
    const suffix = /\s*\((TV|Movie|OVA|OAV|ONA|Special|Music|19\d{2}|20\d{2})\)\s*$/i.exec(title);
    if (!suffix) break;
    const token = suffix[1].toUpperCase();
    if (/^(19|20)\d{2}$/.test(token)) year = Number(token);
    else format = token === "OAV" ? "OVA" : token;
    title = title.slice(0, suffix.index).trim();
  }
  return { title, format, year };
}

function words(value) {
  return String(value || "").normalize("NFKC").toLowerCase()
    .replace(/[āīūēō]/g, (v) => ({ ā: "aa", ī: "ii", ū: "uu", ē: "ee", ō: "ou" })[v])
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’‘`´]/g, "'")
    .replace(/[–—−]/g, "-")
    .replace(/[^\p{L}\p{N}!?]+/gu, " ")
    .replace(/\s+/g, " ").trim();
}

function canonical(value) {
  let name = words(value);
  // Equivalent season spellings are safe; deleting a season number is not.
  name = name.replace(/\b(\d+)(?:st|nd|rd|th) season\b/g, "season $1");
  name = name.replace(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) season\b/g, (_, n) => `season ${ORDINALS[n]}`);
  name = name.replace(/\bseason (ii|iii|iv|v|vi|vii|viii|ix|x)\b/g, (_, n) => `season ${ROMAN[n]}`);
  name = name.replace(/\s+(ii|iii|iv|v|vi|vii|viii|ix|x)$/g, (_, n) => ` season ${ROMAN[n]}`);
  return name;
}

function normalizedFormat(value) {
  const format = String(value || "").toUpperCase().replace(/[\s_-]/g, "");
  if (format === "OAV") return "OVA";
  if (format === "TVSHORT") return "TV";
  return FORMATS.has(format) ? format : null;
}

export function animeTitleCandidates(anime) {
  const raw = [
    anime?.title_english,
    anime?.title,
    ...(Array.isArray(anime?.titles) ? anime.titles.map((item) => item?.title) : []),
    ...(Array.isArray(anime?.title_synonyms) ? anime.title_synonyms : []),
    anime?.title_japanese,
  ];
  const seen = new Set();
  return raw.filter((name) => {
    if (typeof name !== "string" || !name.trim() || name.length > 500) return false;
    const key = words(name);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((name) => {
    const info = titleInfo(name);
    return { name, year: info.year, strict: info.title.toLowerCase().replace(/\s+/g, " "), exact: words(info.title), canonical: canonical(info.title) };
  });
}

function compatibleFormat(anime, entry) {
  const format = normalizedFormat(anime?.type);
  // Explicit metadata must agree. Missing metadata is allowed only if the final
  // candidate is unique; ambiguity is rejected below rather than choosing a row.
  return !format || !entry.format || format === entry.format;
}

/** @returns {{title: string, url: string}|null} A conservative, index-backed match. */
export function matchTokyoInsider(anime, entries) {
  if (!anime || !Array.isArray(entries)) return null;
  if (anime.rating === "Rx" || anime.genres?.some((g) => /^(hentai|erotica)$/i.test(g.name || g))) return null;
  const candidates = animeTitleCandidates(anime);
  const year = Number(anime.year || anime.aired?.prop?.from?.year) || null;
  const indexed = entries.map((entry) => ({ ...entry, strict: entry.name.toLowerCase().replace(/\s+/g, " "), exact: words(entry.name), canonical: canonical(entry.name) }));
  // Prefer the catalogue's exact spelling, then equivalent punctuation/accents,
  // then equivalent season notation. Try English before romaji and synonyms.
  for (const field of ["strict", "exact", "canonical"]) {
    for (const candidate of candidates) {
      const expectedYear = year || candidate.year;
      const sameName = indexed.filter((entry) => entry[field] && entry[field] === candidate[field] && compatibleFormat(anime, entry));
      const years = sameName.map((entry) => entry.year).filter(Boolean);
      const dated = sameName.filter((entry) => entry.year === expectedYear);
      let matches = sameName.filter((entry) => !expectedYear || !entry.year || entry.year === expectedYear);
      // A remake often shares its name with an undated original. Prefer an
      // explicitly matching year. If only a different year is indexed, do not
      // fall back to the undated original for a later title.
      if (expectedYear && dated.length) matches = dated;
      else if (expectedYear && years.length && expectedYear > Math.min(...years)) continue;
      const urls = new Set(matches.map((entry) => entry.url));
      if (urls.size === 1) return { title: matches[0].title, url: matches[0].url };
      if (urls.size > 1) return null;
    }
  }
  return null;
}

/** Shared index/metadata caches and single-flight requests across all visitors. */
export function createTokyoInsiderResolver({ cache = createUpstreamCache(), indexUrl = TOKYOINSIDER_INDEX_URL } = {}) {
  async function read(upstream, url, ttl, staleTtl, accept) {
    const result = await cache.get({
      upstream, url, ttl, staleTtl,
      limiterOptions: upstream === "tokyoinsider-index" ? { concurrency: 1, minIntervalMs: 1000 } : { concurrency: 2, minIntervalMs: 300 },
      headers: { Accept: accept, "User-Agent": "CrystalTears/1.0 (anime catalogue link resolver)" },
    });
    if (result.status === 404) return null;
    return Buffer.from(result.body).toString("utf8");
  }

  return async function resolveTokyoInsider(malId) {
    if (!Number.isSafeInteger(malId) || malId < 1 || malId > 10000000) return null;
    const [index, metadata] = await Promise.all([
      read("tokyoinsider-index", indexUrl, 86400, 604800, "text/html"),
      read("tenrai-api", `https://api.tenrai.org/v1/anime/${malId}/full`, 21600, 259200, "application/json"),
    ]);
    if (index === null || metadata === null) return null;
    const anime = JSON.parse(metadata)?.data;
    if (!anime || (anime.mal_id && Number(anime.mal_id) !== malId)) return null;
    const entries = parseTokyoInsiderIndex(index);
    // Never turn an outage/challenge page into a successful "not in catalogue" answer.
    if (!entries.length) throw Object.assign(new Error("TokyoInsider returned no usable series index."), { status: 503 });
    return matchTokyoInsider(anime, entries);
  };
}
