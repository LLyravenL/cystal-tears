// src/gifs.js
// GIF search for the Watch2Gether chat.
//
// Google shut the Tenor API down on 30 June 2026, so this speaks to two providers that are still
// open: KLIPY (free, and what Discord, WhatsApp and Bluesky moved to) and GIPHY. KLIPY is the
// default because its free tier has no expiry; GIPHY is there because some people already hold a
// key. The provider can be swapped in the chat panel without a rebuild.
//
// Keys come from the build (VITE_KLIPY_API_KEY / VITE_GIPHY_API_KEY) or from the panel itself,
// which stores one per provider in localStorage. Requests go through a same-origin proxy so older
// Android WebViews never open a third-party TLS connection themselves — note that KLIPY's partner
// terms ask for direct client calls and prior approval for proxying, so a large public deployment
// should talk to them rather than lean on this route.
//
// A GIF is sent as a plain URL in the message text, which keeps the room protocol unchanged (and
// old clients still see a link). Only the providers' own media hosts are ever rendered, so a
// message can never turn the chat into a request for some other host.
import { xhrJson } from "./xhr.js";

const MEMORY_TTL = 5 * 60 * 1000;
const PROVIDER_STORAGE = "ct-gif-provider";
const KEY_PREFIX = "ct-gif-key-";
const CUSTOMER_STORAGE = "ct-gif-customer";
const memory = new Map();

/**
 * The two providers. `proxied` is the same-origin prefix (vite.config.js, Netlify `_redirects`,
 * Vercel rewrites and the Express catalogue proxy all forward it); `keyPage` is where an owner
 * gets a free key; `credit` is the attribution each of them asks for.
 */
export const GIF_PROVIDERS = {
  klipy: {
    id: "klipy",
    label: "KLIPY",
    proxied: "/klipy-api",
    env: "VITE_KLIPY_API_KEY",
    keyPage: "https://partner.klipy.com/api-keys",
    credit: "GIFs by KLIPY",
  },
  giphy: {
    id: "giphy",
    label: "GIPHY",
    proxied: "/giphy-api",
    env: "VITE_GIPHY_API_KEY",
    keyPage: "https://developers.giphy.com/dashboard/",
    credit: "Powered by GIPHY",
  },
};

const DEFAULT_PROVIDER = "klipy";

const storage = () => {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
};

const envValue = (name) => {
  try {
    return String(import.meta.env?.[name] || "").trim();
  } catch {
    return ""; // Not running under Vite (tests, plain node).
  }
};

/** "klipy" or "giphy" — whichever is selected, else whichever has a key, else the default. */
export function gifProvider() {
  let saved = null;
  try {
    saved = storage()?.getItem(PROVIDER_STORAGE) || null;
  } catch {
    saved = null; // Storage blocked: fall through to the key/default checks.
  }
  if (saved && GIF_PROVIDERS[saved]) return saved;
  for (const provider of Object.values(GIF_PROVIDERS)) {
    if (gifKey(provider.id)) return provider.id;
  }
  return DEFAULT_PROVIDER;
}

/** Selects a provider for this browser. */
export function setGifProvider(id) {
  if (!GIF_PROVIDERS[id]) return false;
  try {
    storage()?.setItem(PROVIDER_STORAGE, id);
  } catch {
    return false;
  }
  memory.clear();
  return true;
}

/** The active provider's definition. */
export function gifProviderInfo(id = gifProvider()) {
  return GIF_PROVIDERS[id] || GIF_PROVIDERS[DEFAULT_PROVIDER];
}

/** A provider's key: the build-time value wins, then the one saved in this browser. */
export function gifKey(id = gifProvider()) {
  const provider = gifProviderInfo(id);
  const built = envValue(provider.env);
  if (built) return built;
  try {
    return String(storage()?.getItem(KEY_PREFIX + provider.id) || "").trim();
  } catch {
    return "";
  }
}

/** Saves (or, with an empty value, clears) a key for one provider in this browser. */
export function setGifKey(value, id = gifProvider()) {
  const provider = gifProviderInfo(id);
  const key = String(value == null ? "" : value).trim();
  const store = storage();
  if (!store) return false;
  try {
    if (key) store.setItem(KEY_PREFIX + provider.id, key);
    else store.removeItem(KEY_PREFIX + provider.id);
  } catch {
    return false;
  }
  memory.clear(); // A different key is a different quota, so nothing cached is worth keeping.
  return true;
}

/** True when the active provider has a key, i.e. when searches can actually run. */
export function gifEnabled() {
  return Boolean(gifKey());
}

/** True when the panel should ask for a key instead of searching. */
export function gifNeedsKey() {
  return !gifKey();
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

// Media hosts that may be rendered inside a chat message. Tenor stays on the list so GIFs sent
// before the shutdown still show as pictures instead of raw links.
const GIF_HOSTS = [
  "static.klipy.com",
  "static1.klipy.com",
  "static2.klipy.com",
  "media.giphy.com",
  "media0.giphy.com",
  "media1.giphy.com",
  "media2.giphy.com",
  "media3.giphy.com",
  "media4.giphy.com",
  "i.giphy.com",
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
  const preview = gifUrl(small && small.url) || gif;
  return {
    id: String(item.slug || item.id || gif),
    title: item.title || "GIF",
    gif,
    preview,
    width: Number(full.width) || 0,
    height: Number(full.height) || 0,
  };
}

/** One GIPHY item -> a chat card, or null when it has no usable GIF. */
function giphyCard(item) {
  const images = (item && item.images) || {};
  const full = images.original || images.downsized || null;
  const gif = gifUrl(full && full.url);
  if (!gif) return null;
  const small = images.fixed_width_small || images.downsized_small || images.fixed_width || null;
  const preview = gifUrl(small && small.url) || gif;
  return {
    id: String(item.id || gif),
    title: item.title || (item.content_description || "GIF"),
    gif,
    preview,
    width: Number(full.width) || 0,
    height: Number(full.height) || 0,
  };
}

/**
 * Provider payload -> [{ id, title, gif, preview, width, height }]. Pure, so it can be tested.
 * @param {string} provider "klipy" | "giphy"
 * @param {any} payload
 */
export function mapGifResults(provider, payload) {
  if (!payload) return [];
  if (provider === "giphy") {
    const items = Array.isArray(payload.data) ? payload.data : [];
    return items.map(giphyCard).filter(Boolean);
  }
  const nested = payload.data && Array.isArray(payload.data.data) ? payload.data.data : [];
  const items = nested.length ? nested : payload.results && Array.isArray(payload.results) ? payload.results : [];
  return items.map(klipyCard).filter(Boolean);
}

/** Builds the request URL for a provider. Exported so the shape can be asserted in tests. */
export function gifSearchUrl(provider, query, key, { limit = 18 } = {}) {
  const trimmed = String(query || "").trim();
  const info = gifProviderInfo(provider);
  if (provider === "giphy") {
    const params = new URLSearchParams({
      api_key: key,
      limit: String(limit),
      rating: "pg-13",
      lang: "en",
    });
    if (trimmed) params.set("q", trimmed);
    return `${info.proxied}/v1/gifs/${trimmed ? "search" : "trending"}?${params.toString()}`;
  }
  const params = new URLSearchParams({
    page: "1",
    per_page: String(limit),
    content_filter: "high",
    locale: "us",
    customer_id: gifCustomerId(),
  });
  if (trimmed) params.set("q", trimmed);
  return `${info.proxied}/api/v1/${encodeURIComponent(key)}/gifs/${trimmed ? "search" : "trending"}?${params.toString()}`;
}

/**
 * Searches the active provider. An empty query returns trending GIFs, so the panel has something
 * to show before anyone types. Results are cached for five minutes per provider and query.
 * @param {string} query
 * @param {{limit?: number, provider?: string}} options
 * @returns {Promise<Array<object>>}
 */
export async function searchGifs(query, options = {}) {
  const provider = options.provider || gifProvider();
  const key = gifKey(provider);
  if (!key) return [];
  const limit = options.limit || 18;
  const trimmed = String(query || "").trim();
  const cacheKey = `${provider}|${trimmed.toLowerCase()}|${limit}`;
  const hit = memory.get(cacheKey);
  if (hit && Date.now() - hit.at < MEMORY_TTL) return hit.gifs;

  const payload = await xhrJson(gifSearchUrl(provider, trimmed, key, { limit }), {
    headers: { Accept: "application/json" },
    timeout: 15000,
  });
  const gifs = mapGifResults(provider, payload);
  memory.set(cacheKey, { at: Date.now(), gifs });
  return gifs;
}
