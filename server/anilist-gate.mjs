// Shared AniList budget for this server. Every visitor's AniList request goes out from the same
// IP, so the rate limit is shared by everyone. This module keeps the server under that limit
// (queueing briefly instead of failing), honours Retry-After after a 429, and keeps the cache
// from being wiped all at once.

export const ANILIST_BUSY = "AniList is busy right now. Please try again in a moment.";

export function createAnilistGate({
  maxPerWindow = 20,
  windowMs = 60000,
  maxWaitMs = 12000,
  now = () => Date.now(),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  const sent = [];
  let blockedUntil = 0;

  const busy = () =>
    Object.assign(new Error(ANILIST_BUSY), { status: 429, publicMessage: ANILIST_BUSY });

  // Waits for a free slot. Throws a friendly 429 if no slot opens within maxWaitMs.
  async function acquire() {
    const deadline = now() + maxWaitMs;
    for (;;) {
      const t = now();
      if (t < blockedUntil) {
        if (blockedUntil > deadline) throw busy();
        await sleep(blockedUntil - t);
        continue;
      }
      while (sent.length && sent[0] <= t - windowMs) sent.shift();
      if (sent.length < maxPerWindow) {
        sent.push(t);
        return;
      }
      const wait = sent[0] + windowMs - t;
      if (t + wait > deadline) throw busy();
      await sleep(wait);
    }
  }

  // Called after AniList answers 429: no request goes out until the Retry-After window passes.
  function backOff(seconds) {
    const capped = Math.min(Math.max(Number(seconds) || 60, 1), 65);
    blockedUntil = Math.max(blockedUntil, now() + capped * 1000);
  }

  return { acquire, backOff };
}

// Cache for public AniList results. Expired entries are kept so they can be served when AniList
// is busy (stale data beats an error). When the cache is full, the oldest entry is evicted
// one at a time instead of clearing everything.
export function createCache({ max = 500, now = () => Date.now() } = {}) {
  const stored = new Map();
  const pending = new Map();

  // force: skip a fresh entry if it is older than minAge (a user pressed Refresh). Stops spam
  // without ignoring the request. Failures still fall back to the last known answer.
  return async function cached(key, ttl, loader, { force = false, minAge = 20000 } = {}) {
    const hit = stored.get(key);
    if (hit && hit.expires > now()) {
      const age = now() - hit.stored;
      if (!force || age < minAge) return hit.value;
    }
    if (pending.has(key)) return pending.get(key);

    const promise = loader()
      .then(
        (value) => {
          stored.delete(key);
          stored.set(key, { value, expires: now() + ttl, stored: now() });
          while (stored.size > max) stored.delete(stored.keys().next().value);
          return value;
        },
        (error) => {
          if (hit) return hit.value; // serve the last known answer while upstream is failing
          throw error;
        },
      )
      .finally(() => pending.delete(key));

    pending.set(key, promise);
    return promise;
  };
}
