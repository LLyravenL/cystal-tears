// src/tenor.js
// GIF search for the Watch2Gether chat, powered by Tenor (Google).
//
// Requests go through the same-origin /tenor-api proxy so older Android WebViews never open a
// third-party TLS connection themselves. A key comes from the build (VITE_TENOR_API_KEY) or, when
// that is missing, from the key the owner pastes into the chat panel itself — so the GIF button is
// always there and the feature is usable on a deployment that was never given a key at build time.
//
// Only Tenor's own media hosts are ever rendered in a chat message. A GIF is sent as a plain
// URL in the message text, which keeps the room protocol unchanged (and old clients still see
// a link instead of a picture).
import { xhrJson } from "./xhr.js";

const TENOR_BASE = "/tenor-api";
const MEMORY_TTL = 5 * 60 * 1000;
const KEY_STORAGE = "ct-tenor-key";
const memory = new Map();

/** Where to send someone who needs a key. */
export const TENOR_KEY_PAGE = "https://developers.google.com/tenor/guides/quickstart";

/**
 * The Tenor key. The build-time value wins; otherwise the one saved in this browser is used, so
 * a deployment without VITE_TENOR_API_KEY can still be switched on from the chat panel.
 * @returns {string}
 */
export function tenorKey() {
  try {
    const built = import.meta.env?.VITE_TENOR_API_KEY;
    if (built) return String(built).trim();
  } catch {
    // Not running under Vite (tests, plain node): fall through to the saved key.
  }
  try {
    const saved = globalThis.localStorage?.getItem(KEY_STORAGE) || "";
    return saved.trim();
  } catch {
    return "";
  }
}

/** True when a key exists, i.e. when searches can actually run. */
export function tenorEnabled() {
  return Boolean(tenorKey());
}

/** True when the button is worth showing but the key still has to be supplied. */
export function tenorNeedsKey() {
  return !tenorKey();
}

/**
 * Saves (or, with an empty value, clears) a key for this browser.
 * @param {string} value
 * @returns {boolean} whether it was stored
 */
export function setTenorKey(value) {
  const key = String(value == null ? "" : value).trim();
  try {
    if (key) globalThis.localStorage.setItem(KEY_STORAGE, key);
    else globalThis.localStorage.removeItem(KEY_STORAGE);
  } catch {
    return false;
  }
  // A different key means a different account's quota, so nothing cached is worth keeping.
  memory.clear();
  return true;
}

// Tenor serves its media from these hosts (c.tenor.com is the legacy CDN).
const GIF_HOSTS = ["media.tenor.com", "media1.tenor.com", "c.tenor.com", "media.tenor.co"];

/**
 * The GIF URL inside a chat message, or "" when the message is ordinary text.
 * A pasted link is only accepted when it is https, hosted by Tenor, and points at an image,
 * so a message can never turn the room into a request for some other host.
 * @param {string} text
 * @param {string[]} hosts
 */
export function tenorGifUrl(text, hosts = GIF_HOSTS) {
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

/** Tenor v2 payload -> [{ id, title, gif, preview, width, height }]. Pure, so it can be tested. */
export function mapTenorResults(payload) {
  const results = payload && Array.isArray(payload.results) ? payload.results : [];
  const gifs = [];
  for (const item of results) {
    const formats = (item && item.media_formats) || {};
    const gif = tenorGifUrl(formats.gif && formats.gif.url);
    const tiny = tenorGifUrl(formats.tinygif && formats.tinygif.url);
    const still = tenorGifUrl(formats.gifpreview && formats.gifpreview.url);
    const full = gif || tiny;
    if (!full) continue;
    const dims = (formats.tinygif && formats.tinygif.dims) || [];
    gifs.push({
      id: String(item.id || full),
      title: item.content_description || "GIF",
      gif: full,
      preview: tiny || still || full,
      width: Number(dims[0]) || 0,
      height: Number(dims[1]) || 0,
    });
  }
  return gifs;
}

/**
 * Searches Tenor. An empty query returns the featured GIFs, so the panel has something to show
 * before anyone types. Results are cached for five minutes per query.
 * @param {string} query
 * @param {{limit?: number}} options
 * @returns {Promise<Array<object>>}
 */
export async function searchTenorGifs(query, options = {}) {
  const key = tenorKey();
  if (!key) return [];
  const limit = options.limit || 18;
  const trimmed = String(query || "").trim();
  const cacheKey = `${trimmed.toLowerCase()}|${limit}`;
  const hit = memory.get(cacheKey);
  if (hit && Date.now() - hit.at < MEMORY_TTL) return hit.gifs;

  const params = new URLSearchParams({
    key,
    limit: String(limit),
    media_filter: "tinygif,gif,gifpreview",
    contentfilter: "high",
    locale: "en_US",
  });
  if (trimmed) params.set("q", trimmed);
  const endpoint = trimmed ? "search" : "featured";
  const payload = await xhrJson(`${TENOR_BASE}/${endpoint}?${params.toString()}`, {
    headers: { Accept: "application/json" },
    timeout: 15000,
  });
  const gifs = mapTenorResults(payload);
  memory.set(cacheKey, { at: Date.now(), gifs });
  return gifs;
}
