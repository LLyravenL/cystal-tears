// Remembers which episodes of a title the visitor has opened. Stored locally
// per MAL id; no account sync and no external requests. The UI shows these as a
// small diagonal bronze thread on the left edge of an episode card, rendered as
// a real element so it also appears in browsers that skip button pseudo-elements.

const STORE = "ct-visited-episodes-v1";
export const MAX_TITLES = 30;
export const MAX_EPISODES = 2000;

function normalizeId(id) {
  const n = Number(id);
  return Number.isSafeInteger(n) && n > 0 ? String(n) : null;
}

function normalizeEpisode(episode) {
  const n = Number(episode);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function safeStore(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function readVisitedStore() {
  try {
    if (typeof window === "undefined" || !window.localStorage) return {};
    return safeStore(JSON.parse(window.localStorage.getItem(STORE) || "{}"));
  } catch {
    return {};
  }
}

/** Unique, valid episode numbers for one anime, in visit order. */
export function visitedEpisodeList(store, malId) {
  const id = normalizeId(malId);
  if (!id) return [];
  const raw = Array.isArray(safeStore(store)[id]?.episodes) ? safeStore(store)[id].episodes : [];
  const seen = new Set();
  const out = [];
  for (const value of raw) {
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < 1 || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
  }
  return out;
}

export function visitedNumbers(store, malId) {
  return new Set(visitedEpisodeList(store, malId));
}

/** Pure update: add one episode, dedupe, cap history, and keep recent titles. */
export function withVisitedEpisode(store, malId, episode, now = Date.now()) {
  const base = safeStore(store);
  const id = normalizeId(malId);
  const ep = normalizeEpisode(episode);
  if (!id || !ep) return base;

  const numbers = visitedEpisodeList(base, id);
  if (numbers.includes(ep)) return base;
  numbers.push(ep);
  const capped = numbers.slice(-MAX_EPISODES);
  const next = { ...base, [id]: { at: now, episodes: capped } };
  return Object.fromEntries(
    Object.entries(next)
      .sort((a, b) => (Number(b[1]?.at) || 0) - (Number(a[1]?.at) || 0))
      .slice(0, MAX_TITLES),
  );
}

export function loadVisitedEpisodes(malId) {
  return visitedNumbers(readVisitedStore(), malId);
}

export function markVisitedEpisode(malId, episode) {
  const id = normalizeId(malId);
  const ep = normalizeEpisode(episode);
  if (!id || !ep) return new Set();
  const store = readVisitedStore();
  const next = withVisitedEpisode(store, id, ep);
  try {
    if (typeof window !== "undefined" && window.localStorage && next !== store) {
      window.localStorage.setItem(STORE, JSON.stringify(next));
    }
  } catch {
    // Private browsing / quota errors must not break playback.
  }
  return visitedNumbers(next, id);
}
