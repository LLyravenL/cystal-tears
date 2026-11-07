// src/gifs.js
// GIF search for the Watch2Gether chat, powered by KLIPY.
//
// Google shut the Tenor API down on 30 June 2026, so this talks to KLIPY instead — free, and the
// service Discord, WhatsApp and Bluesky migrated to. The key comes from the build
// (VITE_KLIPY_API_KEY) or, when that is missing, from the key the owner pastes into the chat panel
// itself, so the feature works on a deployment that was never given a key at build time.
//
// Requests go through the same-origin /klipy-api proxy so older Android WebViews never open a
// third-party TLS connection themselves. KLIPY's partner terms ask for direct client calls and
// prior approval for proxying, which is worth an email if this ever becomes a public app.
//
// A GIF is sent as a plain URL in the message text, which keeps the room protocol unchanged (and
// old clients still see a link). Only KLIPY's media hosts are ever rendered, so a message can
// never turn the chat into a request for some other host.
import { xhrJson } from "./xhr.js";

const MEMORY_TTL = 5 * 60 * 1000;
const KEY_STORAGE = "ct-gif-key-klipy";
const CUSTOMER_STORAGE = "ct-gif-customer";
const memory = new Map();

/** Everything about the one provider we use. */
export const GIF_PROVIDER = {
  label: "KLIPY",
  proxied: "/klipy-api",
  env: "VITE_KLIPY_API_KEY",
  keyPage: "https://partner.klipy.com/api-keys",
  credit: "GIFs by KLIPY",
};

const storage = () => {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
};

/**
 * The KLIPY key. The build-time value wins; otherwise the one saved in this browser is used.
 * @returns {string}
 */
export function gifKey() {
  try {
    const built = String(import.meta.env?.[GIF_PROVIDER.env] || "").trim();
    if (built) return built;
  } catch {
    // Not running under Vite (tests, plain node): fall through to the saved key.
  }
  try {
    return String(storage()?.getItem(KEY_STORAGE) || "").trim();
  } catch {
    return "";
  }
}

/** True when a key exists, i.e. when searches can actually run. */
export function gifEnabled() {
  return Boolean(gifKey());
}

/** True when the panel should ask for a key instead of searching. */
export function gifNeedsKey() {
  return !gifKey();
}

/**
 * Saves (or, with an empty value, clears) a key for this browser.
 * @param {string} value
 * @returns {boolean} whether it was stored
 */
export function setGifKey(value) {
  const key = String(value == null ? "" : value).trim();
  const store = storage();
  if (!store) return false;
  try {
    if (key) store.setItem(KEY_STORAGE, key);
    else store.removeItem(KEY_STORAGE);
  } catch {
    return false;
  }
  memory.clear(); // A different key is a different quota, so nothing cached is worth keeping.
  return true;
}

/** A stable per-browser id, which KLIPY uses for personalisation and its recent list. */
export function gifCustomerId() {
  const store = storage();
  let existing = null;
  try {
    existing = store?.getItem(CUSTOMER_STORAGE) || null;
  } catch {
    existing = null;
  }
  if (existing) return existing;
  const fresh = `ct-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
  try {
    store?.setItem(CUSTOMER_STORAGE, fresh);
  } catch {
    // Private mode: a fresh id per session is harmless.
  }
  return fresh;
}

// KLIPY media hosts, plus Tenor's — so GIFs sent before the Tenor shutdown still render as
// pictures instead of raw links.
const GIF_HOSTS = [
  "static.klipy.com",
  "static1.klipy.com",
  "static2.klipy.com",
  "media.tenor.com",
  "media1.tenor.com",
  "c.tenor.com",
  "media.tenor.co",
];

/**
 * The GIF URL inside a chat message, or "" when the message is ordinary text.
 * Accepted only when it is https, on a known GIF host, and points at an image.
 * @param {string} text
 * @param {string[]} hosts
 */
export function gifUrl(text, hosts = GIF_HOSTS) {
  const value = String(text == null ? "" : text).trim();
  if (!/^https:\/\//i.test(value) || value.length > 400) return "";
  try {
    const url = new URL(value);
    if (hosts.indexOf(url.hostname.toLowerCase()) < 0) return "";
    return /\.(gif|webp)$/i.test(url.pathname) ? url.href : "";
  } catch {
    return "";
  }
}

/** One KLIPY item -> a chat card, or null when it has no usable GIF. */
function klipyCard(item) {
  const file = (item && item.file) || {};
  const pick = (bucket) => file[bucket]?.gif || null;
  const full = pick("hd") || pick("md") || pick("sm") || pick("xs");
  const gif = gifUrl(full && full.url);
  if (!gif) return null;
  const small = pick("sm") || pick("xs") || pick("md");
  return {
    id: String(item.slug || item.id || gif),
    title: item.title || "GIF",
    gif,
    preview: gifUrl(small && small.url) || gif,
    width: Number(full.width) || 0,
    height: Number(full.height) || 0,
  };
}

/**
 * KLIPY payload -> [{ id, title, gif, preview, width, height }]. Pure, so it can be tested.
 * Accepts both the native shape (`{ data: { data: [...] } }`) and a flat `results` array.
 * @param {any} payload
 */
export function mapGifResults(payload) {
  if (!payload) return [];
  const nested = payload.data && Array.isArray(payload.data.data) ? payload.data.data : [];
  const items = nested.length ? nested : payload.results && Array.isArray(payload.results) ? payload.results : [];
  return items.map(klipyCard).filter(Boolean);
}

/** Builds the request URL. Exported so its shape can be asserted in tests. */
export function gifSearchUrl(query, key, { limit = 18 } = {}) {
  const trimmed = String(query || "").trim();
  const params = new URLSearchParams({
    page: "1",
    per_page: String(limit),
    content_filter: "high",
    locale: "us",
    customer_id: gifCustomerId(),
  });
  if (trimmed) params.set("q", trimmed);
  const endpoint = trimmed ? "search" : "trending";
  return `${GIF_PROVIDER.proxied}/api/v1/${encodeURIComponent(key)}/gifs/${endpoint}?${params.toString()}`;
}

/**
 * Searches KLIPY. An empty query returns trending GIFs, so the panel has something to show before
 * anyone types. Results are cached for five minutes per query.
 * @param {string} query
 * @param {{limit?: number}} options
 * @returns {Promise<Array<object>>}
 */
export async function searchGifs(query, options = {}) {
  const key = gifKey();
  if (!key) return [];
  const limit = options.limit || 18;
  const trimmed = String(query || "").trim();
  const cacheKey = `${trimmed.toLowerCase()}|${limit}`;
  const hit = memory.get(cacheKey);
  if (hit && Date.now() - hit.at < MEMORY_TTL) return hit.gifs;

  const payload = await xhrJson(gifSearchUrl(trimmed, key, { limit }), {
    headers: { Accept: "application/json" },
    timeout: 15000,
  });
  const gifs = mapGifResults(payload);
  memory.set(cacheKey, { at: Date.now(), gifs });
  return gifs;
}
