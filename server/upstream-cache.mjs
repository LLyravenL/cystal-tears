// Shared server-side cache for third-party catalogue APIs (Tenrai, TMDB).
// - One cache serves every visitor, so each upstream URL is fetched once per TTL.
// - Identical requests that arrive together share one upstream call.
// - Each upstream has its own limiter (concurrency and minimum spacing), so the server
//   stays inside that API's rate limit and queues briefly instead of failing.
// - A 429 from upstream pauses that upstream for its Retry-After (capped).
// - When upstream fails or is paused, a stale copy is served while it is still within staleTtl.

export function createLimiter({
  concurrency = 2,
  minIntervalMs = 0,
  now = () => Date.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
} = {}) {
  let active = 0;
  let nextStart = 0;
  let blockedUntil = 0;
  let scheduled = false;
  const queue = [];

  function pump() {
    while (queue.length && active < concurrency) {
      const wait = Math.max(nextStart, blockedUntil) - now();
      if (wait > 0) {
        if (!scheduled) {
          scheduled = true;
          setTimer(() => {
            scheduled = false;
            pump();
          }, wait);
        }
        return;
      }
      const job = queue.shift();
      active++;
      nextStart = now() + minIntervalMs;
      job().finally(() => {
        active--;
        pump();
      });
    }
  }

  return {
    run(job) {
      return new Promise((resolve, reject) => {
        queue.push(() => job().then(resolve, reject));
        pump();
      });
    },
    backOff(ms) {
      blockedUntil = Math.max(blockedUntil, now() + ms);
    },
  };
}

const httpError = (status, message, extra = {}) =>
  Object.assign(new Error(message), { status, ...extra });

export function createUpstreamCache({
  max = 2000,
  maxBodyBytes = 2_000_000,
  timeoutMs = 15000,
  now = () => Date.now(),
  fetchImpl = (url, init) => fetch(url, init),
} = {}) {
  const store = new Map(); // key -> { status, contentType, body, freshUntil, staleUntil }
  const pending = new Map();
  const limiters = new Map();

  function limiterFor(name, options) {
    if (!limiters.has(name)) limiters.set(name, createLimiter({ ...options, now }));
    return limiters.get(name);
  }

  async function fetchUpstream(limiter, url, headers) {
    return limiter.run(async () => {
      const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      const body = Buffer.from(await res.arrayBuffer());
      return { res, body };
    });
  }

  // Returns { status, contentType, body, cache } where cache is HIT, MISS or STALE.
  // Throws an Error with .status (429 when paused, 502 when no copy can be served).
  async function get({ upstream, url, ttl, staleTtl, limiterOptions = {}, headers = {} }) {
    const hit = store.get(url);
    if (hit && hit.freshUntil > now()) return { ...hit, cache: "HIT" };
    if (pending.has(url)) return pending.get(url);

    const limiter = limiterFor(upstream, limiterOptions);
    const load = (async () => {
      try {
        const { res, body } = await fetchUpstream(limiter, url, headers);
        if (res.status === 429) {
          const seconds = Math.min(Math.max(Number(res.headers.get("retry-after")) || 30, 1), 65);
          limiter.backOff(seconds * 1000);
          throw httpError(429, "Upstream is rate limiting", { retryAfter: seconds });
        }
        if (res.status !== 200 && res.status !== 404) throw httpError(502, `Upstream answered ${res.status}`);
        const entry = {
          status: res.status,
          contentType: res.headers.get("content-type") || "application/json",
          body,
          freshUntil: now() + (res.status === 404 ? Math.min(ttl, 600) : ttl) * 1000,
          staleUntil: now() + staleTtl * 1000,
        };
        if (body.length <= maxBodyBytes) {
          store.delete(url);
          store.set(url, entry);
          while (store.size > max) store.delete(store.keys().next().value);
        }
        return { ...entry, cache: "MISS" };
      } catch (error) {
        if (hit && hit.staleUntil > now()) return { ...hit, cache: "STALE" };
        throw error.status ? error : httpError(502, error.message || "Upstream unavailable");
      }
    })();
    pending.set(url, load);
    load.then(
      () => pending.delete(url),
      () => pending.delete(url),
    );
    return load;
  }

  return { get, size: () => store.size };
}
