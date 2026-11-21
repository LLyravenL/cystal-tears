// Resolve title-page downloads against TokyoInsider's actual series catalogue.
// No fuzzy/substring matching and no invented slugs: an uncertain match must not
// send a sequel, remake or movie to the original series' download page.
import { readFileSync } from "node:fs";
import { createUpstreamCache } from "./upstream-cache.mjs";

export const TOKYOINSIDER_ORIGIN = "https://www.tokyoinsider.com";
export const TOKYOINSIDER_INDEX_URL = `${TOKYOINSIDER_ORIGIN}/anime/list`;
export const TOKYOINSIDER_AUTOCOMPLETE_URL = `${TOKYOINSIDER_ORIGIN}/upload/autocomplete.js`;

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
    // Keep the href supplied by the catalogue, including punctuation and its letter bucket.
    if (url.protocol !== "https:" || url.origin !== TOKYOINSIDER_ORIGIN || url.search || url.hash || url.username || url.password) return null;
    if (!/^\/anime\/[a-z0-9#@_-]+\/[^/]+\/?$/i.test(url.pathname)) return null;
    const slug = url.pathname.split("/")[3];
    if (!slug || slug === "." || slug === ".." || /%(2f|5c|00)/i.test(slug)) return null;
    url.pathname = url.pathname.replace(/\/$/, "");
    return url.href;
  } catch { return null; }
}

function catalogEntry(title, url, extra = {}) {
  const safeUrl = seriesUrl(url);
  const name = String(title || "").normalize("NFKC").trim();
  if (!safeUrl || !name || name.length > 500) return null;
  const info = titleInfo(name);
  return { title: name, url: safeUrl, name: info.title, format: info.format, year: info.year, ...extra };
}

/** Parse the full HTML index rows, not episode links in the sidebar. */
export function parseTokyoInsiderIndex(html) {
  const entries = [];
  const seen = new Set();
  // The index puts each series anchor inside a c_h2 / c_h2b row. Allow nested
  // inline markup and whitespace instead of requiring the anchor to be first.
  const row = /<div\b[^>]*class\s*=\s*["'][^"']*\bc_h2(?:b)?\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi;
  for (const match of String(html || "").matchAll(row)) {
    const anchor = /<a\b([^>]*)>([\s\S]*?)<\/a>/i.exec(match[1]);
    if (!anchor) continue;
    const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(anchor[1]);
    const entry = catalogEntry(textContent(anchor[2]), href?.[1] ?? href?.[2] ?? href?.[3] ?? "");
    if (!entry || seen.has(entry.url)) continue;
    seen.add(entry.url);
    entries.push(entry);
  }
  return entries;
}

function decodeJsString(raw) {
  if (!raw) return null;
  if (raw[0] === '"') {
    try { return JSON.parse(raw); } catch { return null; }
  }
  if (raw[0] !== "'") return null;
  return raw.slice(1, -1).replace(/\\(u[0-9a-f]{4}|x[0-9a-f]{2}|[\s\S])/gi, (_, esc) => {
    if (esc[0] === "u" || esc[0] === "x") {
      const code = parseInt(esc.slice(1), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : esc;
    }
    return ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v", "0": "\0" })[esc] ?? esc;
  });
}

/** Parse TokyoInsider's own autocomplete catalogue: [title, seriesPath] pairs. */
export function parseTokyoInsiderAutocomplete(script) {
  const entries = [];
  const seen = new Set();
  const pair = /\[\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')\s*,\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')\s*\]/g;
  for (const match of String(script || "").matchAll(pair)) {
    const title = decodeJsString(match[1]);
    const path = decodeJsString(match[2]);
    const entry = catalogEntry(title, path || "");
    if (!entry || seen.has(entry.url)) continue;
    seen.add(entry.url);
    entries.push(entry);
  }
  return entries;
}

function loadBundledCatalog() {
  try {
    const raw = JSON.parse(readFileSync(new URL("../data/tokyoinsider-catalog.json", import.meta.url), "utf8"));
    const entries = (Array.isArray(raw.entries) ? raw.entries : [])
      .map((e) => catalogEntry(e?.title, e?.url, Number.isSafeInteger(e?.malId) ? { malId: e.malId } : {}))
      .filter(Boolean);
    return { complete: raw.complete === true && entries.length > 0, entries };
  } catch {
    return { complete: false, entries: [] };
  }
}
const bundled = loadBundledCatalog();
export const BUNDLED_TOKYOINSIDER_ENTRIES = bundled.entries;
export const BUNDLED_TOKYOINSIDER_COMPLETE = bundled.complete;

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

// Some catalogue rows contain both the English and Japanese name in one label,
// e.g. "Earl and Fairy (Hakushaku to Yousei)". Never strip edition/season labels.
function catalogueNames(name) {
  const names = [name];
  const bilingual = /^(.+?)\s+\(([^()]+)\)$/.exec(name);
  if (bilingual && !/\d|\b(season|part|stage|sub|dub|english|japanese|version|edition|uncut|remaster|special|movie|ova|ona|tv)\b/i.test(bilingual[2])) {
    names.push(bilingual[1].trim(), bilingual[2].trim());
  }
  return names;
}

function matchKeys(name) {
  return { strict: name.toLowerCase().replace(/\s+/g, " "), exact: words(name), canonical: canonical(name), compact: canonical(name).replace(/\s+/g, "") };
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
    return { name, year: info.year, ...matchKeys(info.title) };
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
  // Pin exceptional identities to a MAL id, but always use a real catalogue URL.
  // The bare "Initial D (TV)" row is First Stage, never a later stage.
  const knownNames = Number(anime.mal_id) === 185 ? ["Initial D"] : [];
  for (const name of knownNames) candidates.push({name, ...matchKeys(name)});
  const indexed = entries.flatMap(entry => catalogueNames(entry.name).map(name => ({...entry, ...matchKeys(name)})));
  // Prefer the catalogue's exact spelling, then equivalent punctuation/accents,
  // then equivalent season notation. Try English before romaji and synonyms.
  for (const field of ["strict", "exact", "canonical", "compact"]) {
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

function hintToAnime(hint) {
  if (!hint || typeof hint !== "object") return null;
  const clean = (v, max = 500) => typeof v === "string" ? v.trim().slice(0, max) : "";
  const anime = {
    title: clean(hint.title || hint.romaji),
    title_english: clean(hint.english || hint.title_english),
    title_japanese: clean(hint.native || hint.title_japanese),
    title_synonyms: Array.isArray(hint.synonyms) ? hint.synonyms.filter(v => typeof v === "string").slice(0, 12).map(v => clean(v)) : [],
    type: clean(hint.format || hint.type, 30),
    year: Number(hint.year) || null,
    rating: clean(hint.rating, 20),
    genres: Array.isArray(hint.genres) ? hint.genres : undefined,
  };
  return animeTitleCandidates(anime).length ? anime : null;
}

/** Shared index/metadata caches and single-flight requests across all visitors. */
export function createTokyoInsiderResolver({
  cache = createUpstreamCache(),
  indexUrl = TOKYOINSIDER_INDEX_URL,
  autocompleteUrl = TOKYOINSIDER_AUTOCOMPLETE_URL,
  bundledEntries = BUNDLED_TOKYOINSIDER_ENTRIES,
  bundledComplete = BUNDLED_TOKYOINSIDER_COMPLETE,
} = {}) {
  async function read(upstream, url, ttl, staleTtl, accept) {
    const result = await cache.get({
      upstream, url, ttl, staleTtl,
      limiterOptions: upstream === "tenrai-api" ? { concurrency: 2, minIntervalMs: 300 } : { concurrency: 1, minIntervalMs: 1000 },
      headers: { Accept: accept, "User-Agent": "CrystalTears/1.0 (anime catalogue link resolver)" },
    });
    if (result.status === 404) return null;
    return Buffer.from(result.body).toString("utf8");
  }

  async function fullIndexEntries() {
    const html = await read("tokyoinsider-index", indexUrl, 86400, 604800, "text/html");
    const entries = parseTokyoInsiderIndex(html || "");
    if (!entries.length) throw Object.assign(new Error("TokyoInsider returned no usable full index."), {status:503});
    return entries;
  }

  async function remoteEntries() {
    let firstError = null;
    if (autocompleteUrl) {
      try {
        const script = await read("tokyoinsider-autocomplete", autocompleteUrl, 86400, 604800, "application/javascript");
        const entries = parseTokyoInsiderAutocomplete(script || "");
        if (entries.length) return {entries, fromAutocomplete:true};
      } catch (error) { firstError = error; }
    }
    try {
      return {entries:await fullIndexEntries(), fromAutocomplete:false};
    } catch (error) { firstError ??= error; }
    throw firstError || Object.assign(new Error("TokyoInsider returned no usable series catalogue."), { status: 503 });
  }

  async function resolveAnime(malId, hint) {
    const fallback = hintToAnime(hint);
    let metadata = null;
    try {
      const body = await read("tenrai-api", `https://api.tenrai.org/v1/anime/${malId}/full`, 21600, 259200, "application/json");
      if (body !== null) metadata = JSON.parse(body)?.data || null;
    } catch (error) {
      if (!fallback) throw error;
    }
    if (metadata?.mal_id && Number(metadata.mal_id) !== malId) return null;
    const anime = metadata ? {
      ...fallback, ...metadata,
      // A sparse metadata response must not erase names already on the title page.
      title_synonyms: [...new Set([
        ...(fallback?.title_synonyms || []), ...(metadata.title_synonyms || []),
        fallback?.title, fallback?.title_english, fallback?.title_japanese,
      ].filter(v => typeof v === "string" && v.trim()))],
    } : fallback;
    return anime && animeTitleCandidates(anime).length ? anime : null;
  }

  return async function resolveTokyoInsider(malId, hint = null) {
    if (!Number.isSafeInteger(malId) || malId < 1 || malId > 10000000) return null;
    const anime = await resolveAnime(malId, hint);
    if (!anime) return null;
    if (anime.rating === "Rx" || anime.genres?.some((g) => /^(hentai|erotica)$/i.test(g.name || g))) return null;

    const byId = bundledEntries.find((entry) => entry.malId === malId);
    if (byId) return { title: byId.title, url: byId.url };
    const local = matchTokyoInsider(anime, bundledEntries);
    if (local) return local;
    // A complete supplied catalogue is authoritative: absent titles stay hidden
    // without needing a live scrape. An incomplete seed catalogue still refreshes.
    if (bundledComplete) return null;

    const catalogue = await remoteEntries();
    const match = matchTokyoInsider(anime, catalogue.entries);
    if (match || !catalogue.fromAutocomplete) return match;
    // Autocomplete can be valid but incomplete/stale. A missing suggestion is
    // not evidence that the anime is absent from the authoritative full list.
    return matchTokyoInsider(anime, await fullIndexEntries());
  };
}
