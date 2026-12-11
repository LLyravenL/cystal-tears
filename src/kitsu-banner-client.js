import { apiJson } from "./network.js";

const CACHE_PREFIX = "ct-kitsu-banner-v2:";
const CACHE_TTL = 7 * 86400_000;
const REQUEST_TIMEOUT = 30000;
const memory = new Map();
const pending = new Map();

function browserStorage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

function validCache(entry, now) {
  return entry && typeof entry.url === "string" && entry.url.length > 0
    && Number.isFinite(Number(entry.savedAt)) && now - Number(entry.savedAt) < CACHE_TTL;
}

export function readKitsuBannerCache(key, { storage = browserStorage(), now = Date.now() } = {}) {
  if (!key) return "";
  const inMemory = memory.get(key);
  if (validCache(inMemory, now)) return inMemory.url;
  try {
    const entry = JSON.parse(storage?.getItem(CACHE_PREFIX + key) || "null");
    if (!validCache(entry, now)) return "";
    memory.set(key, entry);
    return entry.url;
  } catch { return ""; }
}

function saveKitsuBanner(key, url, { storage = browserStorage(), now = Date.now() } = {}) {
  if (!key || typeof url !== "string" || !url.trim()) return;
  const entry = { url: url.trim(), savedAt: now };
  memory.set(key, entry);
  try { storage?.setItem(CACHE_PREFIX + key, JSON.stringify(entry)); } catch { /* The memory cache still works in this tab. */ }
}

export function loadKitsuBanner(key, { request = apiJson, timeout = REQUEST_TIMEOUT, storage = browserStorage() } = {}) {
  if (!key) return Promise.resolve("");
  const cached = readKitsuBannerCache(key, { storage });
  if (cached) return Promise.resolve(cached);
  if (pending.has(key)) return pending.get(key);

  const work = request(`/api/kitsu/banner?${key}`, { timeout })
    .then((result) => {
      const url = typeof result?.banner === "string" ? result.banner.trim() : "";
      // Empty/unmapped results are deliberately not cached: a temporarily partial upstream
      // response must not pin the forest fallback for a week or suppress the next open retry.
      if (url) saveKitsuBanner(key, url, { storage });
      return url;
    })
    .finally(() => { pending.delete(key); });
  pending.set(key, work);
  return work;
}
