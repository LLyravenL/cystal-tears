// Checks the shared AniList budget and cache (server/anilist-gate.mjs). Uses short real timers.
import assert from "node:assert/strict";
import { createAnilistGate, createCache, ANILIST_BUSY } from "../server/anilist-gate.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cases = [
  ["requests beyond the window budget wait for a slot", async () => {
    const gate = createAnilistGate({ maxPerWindow: 2, windowMs: 300, maxWaitMs: 2000 });
    const t0 = Date.now();
    await gate.acquire();
    await gate.acquire();
    const before = Date.now() - t0;
    await gate.acquire(); // must wait for the first slot to expire
    const waited = Date.now() - t0;
    assert.ok(before < 100, `first two should be immediate (${before}ms)`);
    assert.ok(waited >= 250, `third should wait for the window (${waited}ms)`);
  }],
  ["no slot within the wait budget fails with a friendly 429", async () => {
    const gate = createAnilistGate({ maxPerWindow: 1, windowMs: 60000, maxWaitMs: 100 });
    await gate.acquire();
    await assert.rejects(gate.acquire(), (e) => e.status === 429 && e.publicMessage === ANILIST_BUSY);
  }],
  ["Retry-After backs everything off, and the wait budget still applies", async () => {
    const gate = createAnilistGate({ maxPerWindow: 100, windowMs: 60000, maxWaitMs: 200 });
    gate.backOff("1");
    await assert.rejects(gate.acquire(), (e) => e.status === 429);
  }],
  ["Retry-After within the budget is honoured, then requests resume", async () => {
    const gate = createAnilistGate({ maxPerWindow: 100, windowMs: 60000, maxWaitMs: 2000 });
    gate.backOff("1");
    const t0 = Date.now();
    await gate.acquire();
    assert.ok(Date.now() - t0 >= 900, "should wait for Retry-After");
  }],
  ["cache serves a fresh hit without calling the loader again", async () => {
    const cached = createCache({ max: 10 });
    let calls = 0;
    const load = async () => ++calls;
    assert.equal(await cached("k", 1000, load), 1);
    assert.equal(await cached("k", 1000, load), 1);
    assert.equal(calls, 1);
  }],
  ["concurrent identical requests share one upstream call", async () => {
    const cached = createCache({ max: 10 });
    let calls = 0;
    const load = async () => { calls++; await sleep(30); return "v"; };
    const [a, b] = await Promise.all([cached("k", 1000, load), cached("k", 1000, load)]);
    assert.equal(a, "v");
    assert.equal(b, "v");
    assert.equal(calls, 1);
  }],
  ["when upstream fails after expiry, the last known answer is served", async () => {
    const cached = createCache({ max: 10 });
    assert.equal(await cached("k", 20, async () => "fresh"), "fresh");
    await sleep(40);
    assert.equal(await cached("k", 20, async () => { throw new Error("429"); }), "fresh");
  }],
  ["with nothing cached, upstream failure is still an error", async () => {
    const cached = createCache({ max: 10 });
    await assert.rejects(cached("new", 1000, async () => { throw new Error("down"); }), /down/);
  }],
  ["a full cache evicts the oldest entry only, not everything", async () => {
    const cached = createCache({ max: 2 });
    let calls = 0;
    const load = (v) => async () => { calls++; return v; };
    await cached("a", 60000, load("A"));
    await cached("b", 60000, load("B"));
    await cached("c", 60000, load("C")); // evicts "a"
    assert.equal(calls, 3);
    await cached("c", 60000, load("X")); // still cached
    await cached("b", 60000, load("X")); // still cached
    assert.equal(calls, 3);
    await cached("a", 60000, load("A2")); // evicted, so it loads again
    assert.equal(calls, 4);
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try {
    await fn();
    console.log("PASS:", name);
  } catch (e) {
    failed++;
    console.error("FAIL:", name, "\n ", e.message);
  }
}
if (failed) process.exit(1);
console.log(`PASS: anilist gate and cache (${cases.length} cases)`);
