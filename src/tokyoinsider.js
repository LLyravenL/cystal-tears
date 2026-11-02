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
  return params.length ? `${base}?${params.join("&")}` : base;
}

/** Session cache; failures are not cached, so reopening the title can retry. */
export function createTokyoInsiderLoader({ request = apiJson, now = () => Date.now() } = {}) {
  const cache = new Map();
  const pending = new Map();
  return function loadTokyoInsider(malId, hints = null) {
    if (!Number.isSafeInteger(malId) || malId < 1) return Promise.resolve(null);
    const hit = cache.get(malId);
    if (hit && now() - hit.at < TTL) return Promise.resolve(hit.download);
    if (pending.has(malId)) return pending.get(malId);
    const work = request(lookupUrl(malId, hints), { timeout: 25000 })
      .then((response) => {
        const match = response?.download;
        const download = match && typeof match.title === "string" && validTokyoInsiderUrl(match.url)
          ? { title: match.title, url: match.url } : null;
        cache.delete(malId);
        cache.set(malId, { download, at: now() });
        while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value);
        return download;
      })
      .catch(() => null)
      .finally(() => pending.delete(malId));
    pending.set(malId, work);
    return work;
  };
}

export const loadTokyoInsider = createTokyoInsiderLoader();
