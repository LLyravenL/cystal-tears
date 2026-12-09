// Checks how the app spends the shared AniList budget: the background lane, cached sign-in, and
// the retry rules. Source-level because the interesting part is which request carries what.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createAnilistGate, ANILIST_BUSY } from "../server/anilist-gate.mjs";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const community = readFileSync(new URL("../src/Community.jsx", import.meta.url), "utf8");
const server = readFileSync(new URL("../server/index.mjs", import.meta.url), "utf8");

const gate = (options) => createAnilistGate({ windowMs: 60000, maxWaitMs: 60, ...options });

const cases = [
  ["For You keeps guest recommendation lookups on the background lane", () => {
    const start = app.indexOf("// Keep Sprout's candidates");
    const end = app.indexOf('  useEffect(() => {\n    if (!query)', start);
    const forYou = app.slice(start, end);
    assert.ok(forYou.includes('/api/sprout-recommendations'), 'For You uses the Sprout gateway');
    const guest = forYou.slice(forYou.indexOf('if (!user) {'), forYou.indexOf('const username = user.sourceName'));
    const connected = forYou.slice(forYou.indexOf('const username = user.sourceName'));
    assert.ok(guest.includes('loadForYou(seeds, excluded'), 'signed-out users get local recommendations');
    assert.equal((guest.match(/X-Anilist-Lane": "background"/g) || []).length, 3, 'all three guest AniList lookups are background requests');
    assert.ok(!connected.includes('/api/anilist'), 'connected profiles do not start the guest crawl');
    const beforeForYou = app.slice(0, start);
    const at = beforeForYou.indexOf('const artRepaired');
    const repair = beforeForYou.slice(at, beforeForYou.indexOf('}, [manualList]);', at));
    assert.ok(/X-Anilist-Lane": "background"/.test(repair), 'artwork repair is a background prefetch');
    assert.ok(!/X-Anilist-Lane/.test(beforeForYou.replace(repair, '')), 'nothing else is downgraded');
  }],
  ["sign-in does not force a new upstream read on every page load", () => {
    assert.ok(/fresh = false/.test(community), "the loader takes a fresh flag that defaults to false");
    assert.ok(/\.\.\.\(fresh \? \{ 'X-Fresh': '1' \} : \{\}\)/.test(community), "X-Fresh is only sent when asked");
    assert.equal((community.match(/X-Fresh/g) || []).length, 1, "the header appears once, inside the fresh branch");
    assert.ok(/reloadList: \(\) => refresh\(true\)/.test(community), "the Refresh button still forces a new read");
    assert.ok(/refresh\(false\)/.test(community), "automatic sign-in and retries use the cache");
  }],
  ["a saved session outlives a restart", () => {
    assert.ok(/openSessionStore/.test(server), "the session store is opened through the durable store selector");
    assert.ok(/rolling: true/.test(server), "the cookie refreshes on use");
    assert.ok(/maxAge: 30 \* 86400000/.test(server), "a month-long session");
    assert.ok(!/MemoryStore/.test(server), "nothing falls back to the in-memory store");
  }],
  ["an ambiguous failure never signs a saved account out", () => {
    assert.ok(
      /e\.status === 404 && \/\^No AniList profile named\//.test(community),
      "only a missing profile clears the saved login",
    );
  }],
  ["returning to the tab does not re-read the profile constantly", () => {
    assert.ok(/Date\.now\(\) - loadedAt\.current > 300000/.test(community), "five minutes, not two");
  }],
  ["the catalogue cache outlives the process", () => {
    assert.ok(/ANILIST_CACHE_FILE \|\| "\.anilist-cache\.json"/.test(server), "the cache is written next to the app");
    assert.ok(/ANILIST_CACHE_TTL_MS\) \|\| 6 \* 3600000/.test(server), "catalogue answers are kept for hours, not minutes");
    assert.ok(/isProfileList \? PROFILE_TTL_MS : PUBLIC_TTL_MS/.test(server), "a profile list keeps its short window");
    assert.ok(/ANILIST_MAX_PER_MINUTE\) \|\| 30,/.test(server), "the shared budget matches AniList's degraded ceiling, not a smaller one");
  }],
  ["a busy answer tells the browser when to come back", () => {
    assert.ok(/res\.setHeader\("Retry-After"/.test(server), "a 429 carries Retry-After");
    assert.ok(/anilistGate\.backOff\(retryAfter\)/.test(server), "and AniList\'s own Retry-After sets the pause");
  }],
  ["the server routes a background request to the background lane", () => {
    assert.ok(/X-Anilist-Lane/.test(server), "the server reads the lane header");
    assert.ok(/backgroundMaxPerWindow/.test(server), "the background slice is configurable");
    assert.ok(/interactiveReserve/.test(server), "a reserve is kept free for people");
  }],
  ["a background burst cannot make a person wait", async () => {
    const g = gate({ maxPerWindow: 10, backgroundMaxPerWindow: 3 });
    for (let i = 0; i < 3; i += 1) await g.acquire("background");
    const t0 = Date.now();
    await g.acquire(); // sign-in
    assert.ok(Date.now() - t0 < 30, "interactive requests are not queued behind prefetching");
    await assert.rejects(g.acquire("background"), (e) => e.status === 429 && e.publicMessage === ANILIST_BUSY);
  }],
  ["the background lane still respects the total budget", async () => {
    const g = gate({ maxPerWindow: 2, backgroundMaxPerWindow: 5 });
    await g.acquire("background");
    await g.acquire("interactive");
    await assert.rejects(g.acquire("background"), (e) => e.status === 429, "no slot left at all");
    await assert.rejects(g.acquire(), (e) => e.status === 429, "and none for interactive");
  }],
  ["a person's request is never blocked by other people's prefetching", async () => {
    const g = gate({ maxPerWindow: 8, backgroundMaxPerWindow: 2 });
    await g.acquire("background");
    await g.acquire("background");
    for (let i = 0; i < 6; i += 1) await g.acquire();
    await assert.rejects(g.acquire("background"), (e) => e.status === 429);
  }],
];

let failures = 0;
for (const [name, fn] of cases) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL: ${name}\n  ${error.message}`);
  }
}
console.log(failures ? `${failures} failed` : `anilist traffic (${cases.length} cases)`);
process.exit(failures ? 1 : 0);
