// Unit check for src/forYou.js (home "For You" seeds and ranking).
import assert from "node:assert/strict";
import { parse } from "graphql";
import { readFileSync } from "node:fs";
import {
  FOR_YOU_QUERY, canonicalSavedList, storyAffinity, forYouSeeds, rankForYou, loadForYou, forYouBatchQuery, splitBatch, anilistCards, shuffled,
  createRecCache, tenrainCards, FOR_YOU_CHUNK, FOR_YOU_TENRAI_SEEDS, TASTE_CHUNK,
  dailyRandom, dayNumber, tasteBatchQuery, tasteGenres, buildTasteProfile, genreAffinity, rankCards,
  buildStoryProfile, storyProfileAffinity, topGenres, genreDiscoveryQuery, discoveryCards, profileMediaIds, listFingerprint, shelfSeed,
  spreadByCluster, genreClusters, forYouSubtitle, profileExclusion, profileSeeds,
  buildAvoidProfile, profileNegativeSeeds, tasteFeatureVector, buildTasteModel, compareToTaste, topTasteTags, titleKey, PROFILE_SEED_LIMIT,
} from "../src/forYou.js";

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
  ["every card on the shelf is drawn from the big file, not a thumbnail stretched to fit", async () => {
    const forYou = readFileSync(new URL("../src/forYou.js", import.meta.url), "utf8");
    // AniList's `large` is 460px wide; across a desktop card that is an upscale, which is the blur.
    assert.ok(!/coverImage \{ large( medium)? \}/.test(forYou), "no For You query asks for the thumbnail");
    assert.equal((forYou.match(/coverImage \{ extraLarge( large)? \}/g) || []).length, 2, "the shelf and the discovery pass both ask for the big one");
    const { mapAniListAnime } = await import("../src/catalogue.js");
    const card = mapAniListAnime({ id: 1, coverImage: { extraLarge: "https://s4.anilist.co/xl.jpg", large: "https://s4.anilist.co/l.jpg" } });
    assert.equal(card.coverImage.sharp, "https://s4.anilist.co/xl.jpg", "and the card carries it as its first choice");
    assert.equal(card.coverImage.large, "https://s4.anilist.co/xl.jpg", "never falling back to the small one when both are there");
    const thin = mapAniListAnime({ id: 2, coverImage: { large: "https://s4.anilist.co/l.jpg" } });
    assert.equal(thin.coverImage.sharp, "", "a query that only had the small file does not pretend otherwise");
  }],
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
  ["a disliked title's recommendation neighbourhood is subtracted from the positive ranking", () => {
    const shared = rec(303, { averageScore: 80 }).mediaRecommendation;
    const solo = rec(302, { averageScore: 80 }).mediaRecommendation;
    const withoutDislike = rankCards([[shared, solo], [shared], [shared]], new Set(), 5);
    const withDislike = rankCards([[shared, solo], [shared], [shared]], new Set(), 5, {
      negativeSeeds: [{ weight: -0.8, cards: [shared] }],
    });
    assert.equal(withoutDislike[0].idMal, 303, "the title backed by three liked neighbours wins initially");
    assert.equal(withDislike[0].idMal, 302, "the disliked neighbourhood can overturn that signal");
  }],
  ["loadForYou includes bounded negative examples in the same recommendation batch", async () => {
    let requested;
    const result = await loadForYou([1], new Set(), {
      anilistBatch: seeds => {
        requested = seeds;
        return ok(batchOf(seeds, seeds.map(id => media({ ...rec(11), rating: id === 1 ? 80 : 40 }))));
      },
      tenrai: () => ok({ data: [] }),
    }, 12, null, { negativeSeeds: [{ id: 9, weight: -0.8 }] });
    assert.deepEqual(requested, [1, 9]);
    assert.equal(result.source, "anilist");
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
  ["AniList card mapping retains community recommendation votes", () => {
    const [card] = anilistCards({ data: { Media: { recommendations: { nodes: [{ ...rec(42), rating: 87 }] } } } });
    assert.equal(card.recommendationRating, 87);
    const zeroVote = anilistCards({ data: { Media: { recommendations: { nodes: [{ ...rec(43), rating: 0 }] } } } });
    assert.deepEqual(zeroVote, [], "zero-vote links are not treated as positive edges");
    assert.ok(forYouBatchQuery([1]).includes("rating"), "the batch query asks for recommendation rating");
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
  ["one failing chunk is skipped and the other chunks still contribute", async () => {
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
    assert.equal(res.cards.length, FOR_YOU_CHUNK + 5, "chunks 1 and 3 are still used");
    assert.ok(res.cards.some((c) => c.id === 5025), "the last chunk contributed");
  }],
  ["two failures in a row stop the crawl instead of hammering AniList", async () => {
    const seeds = Array.from({ length: 60 }, (_, i) => i + 1);
    const sent = [];
    const res = await loadForYou(seeds, new Set(), {
      anilistBatch: (ids) => {
        sent.push(ids);
        if (sent.length === 1) return ok(batchOf(ids, ids.map((id) => media(rec(5000 + id)))));
        return fail("AniList rate limit reached.");
      },
      tenrai: () => fail("skip"),
    }, 100);
    assert.equal(sent.length, 3, "first chunk, then two failures");
    assert.equal(res.source, "anilist", "the successful chunk is kept");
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
  ["the daily PRNG is stable within a day and different the next day", () => {
    const one = Array.from({ length: 8 }, () => dailyRandom(20000)());
    const again = Array.from({ length: 8 }, () => dailyRandom(20000)());
    const tomorrow = Array.from({ length: 8 }, () => dailyRandom(20001)());
    assert.deepEqual(one, again, "same day, same hand");
    assert.notDeepEqual(one, tomorrow, "next day, new hand");
    assert.ok(one.every((n) => n >= 0 && n < 1));
    assert.equal(dayNumber(86400000 * 3 + 5), 3);
  }],
  ["the taste query asks for genres of many list titles in one request", () => {
    const q = tasteBatchQuery([1, 2, 3]);
    assert.ok(q.includes("s0: Media(idMal: 1, type: ANIME) { idMal genres format tags"));
    assert.ok(q.includes("s2: Media(idMal: 3, type: ANIME)"));
    const many = tasteBatchQuery(Array.from({ length: TASTE_CHUNK }, (_, i) => i + 1));
    assert.equal((many.match(/Media\(idMal:/g) || []).length, TASTE_CHUNK, "one aliased lookup per title");
    assert.ok(many.includes("studios { nodes { name isAnimationStudio } }"), "full list analysis includes studio identity");
    assert.ok(tasteBatchQuery([0, -1, "x", 7]).includes("Media(idMal: 7"), "invalid ids are dropped");
  }],
  ["tasteGenres reads the aliased response and keeps unknown genres empty", () => {
    const out = tasteGenres({ data: {
      s0: { idMal: 5, genres: ["Action", "Drama"] },
      s1: null,
      s2: { idMal: 6 },
    } });
    assert.deepEqual(out, [
      { id: 5, genres: ["Action", "Drama"], signals: { genres: ["Action", "Drama"], tags: [], format: undefined, studios: undefined } },
      { id: 6, genres: [], signals: { genres: [], tags: [], format: undefined, studios: undefined } },
    ]);
    assert.deepEqual(tasteGenres(null), []);
    assert.deepEqual(tasteGenres({ data: { s0: null } }), []);
  }],
  ["the taste profile weighs the whole list by rating, strongest genre first", () => {
    const genres = new Map([
      [1, ["Action", "Shounen"]],
      [2, ["Action", "Fantasy"]],
      [3, ["Romance"]],
    ]);
    const weights = new Map([[1, 1], [2, 0.7], [3, 1]]);
    const profile = buildTasteProfile([1, 2, 3], weights, genres);
    assert.equal(profile.get("Action"), 1, "Action is the strongest genre");
    assert.ok(profile.get("Romance") < profile.get("Action"));
    assert.ok(profile.get("Shounen") < profile.get("Action"), "a single-title genre ranks lower");
    assert.equal(buildTasteProfile([9], weights, genres).size, 0, "nothing known, empty profile");
  }],
  ["genre affinity scores a candidate against the profile", () => {
    const genres = new Map([[1, ["Action", "Shounen"]], [2, ["Action"]]]);
    const profile = buildTasteProfile([1, 2], null, genres);
    assert.equal(genreAffinity({ genres: ["Action"] }, profile), 1);
    assert.equal(genreAffinity({ genres: ["Romance"] }, profile), 0);
    assert.ok(genreAffinity({ genres: ["Action", "Romance"] }, profile) > 0);
    assert.ok(genreAffinity({ genres: ["Action", "Romance"] }, profile) < 1);
    assert.equal(genreAffinity({ genres: ["Action"] }, null), 0);
  }],
  ["the whole-list model favors shared specific signals over a generic genre-only match", () => {
    const details = new Map([
      [1, { genres: ["Drama"], tags: specific(["Found Family", "Time Loop"]), studios: { nodes: [{ name: "Studio A", isAnimationStudio: true }] } }],
      [2, { genres: ["Drama"], tags: specific(["Found Family", "Time Loop"]), studios: { nodes: [{ name: "Studio A", isAnimationStudio: true }] } }],
      [3, { genres: ["Drama"], tags: specific(["Found Family", "School"]) }],
    ]);
    const model = buildTasteModel(details);
    const match = compareToTaste({ genres: ["Drama"], tags: specific(["Found Family", "Time Loop"]), studios: { nodes: [{ name: "Studio A", isAnimationStudio: true }] } }, model);
    const broad = compareToTaste({ genres: ["Drama"], tags: [] }, model);
    assert.ok(match.score > broad.score);
    assert.equal(match.evidence, true);
    assert.equal(broad.evidence, false, "one broad genre alone is not a confident personal match");
    assert.ok(model.inverseFrequency.get("tag:time loop") > model.inverseFrequency.get("tag:found family"), "rarer list features get more information weight");
  }],
  ["the taste vector ignores spoiler and generic tags", () => {
    const vector = tasteFeatureVector({ genres: ["Drama"], tags: [
      { name: "Found Family", rank: 90 },
      { name: "Male Protagonist", rank: 100 },
      { name: "Secret Identity", rank: 100, isGeneralSpoiler: true },
    ] });
    assert.ok(vector.has("tag:found family"));
    assert.ok(!vector.has("tag:male protagonist"));
    assert.ok(!vector.has("tag:secret identity"));
  }],
  ["a title that matches the whole-list profile outranks a bare popularity vote", () => {
    const genres = new Map([[1, ["Action"]], [2, ["Action"]], [3, ["Action"]]]);
    const profile = buildTasteProfile([1, 2, 3], null, genres);
    const blockbuster = rec(10, { genres: ["Slice of Life"], averageScore: 90 }).mediaRecommendation;
    const personalMatch = rec(11, { genres: ["Action"], averageScore: 70 }).mediaRecommendation;
    const perSeedCards = [[blockbuster, personalMatch], [blockbuster], [blockbuster]];
    const withoutProfile = rankCards(perSeedCards, new Set(), 10, {});
    assert.equal(withoutProfile[0].idMal, 10, "raw votes alone favour the blockbuster");
    const withProfile = rankCards(perSeedCards, new Set(), 10, { profile });
    assert.equal(withProfile[0].idMal, 11, "genre affinity lifts the personal match");
  }],
  ["a seed rated higher votes louder", () => {
    const cards = [
      [rec(20, { averageScore: 60 }).mediaRecommendation],
      [rec(21, { averageScore: 60 }).mediaRecommendation],
    ];
    assert.equal(rankCards(cards, new Set(), 10, { weights: [1, 1] })[0].idMal, 20, "ties keep seed order");
    assert.equal(rankCards(cards, new Set(), 10, { weights: [0.4, 1] })[0].idMal, 21, "the 10/10 seed wins");
  }],
  ["loadForYou analyses the whole list through the taste loader and caches genres", async () => {
    const tasteStore = new Map();
    const tasteCache = { get: (id) => tasteStore.get(id) ?? null, set: (id, v) => tasteStore.set(id, v) };
    const tasteCalls = [];
    const seeds = Array.from({ length: 120 }, (_, i) => i + 1);
    const taste = (ids) => {
      tasteCalls.push(ids.slice());
      return ok({ data: Object.fromEntries(ids.map((id, i) => [`s${i}`, { idMal: id, genres: id === 1 ? ["Action"] : ["Comedy"] }])) });
    };
    const loaders = {
      anilistBatch: (ids) => ok(batchOf(ids, ids.map((id) => media(rec(5000 + id))))),
      tenrai: () => ok({ data: [] }),
      taste,
    };
    await loadForYou(seeds, new Set(), loaders, 100);
    assert.deepEqual(tasteCalls.map((c) => c.length), [TASTE_CHUNK, TASTE_CHUNK, 20], "whole list, in chunks");
    tasteCalls.length = 0;
    await loadForYou(seeds, new Set(), loaders, 100, null, { tasteCache });
    assert.equal(tasteCalls.length, 3, "the cache was empty");
    tasteCalls.length = 0;
    await loadForYou(seeds, new Set(), loaders, 100, null, { tasteCache });
    assert.equal(tasteCalls.length, 0, "genres are reused from the cache");
    assert.deepEqual(tasteStore.get(1), { genres: ["Action"], tags: [], format: undefined, studios: undefined });
  }],
  ["a failed taste analysis falls back to list-based recommendation edges", async () => {
    const res = await loadForYou([1, 2], new Set(), {
      anilistBatch: (ids) => ok(batchOf(ids, [media(rec(11)), media(rec(12))])),
      tenrai: () => ok({ data: [] }),
      taste: () => fail("AniList rate limit reached."),
    });
    assert.equal(res.source, "anilist");
    assert.deepEqual(res.cards.map(c => c.id), [11, 12]);
  }],
  ["edge fallback respects exclusions and avoids unrelated discovery filler", async () => {
    const result = await loadForYou([1], new Set(["11"]), {
      taste: () => fail("metadata unavailable"),
      anilistBatch: ids => ok(batchOf(ids, [media(rec(11), rec(12))])),
      tenrai: () => ok({ data: [] }),
    }, 24, null, { titles: new Set([titleKey("Anime 12")]) });
    assert.deepEqual(result.cards, []);
  }],
  ["Tenrai supplies recommendations when AniList metadata and edges fail", async () => {
    const result = await loadForYou([1], new Set(["21"]), {
      taste: () => fail("metadata unavailable"),
      anilistBatch: () => fail("unavailable"),
      tenrai: () => ok({ data: [jikanRec(21), jikanRec(22)] }),
    });
    assert.equal(result.source, "tenrai");
    assert.deepEqual(result.cards.map(c => c.id), [22]);
  }],
  ["fallback only accepts graph neighbours compatible with their saved seed", async () => {
    const result = await loadForYou([1], new Set(["1"]), {
      taste: ids => ok({ data: Object.fromEntries(ids.map((id, i) => [`s${i}`, { idMal: id, genres: ["Drama"], tags: specific(["Family Drama"]) }])) }),
      anilistBatch: ids => ok(batchOf(ids, [media(rec(11, { genres: ["Horror"], tags: specific(["Gore"]) }), rec(12, { genres: ["Drama"], tags: specific(["Family Drama"]) }))])),
      tenrai: () => ok({ data: [] }),
    });
    assert.deepEqual(result.cards.map(c => c.id), [12]);
  }],
  ["discovery fallback requires specific shared taste evidence", () => {
    const seedDetails = new Map([[1, { genres: ["Drama"], tags: specific(["Family Drama"]) }]]);
    const specificMatch = { id: 12, genres: ["Drama"], tags: specific(["Family Drama"]) };
    const broad = { id: 13, genres: ["Drama"], tags: [] };
    const ranked = rankCards([[specificMatch, broad]], new Set(), 24, { seedDetails, discoveryFallback: true });
    assert.deepEqual(ranked.map(c => c.id), [12]);
  }],
  ["partial list analysis still produces relevant recommendations", async () => {
    const result = await loadForYou([1, 2, 3, 4], new Set(), {
      taste: ids => ok({ data: { s0: { idMal: ids[0], genres: ["Drama"], tags: specific(["Family Drama", "Coming of Age"]) },
        s1: { idMal: ids[1], genres: ["Drama"], tags: specific(["Family Drama", "Coming of Age"]) },
        s2: { idMal: ids[2], genres: ["Drama"], tags: specific(["Family Drama", "Coming of Age"]) } } }),
      anilistBatch: ids => ok(batchOf(ids, ids.map(() => media(rec(50, { genres: ["Drama"], tags: specific(["Family Drama", "Coming of Age"]) }))))),
      tenrai: () => ok({ data: [] }),
    });
    assert.deepEqual(result.cards.map(c => c.id), [50]);
  }],
  ["a shuffled shelf is drawn from a wider pool, so it rotates without losing the good ones", async () => {
    const seeds = [1, 2, 3];
    const cards = Array.from({ length: 10 }, (_, i) => rec(500 + i, { averageScore: 100 - i * 5 }).mediaRecommendation);
    const loaders = {
      anilistBatch: (ids) => ok(batchOf(ids, ids.map(() => media(...cards.map((m) => ({ mediaRecommendation: m })))))),
      tenrai: () => ok({ data: [] }),
    };
    const ranked = await loadForYou(seeds, new Set(), loaders, 2);
    assert.deepEqual(ranked.cards.map((c) => c.idMal), [500, 501], "unshuffled keeps the top of the ranking");
    const daily = await loadForYou(seeds, new Set(), loaders, 2, dailyRandom(1234));
    assert.equal(daily.cards.length, 2);
    // The pool is three times the shelf, so a daily hand can differ without reaching far down.
    const poolIds = new Set(cards.slice(0, 6).map((c) => c.idMal));
    assert.ok(daily.cards.every((c) => poolIds.has(c.idMal)), "only the top pool is shuffled");
    const sameDay = await loadForYou(seeds, new Set(), loaders, 2, dailyRandom(1234));
    assert.deepEqual(sameDay.cards.map((c) => c.idMal), daily.cards.map((c) => c.idMal), "stable within the day");
  }],
  ["genres that travel together are grouped into one cluster", () => {
    const titles = new Map([
      [1, ["Comedy", "Slice of Life"]],
      [2, ["Comedy", "Romance"]],
      [3, ["Comedy", "Slice of Life", "Romance"]],
      [4, ["Horror", "Mystery"]],
      [5, ["Horror", "Thriller"]],
      [6, ["Sports", "Drama"]],
    ]);
    const profile = buildTasteProfile([...titles.keys()], null, titles);
    const clusters = genreClusters(profile);
    assert.equal(clusters.length, 3, `expected three kinds of anime, got ${clusters.map((c) => c.label)}`);
    const comic = clusters.find((cluster) => cluster.genres.has("Comedy"));
    assert.ok(comic.genres.has("Slice of Life") && comic.genres.has("Romance"), "cute genres cluster together");
    const scary = clusters.find((cluster) => cluster.genres.has("Horror"));
    assert.ok(scary.genres.has("Mystery") && scary.genres.has("Thriller"), "horror cluster keeps its own");
    assert.ok(!comic.genres.has("Horror"), "clusters do not merge everything");
    // Without the per-title genres we can only fall back to one cluster per genre.
    assert.equal(genreClusters(new Map([["Comedy", 1]])).length, 1);
  }],
  ["the shelf cannot be filled by one kind of anime, however many genre labels it carries", () => {
    const titles = new Map([
      [1, ["Comedy", "Slice of Life"]],
      [2, ["Comedy", "Romance"]],
      [3, ["Comedy", "Slice of Life", "Romance"]],
      [4, ["Comedy", "Slice of Life"]],
      [5, ["Horror", "Mystery"]],
      [6, ["Horror", "Thriller"]],
      [7, ["Sports", "Drama"]],
      [8, ["Sports", "Drama"]],
    ]);
    const profile = buildTasteProfile([...titles.keys()], null, titles);
    // A pool dominated by cute shows that each carry a *different* genre label.
    const pool = [
      ...Array.from({ length: 9 }, (_, i) => rec(100 + i, { genres: ["Comedy", "Slice of Life"], averageScore: 90 - i }).mediaRecommendation),
      ...Array.from({ length: 9 }, (_, i) => rec(150 + i, { genres: ["Comedy", "Romance"], averageScore: 89 - i }).mediaRecommendation),
      ...Array.from({ length: 3 }, (_, i) => rec(300 + i, { genres: ["Horror", "Mystery"], averageScore: 80 - i }).mediaRecommendation),
      ...Array.from({ length: 3 }, (_, i) => rec(400 + i, { genres: ["Sports", "Drama"], averageScore: 79 - i }).mediaRecommendation),
    ];
    const out = spreadByCluster(pool, profile, 12, dailyRandom(21));
    assert.equal(out.length, 12, "a full row");
    assert.equal(new Set(out.map((c) => c.id)).size, 12, "no duplicates");
    const cute = out.filter((c) => (c.genres || []).includes("Comedy")).length;
    assert.ok(cute < 12, `cute shows did not take the row (${cute}/12)`);
    assert.ok(out.some((c) => (c.genres || []).includes("Horror")), "horror is represented");
    assert.ok(out.some((c) => (c.genres || []).includes("Sports")), "sports is represented");
  }],
  ["the cluster hand is stable within a day and different the next", () => {
    const titles = new Map([
      [1, ["Comedy", "Slice of Life"]],
      [2, ["Horror", "Mystery"]],
      [3, ["Sports", "Drama"]],
      [4, ["Comedy", "Romance"]],
    ]);
    const profile = buildTasteProfile([...titles.keys()], null, titles);
    const pool = Array.from({ length: 24 }, (_, i) => rec(500 + i, {
      genres: i % 3 === 0 ? ["Comedy", "Slice of Life"] : i % 3 === 1 ? ["Horror", "Mystery"] : ["Sports", "Drama"],
      averageScore: 80,
    }).mediaRecommendation);
    const a = spreadByCluster(pool, profile, 9, dailyRandom(5));
    const b = spreadByCluster(pool, profile, 9, dailyRandom(5));
    const c = spreadByCluster(pool, profile, 9, dailyRandom(6));
    assert.deepEqual(a.map((x) => x.id), b.map((x) => x.id), "same seed, same hand");
    assert.notDeepEqual(a.map((x) => x.id), c.map((x) => x.id), "a new day brings a new hand");
    assert.equal(spreadByCluster(pool, new Map(), 9, dailyRandom(5)).length, 9, "no profile still fills the row");
  }],
  ["every kind of anime on the list earns at least one card", () => {
    const titles = new Map([
      [1, ["Comedy", "Slice of Life"]], [2, ["Comedy", "Slice of Life"]], [3, ["Comedy", "Romance"]],
      [4, ["Horror", "Mystery"]], [5, ["Horror", "Mystery"]],
      [6, ["Sports", "Drama"]], [7, ["Sports", "Drama"]],
      [8, ["Action", "Fantasy"]], [9, ["Action", "Fantasy"]],
      [10, ["Thriller", "Mystery"]],
    ]);
    const profile = buildTasteProfile([...titles.keys()], null, titles);
    const pool = [
      ...Array.from({ length: 10 }, (_, i) => rec(700 + i, { genres: ["Comedy", "Slice of Life"] }).mediaRecommendation),
      ...Array.from({ length: 3 }, (_, i) => rec(750 + i, { genres: ["Horror", "Mystery"] }).mediaRecommendation),
      ...Array.from({ length: 3 }, (_, i) => rec(760 + i, { genres: ["Sports", "Drama"] }).mediaRecommendation),
      ...Array.from({ length: 3 }, (_, i) => rec(770 + i, { genres: ["Action", "Fantasy"] }).mediaRecommendation),
      ...Array.from({ length: 3 }, (_, i) => rec(780 + i, { genres: ["Thriller", "Mystery"] }).mediaRecommendation),
    ];
    const out = spreadByCluster(pool, profile, 12, dailyRandom(77));
    assert.equal(out.length, 12);
    for (const kind of ["Comedy", "Horror", "Sports", "Action", "Thriller"]) {
      assert.ok(out.some((card) => (card.genres || []).includes(kind)), `${kind} is missing from the row`);
    }
    // Shares follow the list: the cute cluster is the biggest, but far from the whole row.
    const cute = out.filter((card) => (card.genres || []).includes("Comedy")).length;
    assert.ok(cute <= 7, `cute cluster took ${cute} of 12`);
    assert.ok(cute >= 3, `cute cluster should still lead (${cute})`);
  }],
  ["a lopsided pool still shows the small cluster", () => {
    const titles = new Map([
      [1, ["Action", "Fantasy"]],
      [2, ["Action", "Fantasy"]],
      [3, ["Action", "Fantasy"]],
      [4, ["Romance", "Drama"]],
    ]);
    const profile = buildTasteProfile([...titles.keys()], null, titles);
    const pool = Array.from({ length: 24 }, (_, i) => rec(600 + i, { genres: i < 21 ? ["Action", "Fantasy"] : ["Romance", "Drama"] }).mediaRecommendation);
    const out = spreadByCluster(pool, profile, 12, dailyRandom(3));
    assert.ok(out.some((c) => (c.genres || []).includes("Romance")), "the small cluster still appears");
    assert.ok(out.filter((c) => (c.genres || []).includes("Action")).length <= 9);
  }],
  ["the For You line describes the list it was built from", () => {
    assert.equal(forYouSubtitle({}), "");
    assert.equal(forYouSubtitle(null), "");
    assert.equal(forYouSubtitle({ 1: {}, 2: {} }), "Based on the 2 titles you saved");
    assert.equal(forYouSubtitle({ 1: {} }), "Based on the 1 title you saved");
    assert.equal(
      forYouSubtitle({ 1: { isImported: true, importProvider: "anilist" }, 2: { isImported: true, importProvider: "anilist" } }),
      "Based on your imported AniList list · 2 titles",
    );
    assert.equal(
      forYouSubtitle({ 1: { isImported: true, importProvider: "mal" } }),
      "Based on your imported MyAnimeList list · 1 title",
    );
    assert.equal(
      forYouSubtitle({ 1: { isImported: true, importProvider: "anilist" }, 2: {}, 3: {} }),
      "Based on your imported AniList list · 1 title · 2 saved here",
    );
    // A mixed-provider list does not claim one provider.
    assert.equal(
      forYouSubtitle({ 1: { isImported: true, importProvider: "anilist" }, 2: { isImported: true, importProvider: "mal" } }),
      "Based on your imported list · 2 titles",
    );
    // A connected profile is a source in its own right — the shelf now works without any saves.
    assert.equal(forYouSubtitle({}, 5), "Based on 5 titles from your connected profile");
    assert.equal(forYouSubtitle(null, 1), "Based on 1 title from your connected profile");
    assert.equal(forYouSubtitle({ 1: {} }, 3), "Based on the 1 title you saved · plus 3 from your profile");
  }],
  ["topGenres picks the strongest genres and ignores one-title noise", () => {
    const profile = buildTasteProfile(
      [1, 2, 3],
      new Map([[1, 1], [2, 1], [3, 0.4]]),
      new Map([[1, ["Action", "Shounen"]], [2, ["Action"]], [3, ["Romance"]]]),
    );
    assert.deepEqual(topGenres(profile, 3, 0.35), ["Action", "Shounen"]);
    assert.deepEqual(topGenres(null), []);
  }],
  ["the discovery query searches the strongest genres, adult titles excluded", () => {
    const q = genreDiscoveryQuery(["Action", "Shounen"]);
    assert.ok(q.includes('genre_in: ["Action","Shounen"]'));
    assert.ok(q.includes("isAdult: false"));
    assert.ok(q.includes("sort: SCORE_DESC"));
    assert.ok(genreDiscoveryQuery(['He said "hi"']).includes('\\"hi\\"'), "quotes are escaped");
  }],
  ["discoveryCards maps a Page response and drops adult or MAL-less titles", () => {
    const out = discoveryCards({ data: { Page: { media: [
      { id: 1, idMal: 11, title: { english: "A" }, genres: ["Action"], isAdult: false },
      { id: 2, idMal: 12, title: { english: "B" }, isAdult: true },
      { id: 3, idMal: null, title: { english: "C" }, isAdult: false },
    ] } } });
    assert.deepEqual(out.map((c) => c.id), [11]);
    assert.deepEqual(discoveryCards(null), []);
  }],
  ["discovery titles join the ranking when the whole-list profile knows the genres", async () => {
    const discovered = [{ id: 9, idMal: 777, title: { english: "Found by genre" }, genres: ["Action", "Adventure"], averageScore: 85, isAdult: false }];
    const res = await loadForYou([1, 2], new Set(), {
      anilistBatch: (ids) => ok(batchOf(ids, [media(rec(11)), media(rec(12))])),
      tenrai: () => ok({ data: [] }),
      taste: (ids) => ok({ data: Object.fromEntries(ids.map((id, i) => [`s${i}`, { idMal: id, genres: ["Action", "Adventure"] }])) }),
      byGenre: (genres) => { assert.deepEqual(genres, ["Action", "Adventure"]); return ok({ data: { Page: { media: discovered } } }); },
    }, 10);
    assert.ok(res.cards.some((c) => c.id === 777), "the discovered title is offered");
  }],
  ["no discovery request is made without a taste profile", async () => {
    let asked = 0;
    const res = await loadForYou([1], new Set(), {
      anilistBatch: (ids) => ok(batchOf(ids, [media(rec(11))])),
      tenrai: () => ok({ data: [] }),
      byGenre: () => { asked += 1; return ok({ data: { Page: { media: [] } } }); },
    });
    assert.equal(asked, 0);
    assert.deepEqual(res.cards.map((c) => c.id), [11]);
  }],
  ["the list fingerprint only changes when the list changes", () => {
    const base = { 11: {}, 12: { isImported: true, importedScore: 8 }, 13: {} };
    const sameOtherOrder = { 13: {}, 11: {}, 12: { isImported: true, importedScore: 8 } };
    assert.equal(listFingerprint(base), listFingerprint(sameOtherOrder), "key order must not matter");
    assert.equal(listFingerprint({}), listFingerprint(null));

    const added = { ...base, 14: {} };
    const removed = { 11: {}, 12: { isImported: true, importedScore: 8 } };
    const rescored = { ...base, 12: { isImported: true, importedScore: 9 } };
    assert.notEqual(listFingerprint(added), listFingerprint(base), "a new heart reshuffles");
    assert.notEqual(listFingerprint(removed), listFingerprint(base), "a removal reshuffles");
    assert.notEqual(listFingerprint(rescored), listFingerprint(base), "a new rating reshuffles");
    // Junk keys are ignored, so a stray localStorage entry cannot churn the shelf.
    assert.equal(listFingerprint({ "not-an-id": {} }), listFingerprint({}));
  }],
  ["the shelf seed keeps a day stable but follows the list", () => {
    const list = { 11: {}, 12: {} };
    const day = 20000;
    assert.equal(shelfSeed(day, listFingerprint(list)), shelfSeed(day, listFingerprint({ 12: {}, 11: {} })));
    assert.notEqual(shelfSeed(day, listFingerprint(list)), shelfSeed(day + 1, listFingerprint(list)));
    assert.notEqual(
      shelfSeed(day, listFingerprint(list)),
      shelfSeed(day, listFingerprint({ 11: {}, 12: {}, 13: {} })),
      "adding a title reshuffles today",
    );
    // Same day, same list: the shuffle is identical, so the shelf cannot churn on a reload.
    const cards = Array.from({ length: 20 }, (_, i) => ({ id: i }));
    const a = shuffled(cards, dailyRandom(shelfSeed(day, listFingerprint(list)))).map((c) => c.id);
    const b = shuffled(cards, dailyRandom(shelfSeed(day, listFingerprint(list)))).map((c) => c.id);
    assert.deepEqual(a, b);
    const c = shuffled(cards, dailyRandom(shelfSeed(day, listFingerprint({ ...list, 13: {} })))).map((x) => x.id);
    assert.notDeepEqual(a, c, "a changed list produces a visibly different order");
  }],
  ["profileMediaIds collects every status, so nothing already on the profile can be suggested", () => {
    const entries = [
      { status: "CURRENT", media: { id: 1, idMal: 21 } },
      { status: "COMPLETED", media: { id: 2, idMal: 22 } },
      { status: "PLANNING", media: { id: 3, idMal: 23 } },
      { status: "PAUSED", media: { id: 4, idMal: 24 } },
      { status: "DROPPED", media: { id: 5, idMal: 25 } },
      { status: "REPEATING", media: { id: 6, idMal: 26 } },
      { status: "PLANNING", media: { id: 7 } },
      { media: null },
      null,
    ];
    const ids = profileMediaIds(entries);
    assert.deepEqual([...ids].sort(), ["21", "22", "23", "24", "25", "26"]);
    assert.equal(profileMediaIds(undefined).size, 0);
  }],
  ["a planning or dropped title never comes back from either source", async () => {
    const excluded = profileMediaIds([
      { status: "PLANNING", media: { idMal: 11 } },
      { status: "DROPPED", media: { idMal: 12 } },
    ]);
    const res = await loadForYou([11, 12, 13], excluded, {
      anilistBatch: (seeds) => ok(batchOf(seeds, [media(rec(11), rec(13), rec(15)), null, media(rec(12), rec(16))])),
      tenrai: () => ok({ data: [jikanRec(12), jikanRec(14)] }),
      byGenre: () => ok({ data: { Page: { media: [] } } }),
    });
    const ids = res.cards.map((c) => c.id);
    // 11 (planning) and 12 (dropped) are on the profile, so neither may surface here.
    assert.equal(ids.includes(11), false);
    assert.equal(ids.includes(12), false);
    assert.ok(ids.includes(13) && ids.includes(15) && ids.includes(16), ids.join(","));
  }],
  ["the profile is excluded by both catalogues' numbers and by title, in every status", () => {
    const { ids, titles } = profileExclusion([
      { status: "CURRENT", media: { id: 1, idMal: 21, title: { english: "Frieren", romaji: "Sousou no Frieren" } } },
      { status: "COMPLETED", media: { id: 2, idMal: 22, title: { english: "Clannad" } } },
      { status: "PLANNING", media: { id: 3, idMal: 23, title: { romaji: "Kanon (2006)" } } },
      { status: "PAUSED", media: { id: 4, idMal: 24, title: { english: "Air" } } },
      { status: "DROPPED", media: { id: 5, idMal: 25, title: { english: "Little Busters!" } } },
      { status: "REPEATING", media: { id: 6, idMal: 26, title: { english: "Angel Beats!" } } },
      { status: "COMPLETED", media: { id: 7, idMal: null, title: { english: "One Piece" } } },
      { media: null },
      null,
    ]);
    for (const id of ["21", "22", "23", "24", "25", "26"]) assert.ok(ids.has(id), `MAL id ${id}`);
    for (const id of ["1", "2", "3", "4", "5", "6", "7"]) assert.ok(ids.has(id), `AniList id ${id}`);
    assert.ok(titles.has("little busters"), "a dropped title is remembered by name too");
    assert.equal(titleKey("Kanon (2006)"), "kanon 2006", "punctuation and case do not matter");
    assert.equal(profileExclusion(undefined).ids.size, 0);
  }],
  ["a recommendation is dropped when the other catalogue knows it, or when the name matches", () => {
    const perSeed = [[
      rec(40),                                            // free
      rec(41, { id: 9001 }),                              // the AniList id is on the profile
      rec(42, { title: { english: "Little  Busters!", romaji: "Little Busters!" } }),
    ].map((node) => node.mediaRecommendation)];
    const { ids, titles } = profileExclusion([
      { status: "COMPLETED", media: { id: 9001, idMal: 999 } },
      { status: "DROPPED", media: { id: 5, idMal: 5, title: { english: "Little Busters!" } } },
    ]);
    const cards = rankCards(perSeed, ids, 10, { titles });
    assert.deepEqual(cards.map((c) => c.idMal), [40], "only the title nobody has seen yet survives");
  }],
  ["genre-only fallback removes unrelated recommendations outside the taste profile", () => {
    const profile = buildTasteProfile([1, 2], null, new Map([[1, ["Comedy"]], [2, ["Comedy"]]]));
    const avoid = buildAvoidProfile([
      { status: "DROPPED", media: { genres: ["Ecchi", "Comedy"] } },
      { status: "DROPPED", media: { genres: ["Ecchi"] } },
    ]);
    assert.equal(avoid.get("Ecchi"), 1, "the strongest dislike is 1");
    assert.equal(buildAvoidProfile([{ status: "PAUSED", media: { genres: ["Drama"] } }]).size, 0, "a pause alone is not treated as a dislike");
    assert.equal(buildAvoidProfile([{ status: "DROPPED", score: 9, media: { genres: ["Drama"] } }]).size, 0, "a well-rated dropped title is not treated as disliked");
    const liked = rec(50, { genres: ["Comedy"], averageScore: 70 }).mediaRecommendation;
    const droppedGenre = rec(51, { genres: ["Ecchi"], averageScore: 70 }).mediaRecommendation;
    const mixed = rec(52, { genres: ["Comedy", "Ecchi"], averageScore: 100 }).mediaRecommendation;
    const perSeed = [[liked, droppedGenre, mixed], [droppedGenre, mixed], [droppedGenre, mixed]];
    const plain = rankCards(perSeed, new Set(), 3, { profile });
    assert.deepEqual(plain.map(card => card.idMal), [52, 50], "the unrelated genre is filtered; matching titles remain");
    const withAvoid = rankCards(perSeed, new Set(), 3, { profile, avoid });
    assert.deepEqual(withAvoid.map(card => card.idMal), [50], "a strong dislike removes the mixed poor-fit suggestion");
  }],
  ["the profile's own ratings seed the crawl, its dropped titles never do", () => {
    const rows = profileSeeds([
      { status: "COMPLETED", score: 9, media: { idMal: 101 } },
      { status: "COMPLETED", score: 7, media: { idMal: 102 } },
      { status: "COMPLETED", score: 10, media: { idMal: 103 } },
      { status: "DROPPED", score: 9, media: { idMal: 104 } },     // dropped, even if rated
      { status: "COMPLETED", score: 3, media: { idMal: 105 } },   // disliked
      { status: "CURRENT", media: { idMal: 106 } },               // unrated
      { status: "COMPLETED", score: 8, media: { idMal: null } },  // no MAL id: cannot be asked about
      { status: "COMPLETED", score: 8, media: { idMal: 107, isAdult: true } },
      null,
    ]);
    assert.deepEqual(rows.map((r) => r.id), [103, 101, 102, 106]);
    assert.ok(rows[0].weight > rows[1].weight && rows[1].weight > rows[2].weight, "10/10 votes loudest");
    assert.equal(profileSeeds([{ status: "PLANNING", media: { idMal: 1 } }], { limit: 0 }).length, 0);
    assert.ok(PROFILE_SEED_LIMIT >= 20, "a big profile still contributes a real sample");
  }],
  ["explicit profile dislikes become bounded negative recommendation seeds", () => {
    const rows = profileNegativeSeeds([
      { status: "DROPPED", score: 0, media: { idMal: 201 } },
      { status: "COMPLETED", score: 3, media: { idMal: 202 } },
      { status: "DROPPED", score: 9, media: { idMal: 203 } },
      { status: "PAUSED", media: { idMal: 204 } },
      { status: "DROPPED", media: { idMal: 205, isAdult: true } },
    ]);
    assert.deepEqual(rows, [{ id: 201, weight: -0.8 }, { id: 202, weight: -0.6 }]);
  }],
  ["a whole profile only filters: nothing on it is ever suggested, by id or by name", async () => {
    const entries = [
      { status: "COMPLETED", score: 9, media: { id: 1, idMal: 11, title: { english: "Seen" }, isAdult: false } },
      { status: "PLANNING", media: { id: 2, idMal: 12, title: { english: "Planned" }, isAdult: false } },
      { status: "DROPPED", score: 8, media: { id: 3, idMal: 13, title: { english: "Dropped" }, isAdult: false } },
      { status: "PAUSED", media: { id: 4, idMal: 14, title: { english: "Paused" }, isAdult: false } },
      { status: "CURRENT", media: { id: 5, idMal: 15, title: { english: "Watching" }, isAdult: false } },
    ];
    const { ids, titles } = profileExclusion(entries);
    const seeds = profileSeeds(entries).map((row) => row.id);
    const res = await loadForYou(seeds, ids, {
      anilistBatch: (batch) => ok(
        batchOf(batch, batch.map(() => media(
          ...[11, 12, 13, 14, 15, 16].map(id => rec(id, { genres: ["Drama"], tags: specific(["Slice of Life", "Family Drama"]) })),
        ))),
      ),
      tenrai: () => ok({ data: [jikanRec(11), jikanRec(16)] }),
      byGenre: () => ok({ data: { Page: { media: [] } } }),
      taste: (batch) => ok({ data: Object.fromEntries(batch.map((id) => [`s${id}`, { idMal: id, genres: ["Drama"], tags: specific(["Slice of Life", "Family Drama"]) }])) }),
    }, 24, null, { titles });
    assert.deepEqual(res.cards.map((c) => c.id), [16], "only the unseen title comes back");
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

const specific = names => names.map(name => ({name,rank:90}));
const signalCases = [
  ["real GraphQL parser accepts all live query builders and Media owns the recommendations", () => {
    for (const query of [FOR_YOU_QUERY,forYouBatchQuery([1,2]),tasteBatchQuery([1,2]),genreDiscoveryQuery(['Drama','Mystery'])]) assert.ok(parse(query));
    const media=parse(forYouBatchQuery([1])).definitions[0].selectionSet.selections[0];
    assert.equal(media.name.value,'Media');
    assert.equal(media.selectionSet.selections[0].name.value,'recommendations');
  }],
  ["canonical IDs never query an AniList-only key as MAL", () => {
    assert.deepEqual(Object.keys(canonicalSavedList({123:{idMal:44},88:{idAniList:88},9:{}})),['9','44']);
    assert.deepEqual(Object.keys(canonicalSavedList({88:{idAniList:88}}, id => id === 88 ? 22 : null)),['22']);
  }],
  ["deep taste analysis selects only story tags supported across multiple list titles", () => {
    const details = new Map([
      [1, { tags: specific(["Found Family", "Time Loop"]) }],
      [2, { tags: specific(["Found Family", "Time Loop"]) }],
      [3, { tags: specific(["Found Family", "Space Opera"]) }],
      [4, { tags: specific(["Found Family", "One-off Theme"]) }],
    ]);
    const selected = topTasteTags(details, null, 5);
    assert.ok(selected.includes("Found Family") && selected.includes("Time Loop"));
    assert.ok(!selected.includes("One-off Theme"), "one-title noise does not drive discovery queries");
    const query = genreDiscoveryQuery(["Drama"], 24, ["Found Family"]);
    assert.ok(query.includes('tag_in: ["Found Family"]'), "candidate search asks AniList for recurrent list themes");
  }],
  ["specific story themes beat a broad genre or kitchen-sink match", () => {
    const seed={genres:['Drama','Mystery'],tags:specific(['Time Manipulation','Psychological','Tragedy'])};
    const close={id:101,genres:['Drama','Mystery'],tags:specific(['Time Manipulation','Psychological','Tragedy'])};
    const broad={id:102,genres:['Drama'],tags:specific(['School','Male Protagonist'])};
    const stuffed={id:103,genres:['Drama','Mystery'],tags:specific(['Time Manipulation','Psychological','Tragedy',...Array.from({length:20},(_,i)=>'Other '+i)])};
    assert.equal(storyAffinity(broad,seed),0);
    assert.ok(storyAffinity(close,seed)>storyAffinity(stuffed,seed));
    const out=rankCards([[broad,broad,close,stuffed]],new Set(),24,{seedDetails:new Map([[1,seed]])});
    assert.equal(out[0].id, 101, "the tight story match leads, while the graph still contributes lower-confidence alternatives");
  }],
  ["taste analysis and recommendation lookups start together so first load is faster", async () => {
    let releaseTaste, releaseEdges;
    const started = [];
    const tasteResult = new Promise(resolve => { releaseTaste = resolve; });
    const edgeResult = new Promise(resolve => { releaseEdges = resolve; });
    const loading = loadForYou([1], new Set(), {
      taste: () => { started.push("taste"); return tasteResult; },
      anilistBatch: () => { started.push("edges"); return edgeResult; },
      tenrai: async () => ({ data: [] }),
    });
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(started.sort(), ["edges", "taste"], "both independent analyses are in flight before either response is awaited");
    releaseTaste({ data: { s0: { idMal: 1, genres: ["Drama"], tags: specific(["Found Family", "Time Loop"]) } } });
    releaseEdges(batchOf([1], [media(rec(101, { genres: ["Drama"], tags: specific(["Found Family", "Time Loop"]) }))]));
    const result = await loading;
    assert.deepEqual(result.cards.map(card => card.id), [101]);
  }],
  ["large-list requests use bounded waves instead of serial fetches or a request burst", async () => {
    let activeTaste = 0, activeEdges = 0, maxTaste = 0, maxEdges = 0;
    const delay = () => new Promise(resolve => setTimeout(resolve, 5));
    const seeds = Array.from({ length: 120 }, (_, index) => index + 1);
    await loadForYou(seeds, new Set(), {
      taste: async ids => {
        activeTaste += 1; maxTaste = Math.max(maxTaste, activeTaste);
        await delay(); activeTaste -= 1;
        return { data: Object.fromEntries(ids.map((id, index) => [`s${index}`, { idMal: id, genres: ["Drama"], tags: [] }])) };
      },
      anilistBatch: async ids => {
        activeEdges += 1; maxEdges = Math.max(maxEdges, activeEdges);
        await delay(); activeEdges -= 1;
        return batchOf(ids, ids.map(id => media(rec(5000 + id))));
      },
      tenrai: async () => ({ data: [] }),
    }, 24);
    assert.equal(maxTaste, 2, "taste chunks overlap, capped at two");
    assert.equal(maxEdges, 2, "recommendation chunks overlap, capped at two");
  }],
  ["whole-list story consensus outranks a recommendation tied to only one title", () => {
    const details = new Map([
      [1, { genres: ["Drama"], tags: specific(["Found Family", "Time Loop"]) }],
      [2, { genres: ["Drama"], tags: specific(["Found Family", "Time Loop"]) }],
      [3, { genres: ["Sci-Fi"], tags: specific(["Space Opera", "Mecha"]) }],
    ]);
    const profile = buildStoryProfile(details);
    const recurring = { id: 101, genres: ["Drama"], tags: specific(["Found Family", "Time Loop", "Comedy"]) };
    const oneListOnly = { id: 102, genres: ["Sci-Fi"], tags: specific(["Space Opera", "Mecha", "War"]) };
    assert.ok(storyProfileAffinity(recurring, profile) > storyProfileAffinity(oneListOnly, profile), "repeated themes across My List count more than a one-off cluster");
    const ranked = rankCards([[recurring, oneListOnly], [recurring, oneListOnly], [oneListOnly]], new Set(), 10, {
      seedDetails: details,
      seedWeights: new Map([[1, 1], [2, 1], [3, 1]]),
    });
    assert.equal(ranked[0].id, 101, "whole-list agreement beats extra votes from a single seed");
  }],
  ["a popular recommendation tied to one outlier cannot outrank themes repeated across a large list", () => {
    const details = new Map(Array.from({ length: 10 }, (_, index) => [
      index + 1,
      index === 9
        ? { genres: ["Action"], tags: specific(["Revenge Plot", "Summoned Hero", "Demon Lord"]) }
        : { genres: ["Drama", "Slice of Life"], tags: specific(["Found Family", "Quiet Life", "Character Growth"]) },
    ]));
    const common = { id: 201, genres: ["Drama", "Slice of Life"], tags: specific(["Found Family", "Quiet Life", "Character Growth"]) };
    const outlier = { id: 202, genres: ["Action"], tags: specific(["Revenge Plot", "Summoned Hero", "Demon Lord"]) };
    const ranked = rankCards(Array.from({ length: 10 }, (_, index) => index === 9 ? [common, outlier] : [common]), new Set(), 10, {
      profile: buildTasteProfile([...details.keys()], null, new Map([...details].map(([id, media]) => [id, media.genres]))),
      seedDetails: details,
      seedWeights: new Map([...details.keys()].map(id => [id, 1])),
    });
    assert.deepEqual(ranked.map(card => card.id), [201], "even maximum recommendation votes cannot rescue a one-title outlier");
  }],
  ["titles matching rejected profile themes are scored below equally relevant positive matches", () => {
    const liked = new Map([
      [1, { genres: ["Adventure"], tags: specific(["Found Family", "Journey", "Character Growth"]) }],
      [2, { genres: ["Adventure"], tags: specific(["Found Family", "Journey", "Character Growth"]) }],
    ]);
    const disliked = new Map([[90, { genres: ["Horror"], tags: specific(["Gore", "Body Horror", "Cruelty"]) }]]);
    const good = { id: 501, genres: ["Adventure"], tags: specific(["Found Family", "Journey", "Character Growth"]) };
    const poorFit = { id: 502, genres: ["Adventure", "Horror"], tags: specific(["Found Family", "Journey", "Character Growth", "Gore", "Body Horror", "Cruelty"]) };
    const ranked = rankCards([[good, poorFit], [good, poorFit]], new Set(), 5, {
      seedDetails: liked,
      seedWeights: new Map([[1, 1], [2, 1]]),
      negativeDetails: disliked,
    });
    assert.equal(ranked[0].id, 501, "positive similarity is reduced by the explicit negative-profile match");
  }],
  ["recommendation popularity cannot bypass the explicit My List similarity gate", () => {
    const details = new Map([
      [1, { genres: ["Drama"], tags: specific(["Family Drama", "Coming of Age"]) }],
      [2, { genres: ["Drama"], tags: specific(["Family Drama", "Coming of Age"]) }],
      [3, { genres: ["Comedy"], tags: specific(["Workplace Comedy", "Slapstick"]) }],
    ]);
    const unrelated = { id: 401, genres: [], tags: [], averageScore: 99 };
    const ranked = rankCards([[unrelated], [unrelated], [unrelated]], new Set(), 5, {
      seedDetails: details,
      seedWeights: new Map([[1, 1], [2, 1], [3, 1]]),
    });
    assert.deepEqual(ranked, [], "recommendation links and popularity are not enough without content similarity");
  }],
  ["spoiler tags never supply affinity", () => {
    const seed={tags:specific(['Secret identity','Time Loop']).map(t=>({...t,isGeneralSpoiler:true}))};
    assert.equal(storyAffinity({tags:specific(['Secret identity','Time Loop'])},seed),0);
  }],
  ["full-list tags are cached and list edits change the actual candidates", async () => {
    const store=new Map(), cache={get:id=>store.get(id)||null,set:(id,value)=>store.set(id,value)};
    const groups={1:['Space Opera','Military'],2:['Cooking','Workplace']};
    const loaders={taste:async ids=>({data:Object.fromEntries(ids.map((id,i)=>['s'+i,{idMal:id,genres:['Drama'],tags:specific(groups[id])}]))}),
      anilistBatch:async ids=>batchOf(ids,ids.map(id=>media(rec(id+100,{genres:['Drama'],tags:specific(groups[id])})))),tenrai:async()=>({data:[]})};
    const one=await loadForYou([1],new Set(),loaders,24,null,{tasteCache:cache});
    const two=await loadForYou([2],new Set(),loaders,24,null,{tasteCache:cache});
    assert.deepEqual(one.cards.map(c=>c.id),[101]);
    assert.deepEqual(two.cards.map(c=>c.id),[102]);
    assert.equal(store.get(1).genres.length,1);
    assert.equal(store.get(1).tags.length,2);
  }],
  ["daily refresh is scheduled and old generation stops crawling", async () => {
    const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
    assert.ok(app.includes('setInterval(refreshDay, 60000)'));
    assert.ok(app.includes('Comparing all ${Object.keys(manualList).length || profileSeedRows.length} titles'));
    assert.ok(app.includes('loading={recLoading}'), 'the shelf shows skeletons, not provisional cards, until analysis completes');
    assert.ok(app.includes('profileSeedRows, profileNegativeRows, recommendationDay, recRetry,'));
    let calls=0;
    await loadForYou([1,2],new Set(),{taste:async()=>({}),anilistBatch:async()=>{calls++;return{};}},24,null,{cancelled:()=>true});
    assert.equal(calls,0);
  }],
];

let failed = 0;
const all = cases.concat(forYouCases, signalCases);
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
