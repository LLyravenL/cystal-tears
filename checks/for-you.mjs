// Unit check for src/forYou.js (home "For You" seeds and ranking).
import assert from "node:assert/strict";
import { forYouSeeds, rankForYou, loadForYou, forYouBatchQuery, splitBatch, anilistCards, shuffled, createRecCache, tenrainCards, FOR_YOU_CHUNK, FOR_YOU_TENRAI_SEEDS } from "../src/forYou.js";

const jikanRec = (mal_id) => ({
  entry: { mal_id, title: `Jikan ${mal_id}`, images: { jpg: { image_url: `https://cdn/${mal_id}.jpg` } } },
  votes: 1,
});
const ok = (value) => Promise.resolve(value);
const fail = (message) => Promise.reject(new Error(message));
const calls = () => ({ anilist: [], tenrai: [] });

const rec = (idMal, extra = {}) => ({
  mediaRecommendation: {
    id: idMal + 1000,
    idMal,
    title: { english: `Anime ${idMal}`, romaji: `Anime ${idMal}`, native: null },
    coverImage: { large: `https://cdn/${idMal}.jpg` },
    averageScore: 70,
    isAdult: false,
    ...extra,
  },
});
const payload = (...nodes) => ({ data: { Media: { recommendations: { nodes } } } });

const cases = [
  ["seeds: hearted titles first, then imported by score, capped", () => {
    const list = {
      101: { title: "Hearted A" },
      102: { title: "Hearted B", isImported: false },
      201: { isImported: true, importedScore: 7 },
      202: { isImported: true, importedScore: 10 },
      203: { isImported: true, importedScore: 9 },
      204: { isImported: true, importedScore: 8 },
      205: { isImported: true, importedScore: 9.5 },
    };
    assert.deepEqual(forYouSeeds(list, 6), [101, 102, 202, 205, 203, 204]);
    assert.deepEqual(forYouSeeds(list), [101, 102, 202, 205, 203, 204, 201]);
    assert.deepEqual(forYouSeeds(list, 2), [101, 102]);
  }],
  ["seeds ignore invalid keys and empty lists", () => {
    assert.deepEqual(forYouSeeds({}), []);
    assert.deepEqual(forYouSeeds(null), []);
    assert.deepEqual(forYouSeeds({ abc: { title: "x" }, 0: {}, "-4": {} }), []);
  }],
  ["ranks titles recommended by more seeds first", () => {
    const out = rankForYou(
      [payload(rec(1), rec(2)), payload(rec(2), rec(3)), payload(rec(2))],
      new Set(),
    );
    assert.deepEqual(out.map((a) => a.id), [2, 1, 3]);
  }],
  ["ties use AniList average score", () => {
    const out = rankForYou(
      [payload(rec(5, { averageScore: 60 }), rec(6, { averageScore: 90 }))],
      new Set(),
    );
    assert.deepEqual(out.map((a) => a.id), [6, 5]);
  }],
  ["excludes titles already on the list (keys as strings or as an object)", () => {
    const p = [payload(rec(1), rec(2), rec(3))];
    assert.deepEqual(rankForYou(p, new Set(["2"])).map((a) => a.id), [1, 3]);
    assert.deepEqual(rankForYou(p, { 1: {}, 3: {} }).map((a) => a.id), [2]);
  }],
  ["skips adult-rated entries and entries without a MAL id", () => {
    const out = rankForYou(
      [payload(rec(1, { isAdult: true }), rec(2, { idMal: null }), rec(3))],
      new Set(),
    );
    assert.deepEqual(out.map((a) => a.id), [3]);
  }],
  ["handles empty, null and malformed responses", () => {
    assert.deepEqual(rankForYou([], new Set()), []);
    assert.deepEqual(rankForYou([{ data: { Media: null } }, null, {}], new Set()), []);
  }],
  ["respects the limit", () => {
    const nodes = Array.from({ length: 30 }, (_, i) => rec(i + 1));
    assert.equal(rankForYou([payload(...nodes)], new Set(), 24).length, 24);
  }],
];

const media = (...nodes) => ({ recommendations: { nodes } });
// AniList batch response: one aliased Media per seed (null when AniList has no match).
const batchOf = (seeds, perSeed) => ({ data: Object.fromEntries(seeds.map((_, i) => [`s${i}`, perSeed[i] ?? null])) });

const forYouCases = [
  ["loadForYou asks AniList once for all seeds and never asks Tenrai", async () => {
    const c = calls();
    const res = await loadForYou([1, 2], new Set(), {
      anilistBatch: (seeds) => { c.anilist.push(seeds); return ok(batchOf(seeds, [media(rec(11)), media(rec(12))])); },
      tenrai: (id) => { c.tenrai.push(id); return ok({ data: [] }); },
    });
    assert.equal(res.source, "anilist");
    assert.equal(res.error, "");
    assert.deepEqual(c.anilist, [[1, 2]]);
    assert.deepEqual(c.tenrai, []);
    assert.deepEqual(res.cards.map((a) => a.id).sort(), [11, 12]);
  }],
  ["loadForYou falls back to Tenrai when the AniList request is rate limited", async () => {
    const res = await loadForYou([5], new Set(), {
      anilistBatch: () => fail("AniList rate limit reached."),
      tenrai: () => ok({ data: [jikanRec(21), jikanRec(22)] }),
    });
    assert.equal(res.source, "tenrai");
    assert.equal(res.error, "");
    assert.deepEqual(res.cards.map((a) => a.id), [21, 22]);
  }],
  ["loadForYou falls back to Tenrai when AniList has nothing usable", async () => {
    const res = await loadForYou([5, 6], new Set(), {
      anilistBatch: (seeds) => ok(batchOf(seeds, [null, null])),
      tenrai: () => ok({ data: [jikanRec(31)] }),
    });
    assert.equal(res.source, "tenrai");
    assert.deepEqual(res.cards.map((a) => a.id), [31]);
  }],
  ["loadForYou excludes list items from both sources", async () => {
    const res = await loadForYou([5], new Set(["21"]), {
      anilistBatch: () => fail("down"),
      tenrai: () => ok({ data: [jikanRec(21), jikanRec(22)] }),
    });
    assert.deepEqual(res.cards.map((a) => a.id), [22]);
  }],
  ["loadForYou reports the error only when both sources fail", async () => {
    const res = await loadForYou([5, 6], new Set(), {
      anilistBatch: () => fail("AniList rate limit reached."),
      tenrai: () => fail("Tenrai is rate-limiting requests."),
    });
    assert.deepEqual(res.cards, []);
    assert.equal(res.source, null);
    assert.equal(res.error, "AniList rate limit reached.");
  }],
  ["loadForYou with no seeds makes no requests", async () => {
    const c = calls();
    const res = await loadForYou([], new Set(), {
      anilistBatch: (seeds) => { c.anilist.push(seeds); return ok({}); },
      tenrai: (id) => { c.tenrai.push(id); return ok({}); },
    });
    assert.deepEqual(res, { cards: [], source: null, error: "" });
    assert.deepEqual(c.anilist.concat(c.tenrai), []);
  }],
  ["the batch query has one aliased lookup per seed", () => {
    const q = forYouBatchQuery([5680, 11061]);
    assert.ok(q.includes("s0: Media(idMal: 5680, type: ANIME)"));
    assert.ok(q.includes("s1: Media(idMal: 11061, type: ANIME)"));
    assert.equal((q.match(/recommendations\(/g) || []).length, 2);
  }],
  ["splitBatch returns one payload per seed, null where AniList had no match", () => {
    const parts = splitBatch({ data: { s0: media(rec(1)), s1: null } }, [10, 20]);
    assert.equal(parts.length, 2);
    assert.equal(anilistCards(parts[0]).length, 1);
    assert.deepEqual(anilistCards(parts[1]), []);
  }],
  ["a title saved just now is the first seed, ahead of older manual titles", () => {
    const list = { 1: { title: "a" }, 2: { title: "b" }, 3: { title: "c" }, 40000: { title: "dark" } };
    const seeds = forYouSeeds(list, 2, { recent: [40000] });
    assert.deepEqual(seeds, [40000, 1]);
  }],
  ["recent saves are not dropped by the 6-seed cap", () => {
    const list = {};
    for (let i = 1; i <= 9; i++) list[i] = { title: `t${i}` };
    list[99999] = { title: "dark" };
    assert.ok(forYouSeeds(list, 6, { recent: [99999] }).includes(99999));
    assert.ok(!forYouSeeds(list, 6).includes(99999));
  }],
  ["with a random source, saved and imported titles share one pool and all get picked over time", () => {
    const list = { 1: { title: "a" }, 2: { title: "b" }, 3: { title: "c" }, 4: { title: "d" },
      100: { isImported: true, importedScore: 9 }, 200: { isImported: true, importedScore: 7 } };
    const a = forYouSeeds(list, 3, { random: () => 0.1 });
    const b = forYouSeeds(list, 3, { random: () => 0.9 });
    assert.notDeepEqual(a, b);
    assert.equal(new Set(a).size, 3);
    const seen = new Set();
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 200; i++) forYouSeeds(list, 3, { random: rnd }).forEach((id) => seen.add(id));
    assert.deepEqual([...seen].sort((x, y) => x - y), [1, 2, 3, 4, 100, 200]);
  }],
  ["without a random source, imported titles come after saved ones, by score", () => {
    const list = { 1: { title: "a" }, 100: { isImported: true, importedScore: 7 }, 200: { isImported: true, importedScore: 9 } };
    assert.deepEqual(forYouSeeds(list, 10), [1, 200, 100]);
  }],
  ["shuffled returns a permutation without changing the input", () => {
    const input = [1, 2, 3, 4, 5];
    const out = shuffled(input, () => 0.42);
    assert.deepEqual(input, [1, 2, 3, 4, 5]);
    assert.deepEqual(out.slice().sort((x, y) => x - y), input);
  }],
  ["loadForYou sends seeds sorted and shuffles the cards when given a random source", async () => {
    const seen = [];
    const cards = [11, 12, 13, 14, 15];
    const payloadFor = () => batchOf([1, 2], [media(...cards.map(rec)), media(...cards.map(rec))]);
    const base = {
      anilistBatch: (ids) => { seen.push(ids); return ok(payloadFor()); },
      tenrai: () => ok({ data: [] }),
    };
    const plain = await loadForYou([2, 1], new Set(), base);
    assert.deepEqual(seen[0], [1, 2]);
    assert.deepEqual(plain.cards.map((c) => c.id), [11, 12, 13, 14, 15]);
    const mixed = await loadForYou([2, 1], new Set(), base, 24, () => 0.3);
    assert.deepEqual(mixed.cards.map((c) => c.id).slice().sort((x, y) => x - y), [11, 12, 13, 14, 15]);
    assert.notDeepEqual(mixed.cards.map((c) => c.id), [11, 12, 13, 14, 15]);
  }],
  ["every seed is used: 25 seeds go out in chunks and each one contributes", async () => {
    const seeds = Array.from({ length: 25 }, (_, i) => i + 1);
    const sent = [];
    const res = await loadForYou(seeds, new Set(), {
      anilistBatch: (ids) => { sent.push(ids); return ok(batchOf(ids, ids.map((id) => media(rec(5000 + id))))); },
      tenrai: () => ok({ data: [] }),
    }, 100);
    assert.deepEqual(sent.map((ids) => ids.length), [FOR_YOU_CHUNK, FOR_YOU_CHUNK, 5]);
    assert.equal(res.cards.length, 25);
    assert.ok(res.cards.some((c) => c.id === 5025), "the last seed contributed");
  }],
  ["a second load reuses the cache and sends no AniList requests for known titles", async () => {
    const store = new Map();
    const cache = { get: (id) => store.get(id) ?? null, set: (id, cards) => store.set(id, cards) };
    const seeds = Array.from({ length: 12 }, (_, i) => i + 1);
    const sent = [];
    const loaders = {
      anilistBatch: (ids) => { sent.push(ids); return ok(batchOf(ids, ids.map((id) => media(rec(5000 + id))))); },
      tenrai: () => ok({ data: [] }),
      cache,
    };
    await loadForYou(seeds, new Set(), loaders, 100);
    assert.equal(sent.length, 2);
    sent.length = 0;
    const again = await loadForYou(seeds, new Set(), loaders, 100);
    assert.equal(sent.length, 0);
    assert.equal(again.cards.length, 12);
    sent.length = 0;
    await loadForYou([...seeds, 99], new Set(), loaders, 100);
    assert.deepEqual(sent, [[99]], "only the new title is requested");
  }],
  ["a failing chunk keeps the chunks before it", async () => {
    const seeds = Array.from({ length: 25 }, (_, i) => i + 1);
    let call = 0;
    const res = await loadForYou(seeds, new Set(), {
      anilistBatch: (ids) => {
        call += 1;
        if (call === 2) return fail("AniList rate limit reached.");
        return ok(batchOf(ids, ids.map((id) => media(rec(5000 + id)))));
      },
      tenrai: () => fail("skip"),
    }, 100);
    assert.equal(res.source, "anilist");
    assert.equal(res.error, "");
    assert.equal(res.cards.length, FOR_YOU_CHUNK);
  }],
  ["the Tenrai fallback uses at most FOR_YOU_TENRAI_SEEDS seeds", async () => {
    const seeds = Array.from({ length: 25 }, (_, i) => i + 1);
    const asked = [];
    const res = await loadForYou(seeds, new Set(), {
      anilistBatch: () => fail("down"),
      tenrai: (id) => { asked.push(id); return ok({ data: [jikanRec(9000 + id)] }); },
    }, 100);
    assert.equal(res.source, "tenrai");
    assert.equal(asked.length, FOR_YOU_TENRAI_SEEDS);
  }],
  ["createRecCache stores, expires and ignores corrupt entries", () => {
    const data = new Map();
    const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
    let t = 1000;
    const cache = createRecCache(storage, { ttlMs: 500, now: () => t });
    cache.set(7, [{ id: 70 }]);
    assert.deepEqual(cache.get(7), [{ id: 70 }]);
    t = 1000 + 501;
    assert.equal(cache.get(7), null, "expired");
    data.set("ct-foryou-v1-8", "{not json");
    assert.equal(cache.get(8), null, "corrupt");
    assert.equal(cache.get(9), null, "missing");
  }],
  ["Tenrai cards carry their recommendation count (votes), 0 when missing", () => {
    const cards = tenrainCards({ data: [
      { entry: { mal_id: 31, title: "A", images: {} }, votes: 42 },
      { entry: { mal_id: 32, title: "B", images: {} } },
    ] });
    assert.equal(cards.find((c) => c.id === 31).recommendedBy, 42);
    assert.equal(cards.find((c) => c.id === 32).recommendedBy, 0);
  }],
];

let failed = 0;
const all = cases.concat(forYouCases);
for (const [name, fn] of all) {
  try {
    await fn();
    console.log("PASS:", name);
  } catch (e) {
    failed++;
    console.error("FAIL:", name, "\n ", e.message);
  }
}
if (failed) process.exit(1);
console.log(`PASS: for you (${all.length} cases)`);
