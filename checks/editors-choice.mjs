// Checks for src/editors-choice.js with an injected fetcher and an in-memory storage. No network.
import assert from "node:assert/strict";
import { createEditorsChoiceLoader, EDITORS_CHOICE_STORE, EDITORS_CHOICE_TTL_MS } from "../src/editors-choice.js";

const WEEK = 7 * 24 * 60 * 60 * 1000;
const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

let clock = 1_000_000;
let calls = 0;
let score = 9;
let failNext = false;
const fetcher = async () => {
  calls++;
  if (failNext) {
    failNext = false;
    throw Error("AniList down");
  }
  return { data: { MediaListCollection: { lists: [{ entries: [
    { score, media: { idMal: 1 } },
    { score: 7.5, media: { idMal: 2 } },
    { score: 0, media: { idMal: 3 } },
    { score: 10, media: null },
  ] }] } } };
};
// A "reload" is a new loader on the same storage, which is what a new page load does.
const storage = memoryStorage();
const reload = () => createEditorsChoiceLoader({ fetcher, storage, now: () => clock });
let load = reload();

const cases = [
  ["the TTL is one week", () => {
    assert.equal(EDITORS_CHOICE_TTL_MS, WEEK);
  }],
  ["keeps scores of 8 to 10 only, by MAL id", async () => {
    assert.deepEqual([...(await load())], [1]);
    assert.equal(calls, 1);
  }],
  ["a page reload within the week does not ask AniList again", async () => {
    clock += 3 * 24 * 60 * 60 * 1000;
    score = 10;
    load = reload();
    assert.deepEqual([...(await load())], [1]);
    assert.equal(calls, 1);
  }],
  ["a rating change shows only after the week has passed", async () => {
    clock += 5 * 24 * 60 * 60 * 1000; // 8 days after the first fetch
    load = reload();
    const ids = await load();
    assert.equal(calls, 2);
    assert.deepEqual([...ids], [1]);
  }],
  ["a rating that falls below 8 removes the badge at the weekly refresh", async () => {
    score = 7;
    clock += WEEK + 1;
    load = reload();
    assert.equal((await load()).size, 0);
    assert.equal(calls, 3);
  }],
  ["a failed weekly refresh keeps the stored list and tries again next visit", async () => {
    score = 9;
    clock += WEEK + 1;
    load = reload();
    assert.deepEqual([...(await load())], [1], "a good refresh stores title 1");
    clock += WEEK + 1;
    failNext = true;
    load = reload();
    assert.deepEqual([...(await load())], [1], "the failed refresh falls back to the stored list");
    const callsAfterFail = calls;
    load = reload();
    assert.deepEqual([...(await load())], [1]);
    assert.equal(calls, callsAfterFail + 1, "the failed refresh was not stored, so the next visit asks again");
  }],
  ["with nothing stored and AniList down, the result is empty and not kept", async () => {
    const fresh = memoryStorage();
    failNext = true;
    const l = createEditorsChoiceLoader({ fetcher, storage: fresh, now: () => clock });
    assert.equal((await l()).size, 0);
    assert.equal(fresh.getItem(EDITORS_CHOICE_STORE), null);
  }],
  ["concurrent title pages share one request", async () => {
    const fresh = memoryStorage();
    const before = calls;
    const l = createEditorsChoiceLoader({ fetcher, storage: fresh, now: () => clock });
    await Promise.all([l(), l(), l()]);
    assert.equal(calls, before + 1);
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
