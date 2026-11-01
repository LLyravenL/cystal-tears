// Checks for src/editors-choice.js with an injected fetcher. No network.
import assert from "node:assert/strict";
import { createEditorsChoiceLoader } from "../src/editors-choice.js";

let clock = 0;
let calls = 0;
let score = 9;
const fetcher = async () => {
  calls++;
  return { data: { MediaListCollection: { lists: [{ entries: [
    { score, media: { idMal: 1 } },
    { score: 7.5, media: { idMal: 2 } },
    { score: 0, media: { idMal: 3 } },
    { score: 10, media: null },
  ] }] } } };
};
const load = createEditorsChoiceLoader({ fetcher, ttlMs: 120000, now: () => clock });

const cases = [
  ["keeps scores of 8 to 10 only, by MAL id", async () => {
    const ids = await load();
    assert.deepEqual([...ids], [1]);
  }],
  ["a second call inside the window reuses the answer", async () => {
    const before = calls;
    await load();
    assert.equal(calls, before);
  }],
  ["after the window, a new AniList rating shows up", async () => {
    clock += 121000;
    score = 8;
    const ids = await load();
    assert.equal(calls, 2);
    assert.deepEqual([...ids], [1], "rating dropped to 8 still counts");
  }],
  ["a rating that falls below 8 removes the badge once the window passes", async () => {
    clock += 121000;
    score = 7;
    const ids = await load();
    assert.equal(ids.size, 0);
  }],
  ["a failed request is not kept: the next title page tries again", async () => {
    let attempts = 0;
    const flaky = createEditorsChoiceLoader({
      fetcher: async () => {
        attempts++;
        if (attempts === 1) throw Error("down");
        return { data: { MediaListCollection: { lists: [{ entries: [{ score: 9, media: { idMal: 42 } }] }] } } };
      },
      ttlMs: 120000,
      now: () => clock,
    });
    assert.equal((await flaky()).size, 0);
    assert.deepEqual([...(await flaky())], [42]);
    assert.equal(attempts, 2);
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
