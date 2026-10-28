// Public catalogue only. Never send OAuth tokens through this module.
import { apiFetch } from "./network.js";
const memory = new Map(),
  pending = new Map();
let cooldown = 0,
  proxyUntil = 0;
const STORE = "ct-public-catalogue-v6",
  TTL = 60 * 60 * 1000,
  STALE = 7 * 86400000;
function stored() {
  try {
    return JSON.parse(localStorage.getItem(STORE) || "{}");
  } catch {
    return {};
  }
}
function write(key, item) {
  try {
    const all = stored();
    all[key] = item;
    const limited = Object.fromEntries(
      Object.entries(all)
        .sort((a, b) => b[1].at - a[1].at)
        .slice(0, 18),
    );
    localStorage.setItem(STORE, JSON.stringify(limited));
  } catch {}
}
function cacheKey(query, variables) {
  return JSON.stringify([query, variables]);
}
function announce(message) {
  window.dispatchEvent(
    new CustomEvent("ct-catalogue-notice", { detail: message }),
  );
}
export async function publicCatalogue(query, variables = {}, options = {}) {
  const key = cacheKey(query, variables),
    saved =
      memory.get(key) || (options.persist === false ? null : stored()[key]);
  if (saved && Date.now() - saved.at < TTL) return saved.data;
  if (pending.has(key)) return pending.get(key);
  const work = (async () => {
    try {
      if (Date.now() < cooldown)
        throw Error(
          "AniList is rate-limiting requests. Please wait about a minute before retrying.",
        );
      const init = {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(18000),
      };
      let r;
      if (Date.now() < proxyUntil) r = await apiFetch("/api/anilist", init);
      else
        try {
          r = await fetch("https://graphql.anilist.co", init);
        } catch (e) {
          // Only network/CORS failures switch to the backend, never a 429 rate-limit response.
          proxyUntil = Date.now() + 5 * 60000;
          r = await apiFetch("/api/anilist", {
            ...init,
            signal: AbortSignal.timeout(18000),
          });
        }
      const d = await r.json();
      if (r.status === 429 || d.errors?.some((e) => e.status === 429)) {
        cooldown =
          Date.now() +
          Math.min(
            300,
            Math.max(30, Number(r.headers.get("Retry-After")) || 60),
          ) *
            1000;
        throw Error(
          "AniList is rate-limiting requests. Please wait about a minute before retrying.",
        );
      }
      if (!r.ok || d.errors || !d.data)
        throw Error(
          d.error ||
            d.errors?.[0]?.message ||
            "AniList is temporarily unavailable. Please retry shortly.",
        );
      const item = { data: d.data, at: Date.now() };
      memory.set(key, item);
      if(memory.size>80)memory.delete(memory.keys().next().value);
      if (options.persist !== false) write(key, item);
      return d.data;
    } catch (e) {
      if (saved && Date.now() - saved.at < STALE) {
        announce(
          "AniList is unavailable right now. Showing previously loaded catalogue information.",
        );
        return saved.data;
      }
      throw e;
    }
  })();
  pending.set(key, work);
  try {
    return await work;
  } finally {
    pending.delete(key);
  }
}
