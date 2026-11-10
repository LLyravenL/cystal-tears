// Shared AniList budget for this server. Every visitor's AniList request goes out from the same
// IP, so the rate limit is shared by everyone. This module keeps the server under that limit
// (queueing briefly instead of failing), honours Retry-After after a 429, and keeps the cache
// from being wiped all at once.
import { readFileSync, renameSync, writeFileSync } from "node:fs";

export const ANILIST_BUSY = "AniList is busy right now. Please try again in a moment.";

export function createAnilistGate({
  maxPerWindow = 20,
  // Background work (the For You crawl) is never allowed to touch this reserve, so a person
  // signing in, loading a profile or saving never queues behind prefetching.
  interactiveReserve = 8,
  // Hard ceiling for background work in a window, even when the site is otherwise idle.
  backgroundMaxPerWindow = 12,
  windowMs = 60000,
  maxWaitMs = 12000,
  // Prefetching may wait longer than a person would: it is happy to queue, a login screen is not.
  backgroundMaxWaitMs = 25000,
  now = () => Date.now(),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  const sent = [];
  const background = [];
  let blockedUntil = 0;

  const busy = () =>
    Object.assign(new Error(ANILIST_BUSY), { status: 429, publicMessage: ANILIST_BUSY });

  const trim = (list, t) => {
    while (list.length && list[0] <= t - windowMs) list.shift();
  };

  // Waits for a free slot. Throws a friendly 429 if no slot opens within maxWaitMs.
  // `lane` is "interactive" (someone is waiting for this) or "background" (prefetching).
  async function acquire(lane = "interactive") {
    const isBackground = lane === "background";
    const deadline = now() + (isBackground ? backgroundMaxWaitMs : maxWaitMs);
    for (;;) {
      const t = now();
      if (t < blockedUntil) {
        if (blockedUntil > deadline) throw busy();
        await sleep(blockedUntil - t);
        continue;
      }
      trim(sent, t);
      trim(background, t);
      const totalRoom = sent.length < maxPerWindow;
      // Background may use what is left over, but must leave the reserve free for people.
      const reserve = Math.min(interactiveReserve, Math.max(1, Math.floor(maxPerWindow / 2)));
      const laneRoom = !isBackground
        || (background.length < backgroundMaxPerWindow
          && sent.length < Math.max(1, maxPerWindow - reserve));
      if (totalRoom && laneRoom) {
        sent.push(t);
        if (isBackground) background.push(t);
        return;
      }
      // Wait for whichever limit is the binding one.
      let wait = Infinity;
      if (!totalRoom) wait = Math.min(wait, sent[0] + windowMs - t);
      if (!laneRoom) wait = Math.min(wait, background[0] + windowMs - t);
      if (!Number.isFinite(wait)) wait = windowMs;
      const delay = Math.max(1, wait);
      if (t + delay > deadline) throw busy();
      await sleep(delay);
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
//
// With `file`, the cache is also written to disk and read back on start. That is what keeps a
// shared AniList budget alive across deploys, restarts and a host that sleeps when idle: a new
// process answers from yesterday's copy instead of spending its first requests on titles it
// already knew. The file is written atomically, debounced, and never allowed to fail a request.
export function createCache({
  max = 500,
  now = () => Date.now(),
  file = "",
  writeDelayMs = 500,
  // A ceiling on the file as well as on the number of entries: one profile list is a hundred
  // kilobytes, and an unbounded file is a slow start on a small host.
  maxBytes = 8 * 1024 * 1024,
  maxAgeMs = 30 * 86400000,
  log = () => {},
} = {}) {
  const stored = new Map();
  const pending = new Map();

  if (file) {
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8"));
      const entries = Array.isArray(parsed) ? parsed : [];
      for (const entry of entries) {
        if (!entry || typeof entry.key !== "string" || !("value" in entry)) continue;
        const storedAt = Number(entry.stored);
        if (!Number.isFinite(storedAt) || storedAt <= 0) continue;
        if (storedAt < now() - maxAgeMs) continue; // old enough to be noise, not a fallback
        stored.set(entry.key, {
          value: entry.value,
          expires: Number(entry.expires) || 0,
          stored: storedAt,
        });
      }
      // Oldest first, so a cache that outgrew its limit while the file was away is trimmed the
      // same way a live one would be.
      while (stored.size > max) stored.delete(stored.keys().next().value);
    } catch {
      // No file yet, or it is unreadable: start empty rather than crash.
    }
  }

  let writeTimer = null;
  const flush = () => {
    writeTimer = null;
    if (!file) return;
    try {
      const out = [];
      for (const [key, entry] of stored) {
        out.push({ key, value: entry.value, expires: entry.expires, stored: entry.stored });
      }
      let body = JSON.stringify(out);
      // Newest first would be the wrong cut: the oldest entries are the ones worth losing.
      while (body.length > maxBytes && out.length > 1) {
        out.splice(0, Math.max(1, Math.floor(out.length / 4)));
        body = JSON.stringify(out);
      }
      const temp = `${file}.tmp`;
      writeFileSync(temp, body);
      renameSync(temp, file); // atomic: a crash mid-write cannot corrupt the cache
    } catch (error) {
      log(`AniList cache could not write ${file}: ${error.message}`);
    }
  };
  const schedule = () => {
    if (!file || writeTimer) return;
    writeTimer = setTimeout(flush, writeDelayMs);
    if (typeof writeTimer.unref === "function") writeTimer.unref();
  };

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
          schedule();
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
