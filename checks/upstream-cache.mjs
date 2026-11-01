// Checks for server/upstream-cache.mjs with a fake upstream. No network.
import assert from "node:assert/strict";
import { createUpstreamCache, createLimiter } from "../server/upstream-cache.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const json = (status, body, headers = {}) => ({
  status,
  headers: { get: (k) => headers[k.toLowerCase()] ?? null },
  arrayBuffer: async () => new TextEncoder().encode(typeof body === "string" ? body : JSON.stringify(body)).buffer,
});

// Clock and upstream script are controlled by the test.
function harness(script) {
  let t = 1_000_000;
  const calls = [];
  const cache = createUpstreamCache({
    now: () => t,
    fetchImpl: async (url) => {
      calls.push(url);
      const next = script.shift();
      if (typeof next === "function") return next(url);
      return next;
    },
  });
  return { cache, calls, advance: (ms) => (t += ms), get: (opts) => cache.get({ upstream: "u", url: "https://x/a", ttl: 60, staleTtl: 600, ...opts }) };
}

const cases = [
  ["a second request inside the TTL is served from memory", async () => {
    const h = harness([json(200, { ok: 1 })]);
    const a = await h.get();
    const b = await h.get();
    assert.equal(a.cache, "MISS");
    assert.equal(b.cache, "HIT");
    assert.equal(h.calls.length, 1);
    assert.equal(new TextDecoder().decode(b.body), '{"ok":1}');
  }],
  ["identical requests that arrive together share one upstream call", async () => {
    const h = harness([json(200, { n: 1 })]);
    const [a, b, c] = await Promise.all([h.get(), h.get(), h.get()]);
    assert.equal(h.calls.length, 1);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.equal(c.status, 200);
  }],
  ["after the TTL, an upstream failure serves the stale copy", async () => {
    const h = harness([json(200, { v: "old" }), json(500, "boom")]);
    await h.get();
    h.advance(61_000);
    const r = await h.get();
    assert.equal(r.cache, "STALE");
    assert.equal(new TextDecoder().decode(r.body), '{"v":"old"}');
  }],
  ["with no stale copy, an upstream failure is an error with status 502", async () => {
    const h = harness([json(500, "boom")]);
    await assert.rejects(h.get(), (e) => e.status === 502);
  }],
  ["a 429 pauses the upstream for Retry-After and reports 429 when nothing is cached", async () => {
    const h = harness([json(429, "slow down", { "retry-after": "7" })]);
    await assert.rejects(h.get(), (e) => e.status === 429 && e.retryAfter === 7);
    assert.equal(h.calls.length, 1);
  }],
  ["a 404 is remembered briefly, then asked again", async () => {
    const h = harness([json(404, { error: "none" }), json(200, { found: true })]);
    const a = await h.get();
    assert.equal(a.status, 404);
    const b = await h.get();
    assert.equal(b.cache, "HIT");
    h.advance(601_000);
    const c = await h.get();
    assert.equal(c.status, 200);
  }],
  ["other statuses are not cached, so the next visitor retries", async () => {
    const h = harness([json(403, "no"), json(200, {})]);
    await assert.rejects(h.get(), (e) => e.status === 502);
    const b = await h.get();
    assert.equal(b.status, 200);
    assert.equal(h.calls.length, 2);
  }],
  ["bodies over the size limit are served but not stored", async () => {
    const big = "x".repeat(50);
    let t = 0;
    const cache = createUpstreamCache({ maxBodyBytes: 10, now: () => t, fetchImpl: async () => json(200, big) });
    await cache.get({ upstream: "u", url: "https://x/big", ttl: 60, staleTtl: 600 });
    const again = await cache.get({ upstream: "u", url: "https://x/big", ttl: 60, staleTtl: 600 });
    assert.equal(again.cache, "MISS");
  }],
  ["the limiter keeps a minimum spacing between upstream calls", async () => {
    const limiter = createLimiter({ concurrency: 1, minIntervalMs: 60 });
    const started = [];
    const job = () => { started.push(Date.now()); return Promise.resolve(1); };
    await Promise.all([limiter.run(job), limiter.run(job), limiter.run(job)]);
    assert.ok(started[1] - started[0] >= 50, `gap ${started[1] - started[0]}`);
    assert.ok(started[2] - started[1] >= 50, `gap ${started[2] - started[1]}`);
  }],
  ["the limiter respects concurrency", async () => {
    const limiter = createLimiter({ concurrency: 2, minIntervalMs: 0 });
    let active = 0, peak = 0;
    const job = async () => { active++; peak = Math.max(peak, active); await sleep(20); active--; return 1; };
    await Promise.all([1, 2, 3, 4, 5].map(() => limiter.run(job)));
    assert.equal(peak, 2);
  }],
  ["a limiter backoff delays the next call", async () => {
    const limiter = createLimiter({ concurrency: 1, minIntervalMs: 0 });
    limiter.backOff(80);
    const t0 = Date.now();
    await limiter.run(async () => 1);
    assert.ok(Date.now() - t0 >= 60);
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try {
    await fn();
    console.log("ok   -", name);
  } catch (e) {
    failed++;
    console.log("FAIL -", name, "\n     ", e.message);
  }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
