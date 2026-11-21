import { apiJson } from "./network.js";

const TTL = 60 * 60 * 1000;
const MAX_ENTRIES = 200;

export function validTokyoInsiderUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === "https://www.tokyoinsider.com" &&
      !url.search && !url.hash && !url.username && !url.password &&
      /^\/anime\/[a-z0-9#@_-]+\/[^/]+\/?$/i.test(url.pathname) &&
      !/(^|\/)\.\.?(\/|$)/.test(url.pathname) &&
      !/%(2f|5c|00)/i.test(url.pathname);
  } catch { return false; }
}

function lookupUrl(malId, hints) {
  const base = `/api/downloads/tokyoinsider/${malId}`;
  const params = [];
  const add = (key, value) => {
    if (value === undefined || value === null || value === "") return;
    params.push(`${key}=${encodeURIComponent(String(value).slice(0, 500))}`);
  };
  add("english", hints?.english);
  add("romaji", hints?.romaji);
  add("native", hints?.native);
  add("format", hints?.format);
  add("year", hints?.year);
  const synonyms = (Array.isArray(hints?.synonyms) ? hints.synonyms : []).filter(v => typeof v === "string").slice(0, 12).map(v => v.slice(0, 100));
  if (synonyms.length) params.push(`synonyms=${encodeURIComponent(JSON.stringify(synonyms))}`);
  return params.length ? `${base}?${params.join("&")}` : base;
}

/** Session cache; failures are not cached, so reopening the title can retry. */
export function createTokyoInsiderLoader({ request = apiJson, now = () => Date.now() } = {}) {
  const cache = new Map();
  const pending = new Map();
  return function loadTokyoInsider(malId, hints = null) {
    if (!Number.isSafeInteger(malId) || malId < 1) return Promise.resolve(null);
    // Metadata hydrates after opening a title. A cached early miss must not mask
    // a later match with English/Japanese aliases or a corrected format/year.
    const key = lookupUrl(malId, hints);
    const hit = cache.get(key);
    if (hit && now() - hit.at < TTL) return Promise.resolve(hit.download);
    if (pending.has(key)) return pending.get(key);
    const work = request(key, { timeout: 25000 })
      .then((response) => {
        const match = response?.download;
        const download = match && typeof match.title === "string" && validTokyoInsiderUrl(match.url)
          ? { title: match.title, url: match.url } : null;
        cache.delete(key);
        cache.set(key, { download, at: now() });
        while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value);
        return download;
      })
      .catch(() => null)
      .finally(() => pending.delete(key));
    pending.set(key, work);
    return work;
  };
}

export const loadTokyoInsider = createTokyoInsiderLoader();
