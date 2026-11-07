// Unit check for src/forYou.js (home "For You" seeds and ranking).
import assert from "node:assert/strict";
import {
  affinity, anilistCards, bandShuffle, blockBySequel, buildTasteProfile, candidateBatchQuery,
  candidateInfo, createRecCache, dailyRandom, dayNumber, discoveryCards, discoveryQuery,
  FOR_YOU_CHUNK, FOR_YOU_TENRAI_SEEDS, forYouBatchQuery, forYouSeeds, franchiseKey, genreAffinity,
  genreDiscoveryQuery, listFingerprint, loadForYou, negativeAffinity, negativeProfile,
  bestSegment, buildSegments, mainstreamness, passesQualityGate, popularityOf, prefersTv, profileMediaIds, rankCards, rankForYou, shelfSeed, shuffled,
  SIDE_FORMATS, signatureMatch, signatureTags, splitBatch, steeredProfile, tagDiscoveryQuery,
  tagAffinity, TASTE_CHUNK, TASTE_CONCURRENCY, TASTE_MAX, tasteBatchQuery, tasteGenres, tasteInfo, tenrainCards,
  topGenres, topTags,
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
      [payload(rec(5, { averageScore: 70, popularity: 20000 }), rec(6, { averageScore: 90, popularity: 20000 }))],
      new Set(),
    );
    assert.deepEqual(out.map((a) => a.id), [6, 5]);
  }],
  ["poorly-scored, low-popularity filler is dropped before ranking", () => {
    const out = rankForYou(
      [payload(rec(7, { averageScore: 48, popularity: 40 }), rec(8, { averageScore: 48, popularity: 90000 }))],
      new Set(),
    );
    assert.deepEqual(out.map((a) => a.id), [8], "an obscure 4.8/10 is not a suggestion");
  }],
  ["a title almost nobody has scored is not suggested unless it is outstanding", () => {
    assert.equal(passesQualityGate({ id: 1, averageScore: 70, popularity: 300 }), false);
    assert.equal(passesQualityGate({ id: 4, averageScore: 72, popularity: 300 }), false, "mediocre obscurity is out");
    assert.equal(passesQualityGate({ id: 2, averageScore: 88, popularity: 300 }), true, "a loved hidden gem may stay");
    assert.equal(passesQualityGate({ id: 5, averageScore: 78, popularity: 300 }), true, "a niche 7.8 does not need a crowd");
    assert.equal(passesQualityGate({ id: 3, averageScore: 70, popularity: 30000 }), true);
  }],
  ["music videos and adult titles never reach the shelf", () => {
    const out = rankForYou(
      [payload(rec(9, { format: "MUSIC", popularity: 90000 }), rec(10, { isAdult: true }), rec(11, { popularity: 90000 }))],
      new Set(),
    );
    assert.deepEqual(out.map((a) => a.id), [11]);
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

// Mirrors loadTasteProfile: the info map is kept on the profile so segments can be built from it.
const makeProfile = (info, weights = null) => {
  const profile = steeredProfile(buildTasteProfile([...info.keys()], weights, info));
  profile.infoById = info;
  return profile;
};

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
    assert.deepEqual(res.cards, []);
    assert.equal(res.source, null);
    assert.equal(res.error, "");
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
  ["the taste query reads genres, tags, length and era for many titles at once", () => {
    const q = tasteBatchQuery([1, 2, 3]);
    assert.ok(q.includes("s0: Media(idMal: 1, type: ANIME)"));
    assert.ok(q.includes("idMal"), "the id comes back");
    assert.ok(q.includes("genres"));
    assert.ok(q.includes("tags { name rank }"), "tags are what make the profile precise");
    assert.ok(q.includes("episodes") && q.includes("seasonYear") && q.includes("format"));
    assert.ok(q.includes("s2: Media(idMal: 3, type: ANIME)"));
    const many = tasteBatchQuery(Array.from({ length: TASTE_CHUNK }, (_, i) => i + 1));
    assert.equal((many.match(/Media\(idMal:/g) || []).length, TASTE_CHUNK, "one aliased lookup per title");
    assert.ok(tasteBatchQuery([0, -1, "x", 7]).includes("Media(idMal: 7"), "invalid ids are dropped");
  }],
  ["tasteGenres reads the aliased response and keeps unknown genres empty", () => {
    const out = tasteGenres({ data: {
      s0: { idMal: 5, genres: ["Action", "Drama"] },
      s1: null,
      s2: { idMal: 6 },
    } });
    assert.deepEqual(out, [{ id: 5, genres: ["Action", "Drama"] }, { id: 6, genres: [] }]);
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
    assert.equal(profile.genres.get("Action"), 1, "Action is the strongest genre");
    assert.ok(profile.genres.get("Romance") < profile.genres.get("Action"));
    assert.ok(profile.genres.get("Shounen") < profile.genres.get("Action"), "a single-title genre ranks lower");
    assert.equal(profile.count, 3);
    assert.equal(buildTasteProfile([9], weights, genres).genres.size, 0, "nothing known, empty profile");
  }],
  ["the profile also learns tags, ranked by how central they are", () => {
    const info = new Map([
      [1, { id: 1, genres: ["Drama"], tags: [{ name: "Iyashikei", rank: 100 }, { name: "Coming of Age", rank: 40 }], format: "TV", episodes: 12, seasonYear: 2010 }],
      [2, { id: 2, genres: ["Drama"], tags: [{ name: "Iyashikei", rank: 80 }], format: "TV", episodes: 24, seasonYear: 2012 }],
      [3, { id: 3, genres: ["Action"], tags: [{ name: "Super Power", rank: 100 }], format: "MOVIE", episodes: 1, seasonYear: 1998 }],
    ]);
    const profile = buildTasteProfile([1, 2, 3], null, info);
    assert.equal(profile.tags.get("Iyashikei"), 1, "the recurring, central tag leads");
    assert.ok(profile.tags.get("Super Power") < profile.tags.get("Iyashikei"));
    assert.ok(profile.tags.get("Coming of Age") < profile.tags.get("Iyashikei"), "rank scales the weight");
    assert.equal(profile.medianEpisodes, 12);
    assert.equal(profile.medianYear, 2010);
    // A tag carried by one title is discounted, so it cannot define the profile on its own.
    assert.deepEqual(topTags(profile, 3, 0.5), ["Iyashikei"]);
  }],
  ["tag affinity rewards a candidate that is centrally what you love", () => {
    const profile = buildTasteProfile(
      [1, 2],
      null,
      new Map([
        [1, { id: 1, genres: ["Slice of Life"], tags: [{ name: "Iyashikei", rank: 100 }] }],
        [2, { id: 2, genres: ["Slice of Life"], tags: [{ name: "Iyashikei", rank: 90 }] }],
      ]),
    );
    const central = { genres: ["Slice of Life"], tagRanks: [{ name: "Iyashikei", rank: 100 }] };
    const loose = { genres: ["Slice of Life"], tagRanks: [{ name: "Iyashikei", rank: 10 }] };
    const unrelated = { genres: ["Slice of Life"], tagRanks: [{ name: "Mecha", rank: 100 }] };
    assert.ok(tagAffinity(central, profile) > tagAffinity(loose, profile));
    assert.equal(tagAffinity(unrelated, profile), 0);
    assert.ok(affinity(central, profile) > affinity(unrelated, profile));
    assert.equal(affinity(central, null), 0);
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
      [rec(20, { averageScore: 75, popularity: 30000 }).mediaRecommendation],
      [rec(21, { averageScore: 75, popularity: 30000 }).mediaRecommendation],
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
    assert.deepEqual(tasteStore.get(1), { id: 1, genres: ["Action"], tags: [], format: "", episodes: 0, seasonYear: 0, popularity: 0 });
  }],
  ["a broken taste request never takes the shelf down", async () => {
    const res = await loadForYou([1, 2], new Set(), {
      anilistBatch: (ids) => ok(batchOf(ids, [media(rec(11)), media(rec(12))])),
      tenrai: () => ok({ data: [] }),
      taste: () => fail("AniList rate limit reached."),
    });
    assert.equal(res.source, "anilist");
    assert.deepEqual(res.cards.map((c) => c.id).sort(), [11, 12]);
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
    const poolIds = new Set(cards.slice(0, 4).map((c) => c.idMal));
    assert.ok(daily.cards.every((c) => poolIds.has(c.idMal)), "only the top pool is shuffled");
    const sameDay = await loadForYou(seeds, new Set(), loaders, 2, dailyRandom(1234));
    assert.deepEqual(sameDay.cards.map((c) => c.idMal), daily.cards.map((c) => c.idMal), "stable within the day");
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
    const discovered = [{ id: 9, idMal: 777, title: { english: "Found by genre" }, genres: ["Action"], averageScore: 85, isAdult: false }];
    const res = await loadForYou([1, 2], new Set(), {
      anilistBatch: (ids) => ok(batchOf(ids, [media(rec(11)), media(rec(12))])),
      tenrai: () => ok({ data: [] }),
      taste: (ids) => ok({ data: Object.fromEntries(ids.map((id, i) => [`s${i}`, { idMal: id, genres: ["Action"] }])) }),
      discovery: (query) => {
        assert.ok(/Page\(perPage:/.test(query), "one Page request, built from the profile");
        return ok({ data: { Page: { media: discovered } } });
      },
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
  ["dropped titles teach the negative side of taste", () => {
    const entries = [
      { status: "DROPPED", media: { idMal: 1, genres: ["Mecha"], title: { english: "Mecha Show" } } },
      { status: "PAUSED", media: { idMal: 2, genres: ["Mecha", "Action"], title: { english: "Another" } } },
      { status: "COMPLETED", media: { idMal: 3, genres: ["Mecha"], title: { english: "Finished" } } },
      { status: "DROPPED", media: { idMal: 4, genres: ["Mecha"], title: { english: "Saved anyway" } } },
    ];
    const negative = negativeProfile(entries, new Set(["4"]));
    assert.deepEqual(negative.titles, ["Mecha Show", "Another"], "completed and saved titles are not negatives");
    assert.equal(negative.genres.get("Mecha"), 1);
    assert.ok(negative.genres.get("Action") <= 1);
    assert.equal(negativeProfile(null, new Set()).titles.length, 0);
  }],
  ["a candidate that only matches what you dropped is removed", () => {
    const negative = { genres: new Map([["Mecha", 1]]), titles: ["Mecha Show"] };
    const profile = buildTasteProfile([1], null, new Map([[1, ["Slice of Life"]]]));
    const cards = anilistCards(payload(
      rec(30, { genres: ["Mecha"], averageScore: 80, popularity: 50000 }),
      rec(31, { genres: ["Slice of Life"], averageScore: 80, popularity: 50000 }),
    ));
    const out = rankCards([cards], new Set(), 10, { profile, negative });
    assert.deepEqual(out.map((c) => c.id), [31], "the dropped-looking title is vetoed");
    // Without the negative profile the same title is allowed, just ranked lower.
    const without = rankCards([cards], new Set(), 10, { profile });
    assert.equal(without.length, 2);
  }],
  ["a sequel of a show you have not seen is removed, one you have seen is kept", () => {
    const [card] = anilistCards(payload(rec(40, { averageScore: 85, popularity: 60000 })));
    const details = new Map([[40, { prequelIds: [39], tags: [], popularity: 60000, averageScore: 85, format: "TV", episodes: 12, seasonYear: 2015 }]]);
    assert.equal(blockBySequel(card, details.get(40), new Set(["1"])), true);
    assert.equal(blockBySequel(card, details.get(40), new Set(["1", "39"])), false);
    // No prequel at all: nothing to block.
    assert.equal(blockBySequel({ id: 41 }, { prequelIds: [] }, new Set()), false);
    const blocked = rankCards([[card]], new Set(), 10, { details, listIds: new Set(["1"]) });
    assert.deepEqual(blocked, [], "Season 2 of an unseen show is not a suggestion");
    const allowed = rankCards([[card]], new Set(), 10, { details, listIds: new Set(["39"]) });
    assert.deepEqual(allowed.map((c) => c.id), [40]);
  }],
  ["candidateBatchQuery asks for tags, prequels and popularity", () => {
    const q = candidateBatchQuery([11, 12]);
    assert.ok(q.includes("c0: Media(idMal: 11, type: ANIME)"));
    assert.ok(q.includes("tags { name rank }"));
    assert.ok(q.includes("relations { edges { relationType node { idMal } } }"));
    assert.ok(q.includes("popularity") && q.includes("averageScore"));
    assert.equal((q.match(/Media\(idMal:/g) || []).length, 2);
  }],
  ["candidateInfo reads tags and prequel/parent ids", () => {
    const info = candidateInfo({ data: {
      c0: {
        idMal: 50,
        popularity: 1234,
        averageScore: 77,
        format: "TV",
        episodes: 12,
        seasonYear: 2019,
        tags: [{ name: "Iyashikei", rank: 90 }, { name: "", rank: 10 }],
        relations: { edges: [
          { relationType: "PREQUEL", node: { idMal: 49 } },
          { relationType: "SEQUEL", node: { idMal: 51 } },
          { relationType: "PARENT", node: { idMal: 48 } },
          { relationType: "SIDE_STORY", node: { idMal: 47 } },
        ] },
      },
      c1: null,
    } });
    assert.equal(info.size, 1);
    const entry = info.get(50);
    assert.deepEqual(entry.tags, [{ name: "Iyashikei", rank: 90 }]);
    assert.deepEqual(entry.prequelIds, [49, 48], "prequels and parents both count");
    assert.equal(entry.popularity, 1234);
    assert.equal(candidateInfo(null).size, 0);
  }],
  ["the second look changes the order: tags decide between equal votes", async () => {
    const seedTitles = new Map([[1, "Clannad"]]);
    const make = (ids) => ok(batchOf(ids, ids.map(() => media(
      rec(60, { genres: ["Drama"], averageScore: 85, popularity: 50000 }),
      rec(61, { genres: ["Drama"], averageScore: 85, popularity: 50000 }),
    ))));
    const withoutDetails = await loadForYou([1], new Set(), {
      anilistBatch: make,
      taste: () => ok({ data: { s0: { idMal: 1, genres: ["Drama"], tags: [{ name: "Iyashikei", rank: 100 }] } } }),
      tenrai: () => ok({ data: [] }),
    }, 10);
    assert.equal(withoutDetails.cards.length, 2, "both survive the first pass");

    const withDetails = await loadForYou([1], new Set(), {
      anilistBatch: make,
      taste: () => ok({ data: { s0: { idMal: 1, genres: ["Drama"], tags: [{ name: "Iyashikei", rank: 100 }] } } }),
      details: (ids) => {
        assert.ok(ids.includes(60) && ids.includes(61));
        return ok({ data: {
          c0: { idMal: 61, popularity: 50000, averageScore: 85, format: "TV", episodes: 13, seasonYear: 2015, tags: [{ name: "Iyashikei", rank: 100 }], relations: { edges: [] } },
          c1: { idMal: 60, popularity: 50000, averageScore: 85, format: "TV", episodes: 13, seasonYear: 2015, tags: [{ name: "Mecha", rank: 100 }], relations: { edges: [] } },
        } });
      },
      tenrai: () => ok({ data: [] }),
    }, 10, null, { seedTitles });
    assert.equal(withDetails.cards[0].id, 61, "the tag match wins once the tags are known");
    assert.equal(withDetails.cards[0].why, "Because you loved Clannad");
  }],
  ["the defining tags of a list are found by weight *and* coverage", () => {
    const titles = (tag, rank, n) => Array.from({ length: n }, (_, i) => ({
      id: i + 1,
      genres: ["Drama"],
      tags: [{ name: "Female Protagonist", rank }, { name: tag, rank: 40 }],
    }));
    const info = new Map();
    titles("One-Off Tag", 100, 6).forEach((entry, i) => info.set(i + 1, entry));
    // A tag carried by everything beats a heavy tag carried by one title.
    const profile = steeredProfile(buildTasteProfile([...info.keys()], null, info));
    assert.deepEqual(profile.signature, ["Female Protagonist"]);
    assert.ok(profile.signatureStrength >= 0.99, "coverage is reported");

    const oneOff = new Map([
      [1, { id: 1, genres: ["Drama"], tags: [{ name: "Female Protagonist", rank: 90 }] }],
      [2, { id: 2, genres: ["Drama"], tags: [{ name: "Female Protagonist", rank: 80 }] }],
      [3, { id: 3, genres: ["Drama"], tags: [{ name: "Female Protagonist", rank: 70 }] }],
      [4, { id: 4, genres: ["Drama"], tags: [{ name: "Rare Thing", rank: 100 }] }],
    ]);
    const small = steeredProfile(buildTasteProfile([1, 2, 3, 4], null, oneOff));
    assert.deepEqual(small.signature, ["Female Protagonist"], "three of four titles is a defining tag");
    assert.deepEqual(steeredProfile(buildTasteProfile([4], null, oneOff)).signature, [], "one title is not");
  }],
  ["a mixed list is split into the facets it actually has", () => {
    // Roughly the shape of a "watch everything" list: cute comedy, horror, sports, thriller.
    const clusters = [
      [["Cute Girls Doing Cute Things", "School", "Comedy"], ["Comedy", "Slice of Life"], 4],
      [["Horror", "Gore", "Supernatural"], ["Horror", "Mystery"], 3],
      [["Sports", "Baseball", "Male Protagonist"], ["Sports", "Drama"], 3],
      [["Psychological", "Thriller", "Crime"], ["Thriller", "Mystery"], 3],
    ];
    const info = new Map();
    let id = 1;
    for (const [tags, genres, n] of clusters) {
      for (let i = 0; i < n; i += 1) {
        info.set(id, { id, genres, tags: tags.map((name) => ({ name, rank: 80 })), format: "TV", episodes: 13, seasonYear: 2010, popularity: 30000 });
        id += 1;
      }
    }
    const profile = makeProfile(info);
    const segments = buildSegments(profile);
    assert.ok(segments.length >= 3, `expected several facets, got ${segments.length}`);
    assert.ok(segments.length <= 5);
    const labels = segments.map((segment) => segment.label);
    assert.ok(labels.includes("Horror") || labels.includes("Gore") || labels.includes("Supernatural"), `horror facet missing: ${labels}`);
    assert.ok(labels.some((label) => ["Sports", "Baseball"].includes(label)), `sports facet missing: ${labels}`);
    const total = segments.reduce((sum, segment) => sum + segment.size, 0);
    assert.equal(total, info.size, "every title lands in a facet");
  }],
  ["a facet is labelled by its most distinctive tag, not a generic one", () => {
    const info = new Map();
    let id = 1;
    // "School" is on almost everything; "Baseball" only on the sports titles.
    for (let i = 0; i < 4; i += 1) {
      info.set(id, { id, genres: ["Comedy"], tags: [{ name: "School", rank: 80 }, { name: "Cute Girls Doing Cute Things", rank: 85 }], format: "TV", episodes: 12, seasonYear: 2010 });
      id += 1;
    }
    for (let i = 0; i < 4; i += 1) {
      info.set(id, { id, genres: ["Sports"], tags: [{ name: "School", rank: 50 }, { name: "Baseball", rank: 90 }, { name: "Male Protagonist", rank: 80 }], format: "TV", episodes: 26, seasonYear: 2008 });
      id += 1;
    }
    const segments = buildSegments(makeProfile(info));
    const labels = segments.map((segment) => segment.label);
    assert.ok(labels.includes("Baseball"), `sports facet should be labelled Baseball: ${labels}`);
    assert.ok(labels.includes("Cute Girls Doing Cute Things"), `cute facet labelled: ${labels}`);
    assert.ok(!labels.includes("School"), "a tag on half the list labels nothing");
  }],
  ["the shelf is built from every facet, not the biggest one", () => {
    const info = new Map();
    let id = 1;
    const addCluster = (tags, genres, n) => {
      for (let i = 0; i < n; i += 1) {
        info.set(id, { id, genres, tags: tags.map((name) => ({ name, rank: 85 })), format: "TV", episodes: 12, seasonYear: 2012, popularity: 40000 });
        id += 1;
      }
    };
    addCluster(["Cute Girls Doing Cute Things", "School", "Comedy"], ["Comedy"], 8); // the big one
    addCluster(["Horror", "Gore", "Supernatural"], ["Horror"], 3);
    addCluster(["Sports", "Baseball", "Male Protagonist"], ["Sports"], 3);
    const profile = makeProfile(info);
    const segments = buildSegments(profile);
    assert.ok(segments.length >= 3);

    const mkDetails = (tagNames, popularity) => ({ tags: tagNames.map((name) => ({ name, rank: 85 })), popularity, averageScore: 80, format: "TV", episodes: 12, seasonYear: 2012, prequelIds: [] });
    const cards = anilistCards(payload(
      ...[...Array(6)].map((_, i) => rec(400 + i, { title: { english: `Cute ${i}` }, genres: ["Comedy"] })),
      rec(410, { title: { english: "Scary" }, genres: ["Horror"] }),
      rec(411, { title: { english: "Scarier" }, genres: ["Horror"] }),
      rec(412, { title: { english: "Baseball" }, genres: ["Sports"] }),
      rec(413, { title: { english: "Baseball 2" }, genres: ["Sports"] }),
    ));
    const details = new Map();
    for (let i = 0; i < 6; i += 1) details.set(400 + i, mkDetails(["Cute Girls Doing Cute Things", "School", "Comedy"], 40000));
    details.set(410, mkDetails(["Horror", "Gore", "Supernatural"], 30000));
    details.set(411, mkDetails(["Horror", "Gore", "Supernatural"], 25000));
    details.set(412, mkDetails(["Sports", "Baseball", "Male Protagonist"], 30000));
    details.set(413, mkDetails(["Sports", "Baseball", "Male Protagonist"], 25000));

    const out = rankCards([cards], new Set(), 9, { profile, segments, details });
    assert.equal(out.length, 9, "the row is full");
    const tagsOf = (card) => (details.get(Number(card.id))?.tags || []).map((tag) => tag.name);
    const horrors = out.filter((card) => tagsOf(card).includes("Horror")).length;
    const sports = out.filter((card) => tagsOf(card).includes("Sports")).length;
    const cute = out.filter((card) => tagsOf(card).includes("Cute Girls Doing Cute Things")).length;
    assert.ok(horrors >= 2, `horror got ${horrors} of 9`);
    assert.ok(sports >= 2, `sports got ${sports} of 9`);
    assert.ok(cute < 9, "the biggest facet did not take the whole row");
    assert.ok(out.length - cute >= 4, `only ${cute} of 9 are from the over-represented facet`);
    // Every facet is represented near the front, not just present at the bottom.
    const firstFacetHit = (name) => out.findIndex((card) => tagsOf(card).includes(name));
    assert.ok(firstFacetHit("Horror") < 4, "horror appears in the first four");
    assert.ok(firstFacetHit("Sports") < 4, "sports appears in the first four");
  }],
  ["a reason never invents a favourite that has nothing in common", () => {
    const info = new Map([
      [1, { id: 1, genres: ["Horror"], tags: [{ name: "Horror", rank: 90 }, { name: "Gore", rank: 80 }], format: "TV", episodes: 12, seasonYear: 2010 }],
      [2, { id: 2, genres: ["Horror"], tags: [{ name: "Horror", rank: 90 }, { name: "Gore", rank: 80 }], format: "TV", episodes: 12, seasonYear: 2010 }],
      [3, { id: 3, genres: ["Horror"], tags: [{ name: "Horror", rank: 90 }, { name: "Gore", rank: 80 }], format: "TV", episodes: 12, seasonYear: 2010 }],
    ]);
    const profile = makeProfile(info);
    const segments = buildSegments(profile);
    const cards = anilistCards(payload(rec(700, { genres: ["Comedy"], format: "TV" })));
    const seedGenres = new Map([[1, ["Horror"]], [2, ["Horror"]], [3, ["Horror"]]]);
    const out = rankCards([cards], new Set(), 3, {
      profile,
      segments,
      details: new Map([[700, { tags: [{ name: "Surreal", rank: 80 }], popularity: 30000, averageScore: 80, format: "TV", episodes: 12, seasonYear: 2016, prequelIds: [] }]]),
      seedIds: [1],
      seedTitles: new Map([[1, "Corpse Party"]]),
      seedGenres,
    });
    assert.equal(out[0].why, "More Comedy", "a comedy pick does not claim a horror ancestor");
  }],
  ["a one-note list is not chopped into fake facets", () => {
    const info = new Map(Array.from({ length: 8 }, (_, i) => [i + 1, {
      id: i + 1,
      genres: ["Action"],
      tags: [{ name: "Shounen", rank: 90 }, { name: "Battle Royale", rank: 80 }],
      format: "TV",
      episodes: 12,
      seasonYear: 2015,
      popularity: 80000,
    }]));
    const profile = makeProfile(info);
    const segments = buildSegments(profile);
    assert.equal(segments.length, 1, "one taste, one facet");
    const cards = anilistCards(payload(rec(500, { genres: ["Action"] }), rec(501, { genres: ["Action"] })));
    const out = rankCards([cards], new Set(), 5, { profile, segments });
    assert.equal(out.length, 2, "ranking still works with a single facet");
  }],
  ["a tiny list has no facets but still gets a shelf", () => {
    const info = new Map([
      [1, { id: 1, genres: ["Drama"], tags: [{ name: "Iyashikei", rank: 80 }] }],
      [2, { id: 2, genres: ["Drama"], tags: [{ name: "Iyashikei", rank: 80 }] }],
    ]);
    const profile = makeProfile(info);
    assert.deepEqual(buildSegments(profile), [], "two titles are not a cluster");
    const cards = anilistCards(payload(rec(600, { genres: ["Drama"] })));
    assert.equal(rankCards([cards], new Set(), 5, { profile, segments: [] }).length, 1);
  }],
  ["a female-protagonist list is not handed mainstream male-lead blockbusters", () => {
    const listInfo = new Map(Array.from({ length: 8 }, (_, i) => [i + 1, {
      id: i + 1,
      genres: ["Drama", "Slice of Life"],
      tags: [{ name: "Female Protagonist", rank: 90 }, { name: "Coming of Age", rank: 60 }],
      format: "TV",
      episodes: 12,
      seasonYear: 2016,
    }]));
    const profile = makeProfile(listInfo);
    const segments = buildSegments(profile);

    const mainstream = Array.from({ length: 6 }, (_, i) => rec(900 + i, {
      title: { english: `Blockbuster ${i}` },
      genres: ["Action", "Fantasy"],
      averageScore: 88,
      popularity: 800000,
    }));
    const niche = Array.from({ length: 3 }, (_, i) => rec(950 + i, {
      title: { english: `Quiet Drama ${i}` },
      genres: ["Drama"],
      averageScore: 80,
      popularity: 6000,
    }));

    // Both groups carry their tags only after the details pass, as in the real pipeline.
    const details = new Map();
    mainstream.forEach((r, i) => details.set(900 + i, { tags: [{ name: "Male Protagonist", rank: 90 }, { name: "Shounen", rank: 80 }], popularity: 800000, averageScore: 88, format: "TV", episodes: 24, seasonYear: 2018, prequelIds: [] }));
    niche.forEach((r, i) => details.set(950 + i, { tags: [{ name: "Female Protagonist", rank: 85 }], popularity: 6000, averageScore: 80, format: "TV", episodes: 12, seasonYear: 2016, prequelIds: [] }));

    const nodes = [...mainstream, ...niche].map((item) => ({ mediaRecommendation: item.mediaRecommendation }));
    const cards = anilistCards({ data: { Media: { recommendations: { nodes } } } });
    const out = rankCards([cards], new Set(), 6, { profile, segments, details });
    // The blockbusters are removed outright, not merely ranked lower.
    assert.deepEqual(out.map((c) => c.id).sort(), [950, 951, 952]);
    assert.equal(out[0].why, "Because you love Female Protagonist");
  }],
  ["how big a show is no longer a score of its own past the point of being known", () => {
    const profile = steeredProfile(buildTasteProfile([1, 2, 3], null, new Map(Array.from({ length: 3 }, (_, i) => [i + 1, {
      id: i + 1, genres: ["Drama"], tags: [{ name: "Female Protagonist", rank: 90 }], format: "TV", episodes: 12, seasonYear: 2016,
    }]))));
    const details = new Map([
      [700, { tags: [{ name: "Female Protagonist", rank: 90 }], popularity: 25000, averageScore: 82, format: "TV", episodes: 12, seasonYear: 2016, prequelIds: [] }],
      [701, { tags: [{ name: "Female Protagonist", rank: 90 }], popularity: 1500000, averageScore: 82, format: "TV", episodes: 12, seasonYear: 2016, prequelIds: [] }],
    ]);
    const cards = anilistCards(payload(rec(700, { genres: ["Drama"] }), rec(701, { genres: ["Drama"] })));
    const out = rankCards([cards], new Set(), 2, { profile, details });
    assert.equal(out.length, 2);
    // Past "people have heard of it", size buys nothing: 25k and 1.5M score the same.
    assert.equal(popularityOf(25000), popularityOf(1500000));
    assert.equal(popularityOf(25000), 1);
    assert.ok(popularityOf(600) < popularityOf(6000), "but a genuinely unknown title is still behind");
  }],
  ["mainstream is judged against the list, not in the abstract", () => {
    const niche = { medianPopularity: 40000 };
    const big = { medianPopularity: 700000 };
    assert.equal(mainstreamness({ popularity: 90000 }, null, niche), 0, "twice the median is normal");
    assert.ok(mainstreamness({ popularity: 1500000 }, null, niche) >= 0.9, "a shounen giant is mainstream here");
    assert.equal(mainstreamness({ popularity: 1500000 }, null, big), 0, "on a blockbuster list it is just a title");
    assert.equal(mainstreamness({ popularity: 0 }, null, niche), 0, "unknown popularity is not judged");
  }],
  ["a blockbuster that does carry the defining tag is still allowed", () => {
    const info = new Map(Array.from({ length: 6 }, (_, i) => [i + 1, {
      id: i + 1,
      genres: ["Drama"],
      tags: [{ name: "Female Protagonist", rank: 90 }],
      format: "TV",
      episodes: 12,
      seasonYear: 2016,
      popularity: 40000,
    }]));
    const profile = makeProfile(info);
    const segments = buildSegments(profile);
    const details = new Map([[700, { tags: [{ name: "Female Protagonist", rank: 90 }], popularity: 1200000, averageScore: 86, format: "TV", episodes: 24, seasonYear: 2015, prequelIds: [] }]]);
    const cards = anilistCards(payload(rec(700, { genres: ["Drama"] })));
    const out = rankCards([cards], new Set(), 3, { profile, segments, details });
    assert.deepEqual(out.map((c) => c.id), [700], "a famous title that matches the list is kept");
  }],
  ["the shelf is topped up rather than left short, but only at the end", async () => {
    // Every candidate is a blockbuster the list does not resemble: the mainstream rule removes
    // them, yet the row must still be filled, from the weakest end.
    const taste = (ids) => ok({ data: Object.fromEntries(ids.map((id, i) => [`s${i}`, {
      idMal: id, genres: ["Slice of Life"], tags: [{ name: "Iyashikei", rank: 90 }], format: "TV", episodes: 12, seasonYear: 2016, popularity: 40000,
    }])) });
    const cards = Array.from({ length: 4 }, (_, i) => rec(1200 + i, {
      genres: ["Action"], averageScore: 88, popularity: 1500000,
    }));
    const res = await loadForYou([1, 2, 3], new Set(), {
      anilistBatch: (ids) => ok(batchOf(ids, [media(...cards), media(...cards), media(...cards)])),
      taste,
      tenrai: () => ok({ data: [] }),
    }, 4);
    assert.equal(res.cards.length, 4, "a full row, not an empty one");
  }],
  ["discovery asks for each defining tag by favourites, not by score", () => {
    const q = tagDiscoveryQuery("Female Protagonist");
    assert.ok(q.includes('tag_in: ["Female Protagonist"]'));
    assert.ok(q.includes("minimumTagRank: 75"), "the tag has to be central");
    assert.ok(q.includes("sort: FAVOURITES_DESC"), "what people keep beats what critics score");
    assert.ok(q.includes("isAdult: false"));
    assert.equal(tagDiscoveryQuery(""), "");
  }],
  ["loadForYou makes one discovery request per defining tag", async () => {
    const asked = [];
    const taste = (ids) => ok({ data: Object.fromEntries(ids.map((id, i) => [`s${i}`, {
      idMal: id,
      genres: ["Drama"],
      tags: [{ name: "Female Protagonist", rank: 90 }, { name: "Coming of Age", rank: 80 }],
      format: "TV",
      episodes: 12,
      seasonYear: 2016,
    }])) });
    const res = await loadForYou([1, 2, 3], new Set(), {
      anilistBatch: (ids) => ok(batchOf(ids, [media(rec(11)), media(rec(12)), media(rec(13))])),
      taste,
      discovery: (query) => { asked.push(query); return ok({ data: { Page: { media: [] } } }); },
      tenrai: () => ok({ data: [] }),
    }, 10);
    assert.deepEqual(res.analysis.signature, ["Female Protagonist", "Coming of Age"].slice(0, res.analysis.signature.length));
    assert.ok(res.analysis.signature.includes("Female Protagonist"), "the heading can name the defining tag");
    assert.ok(asked.length >= 2, "more than one angle");
    assert.ok(asked.some((q) => q.includes('tag_in: ["Female Protagonist"')), "the defining tag gets its own request");
    assert.ok(res.cards.length > 0, "the shelf still fills from the recommendation graph");
  }],
  ["a TV-shaped profile is not offered stray OVAs and specials", () => {
    const info = new Map([
      [1, { id: 1, genres: ["Drama"], tags: [], format: "TV", episodes: 12, seasonYear: 2015 }],
      [2, { id: 2, genres: ["Drama"], tags: [], format: "TV", episodes: 24, seasonYear: 2016 }],
      [3, { id: 3, genres: ["Drama"], tags: [], format: "TV", episodes: 13, seasonYear: 2017 }],
    ]);
    const profile = buildTasteProfile([1, 2, 3], null, info);
    assert.equal(prefersTv(profile), true);
    const cards = anilistCards(payload(
      rec(600, { genres: ["Drama"], format: "OVA", popularity: 900, averageScore: 78 }),
      rec(601, { genres: ["Drama"], format: "SPECIAL", popularity: 40000, averageScore: 78 }),
      rec(602, { genres: ["Drama"], format: "TV", popularity: 40000, averageScore: 78 }),
    ));
    const out = rankCards([cards], new Set(), 10, { profile });
    assert.deepEqual(out.map((c) => c.id).sort(), [601, 602], "the unknown OVA is dropped, the famous special stays");
  }],
  ["an OVA-only profile still gets its OVAs", () => {
    const info = new Map([[1, { id: 1, genres: ["Comedy"], tags: [], format: "OVA" }], [2, { id: 2, genres: ["Comedy"], tags: [], format: "OVA" }]]);
    const profile = buildTasteProfile([1, 2], null, info);
    assert.equal(prefersTv(profile), false);
    const cards = anilistCards(payload(rec(610, { genres: ["Comedy"], format: "OVA", popularity: 900, averageScore: 78 })));
    assert.deepEqual(rankCards([cards], new Set(), 5, { profile }).map((c) => c.id), [610]);
  }],
  ["a show with two prequels is allowed when one of them is on the list", () => {
    const card = anilistCards(payload(rec(44, { averageScore: 85, popularity: 60000 })))[0];
    assert.equal(blockBySequel(card, { prequelIds: [10, 43] }, new Set(["1"])), true, "neither prequel seen");
    assert.equal(blockBySequel(card, { prequelIds: [10, 43] }, new Set(["10"])), false, "the first season is on the list");
  }],
  ["the shelf itself is verified, not just the shortlist", async () => {
    const detailsCalls = [];
    // Four candidates; one is "Season 2" of a show nobody has seen, one is a normal title.
    const cards = [
      rec(500, { title: { english: "Some Show Season 2", romaji: "Some Show 2" }, averageScore: 88, popularity: 70000 }),
      rec(501, { title: { english: "Fresh Title", romaji: "Fresh Title" }, averageScore: 87, popularity: 70000 }),
    ];
    const res = await loadForYou([1, 2], new Set(), {
      anilistBatch: (ids) => ok(batchOf(ids, [media(...cards), media(...cards)])),
      details: (ids) => {
        detailsCalls.push(ids.slice());
        // Relations are unknown for the sequel: no data comes back for it at all.
        return ok({ data: Object.fromEntries(ids.filter((id) => id === 501).map((id) => [`c${ids.indexOf(id)}`, { idMal: id, popularity: 70000, averageScore: 87, format: "TV", episodes: 12, seasonYear: 2019, tags: [], relations: { edges: [] } }])) });
      },
      tenrai: () => ok({ data: [] }),
    }, 6);
    assert.ok(detailsCalls.length >= 1);
    assert.deepEqual(res.cards.map((c) => c.id), [501], "the unverifiable sequel is not shown");
    assert.equal(res.analysis.titles, 2);
  }],
  ["one franchise cannot fill the shelf", () => {
    const cards = [
      rec(70, { title: { english: "Kaguya-sama: Love is War", romaji: "Kaguya-sama", native: null }, averageScore: 85, popularity: 90000 }),
      rec(71, { title: { english: "Kaguya-sama: Love is War Season 2", romaji: "Kaguya-sama 2", native: null }, averageScore: 86, popularity: 80000 }),
      rec(72, { title: { english: "Kaguya-sama: Love is War Ultra Romantic", romaji: "Kaguya-sama 3", native: null }, averageScore: 88, popularity: 70000 }),
      rec(73, { title: { english: "Kaguya-sama Movie", romaji: "Kaguya-sama movie", native: null }, averageScore: 84, popularity: 60000 }),
    ].map((r) => r.mediaRecommendation);
    // Enough unrelated titles that the shelf can be filled without loosening the cap.
    const others = Array.from({ length: 10 }, (_, i) => rec(90 + i, { title: { english: `Other Show ${i}` }, averageScore: 70, popularity: 20000 }).mediaRecommendation);
    const nodes = [...cards, ...others];
    const out = rankCards([anilistCards({ data: { Media: { recommendations: { nodes: nodes.map((mediaRecommendation) => ({ mediaRecommendation })) } } } })], new Set(), 10);
    const kaguya = out.filter((c) => /kaguya/i.test(c.title.english || ""));
    assert.equal(kaguya.length, 2, "at most two entries from one franchise");
    assert.equal(out.length, 10);
  }],
  ["the shelf is filled rather than left half-empty when the caps would bite", () => {
    const cards = Array.from({ length: 6 }, (_, i) => rec(200 + i, { genres: ["Action"], averageScore: 90 - i, popularity: 50000 }).mediaRecommendation);
    const out = rankCards([anilistCards({ data: { Media: { recommendations: { nodes: cards.map((mediaRecommendation) => ({ mediaRecommendation })) } } } })], new Set(), 6);
    assert.equal(out.length, 6, "the row is not left short");
  }],
  ["no single genre owns the shelf", () => {
    // Action is ranked highest throughout, but four genres can share a 12-card row.
    const nodes = ["Action", "Drama", "Comedy", "Mystery"].flatMap((genre, g) => (
      Array.from({ length: 6 }, (_, i) => ({
        mediaRecommendation: rec(g * 100 + i, {
          genres: [genre],
          title: { english: `${genre} ${i}` },
          averageScore: 92 - g * 5 - i,
          popularity: 50000,
        }).mediaRecommendation,
      }))
    ));
    const out = rankCards([anilistCards({ data: { Media: { recommendations: { nodes } } } })], new Set(), 12);
    assert.equal(out.length, 12, "the row is full");
    const counts = {};
    for (const card of out) counts[card.genres[0]] = (counts[card.genres[0]] || 0) + 1;
    const cap = Math.max(3, Math.ceil(12 / 4));
    for (const [genre, n] of Object.entries(counts)) assert.ok(n <= cap, `${genre} capped (${n})`);
    assert.deepEqual(Object.keys(counts).sort(), ["Action", "Comedy", "Drama", "Mystery"], "every genre still appears");
  }],
  ["the daily shuffle only reorders inside quality bands", () => {
    const items = Array.from({ length: 12 }, (_, i) => i);
    const out = bandShuffle(items, dailyRandom(7), 4);
    assert.equal(out.length, 12);
    assert.deepEqual([...out].sort((a, b) => a - b), items);
    assert.ok(out.indexOf(0) < 4, "the best title never falls below the top band");
    assert.ok(out.indexOf(5) >= 4 && out.indexOf(5) < 8, "the second band stays the second band");
    assert.deepEqual(bandShuffle(items, dailyRandom(7), 4), out, "stable for the same seed");
    assert.notDeepEqual(bandShuffle(items, dailyRandom(8), 4), out, "a new day brings a new order");
        assert.deepEqual(bandShuffle([1], dailyRandom(1)), [1]);
  }],
  ["discovery asks for tags before genres, and never without a profile", () => {
    const profile = buildTasteProfile([1, 2, 3], null, new Map([
      [1, { id: 1, genres: ["Drama"], tags: [{ name: "Iyashikei", rank: 90 }] }],
      [2, { id: 2, genres: ["Drama"], tags: [{ name: "Iyashikei", rank: 80 }] }],
      [3, { id: 3, genres: ["Drama"], tags: [{ name: "Iyashikei", rank: 70 }] }],
    ]));
    const q = discoveryQuery(profile);
    assert.ok(q.includes("tag_in:"), "tags lead the discovery request");
    assert.ok(q.includes("Iyashikei"));
    assert.ok(q.includes("isAdult: false") && q.includes("sort: SCORE_DESC"));
    const genreOnly = discoveryQuery(buildTasteProfile([1], null, new Map([[1, ["Action"]]])));
    assert.ok(genreOnly.includes("genre_in:"), "genres are the fallback for small lists");
    assert.equal(discoveryQuery(null), genreDiscoveryQuery([]));
  }],
  ["the taste model reads the whole profile, not just what was imported", async () => {
    const asked = [];
    const res = await loadForYou([1], new Set(), {
      anilistBatch: () => ok(batchOf([1], [media(rec(11))])),
      taste: (ids) => {
        asked.push(...ids);
        return ok({ data: Object.fromEntries(ids.map((id, i) => [`s${i}`, { idMal: id, genres: ["Drama"], tags: [{ name: "Iyashikei", rank: 80 }] }])) });
      },
      tenrai: () => ok({ data: [] }),
    }, 10, null, { tasteSeeds: [1, 2, 3, 4, 5] });
    assert.deepEqual(asked.sort((a, b) => a - b), [1, 2, 3, 4, 5], "every profile id is read");
    assert.equal(res.analysis.titles, 5, "analysis reports the profile it actually read");
    assert.equal(res.analysis.watchlist, 1, "edges still come from the watchlist");
  }],
  ["a huge profile is read up to the cap, strongest picks first, three at a time", async () => {
    const ids = Array.from({ length: 960 }, (_, i) => i + 1);
    const weights = new Map(ids.map((id) => [id, id <= 10 ? 1 : 0.4]));
    let inFlight = 0;
    let peak = 0;
    const seen = [];
    const res = await loadForYou([1], new Set(), {
      anilistBatch: () => ok(batchOf([1], [media(rec(11))])),
      taste: async (batch) => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        seen.push(batch.length);
        await new Promise((resolve) => setTimeout(resolve, 1));
        inFlight -= 1;
        return ok({ data: Object.fromEntries(batch.map((id, i) => [`s${i}`, { idMal: id, genres: ["Drama"], tags: [] }])) });
      },
      tenrai: () => ok({ data: [] }),
    }, 10, null, { weights, tasteSeeds: ids });
    assert.equal(res.analysis.titles, TASTE_MAX, "the cap bounds the request count");
    assert.ok(peak <= TASTE_CONCURRENCY, `at most ${TASTE_CONCURRENCY} requests in flight (saw ${peak})`);
    assert.equal(seen.reduce((a, b) => a + b, 0), TASTE_MAX);
  }],
  ["the analysis counts come back with the shelf", async () => {
    const res = await loadForYou([1, 2], new Set(), {
      anilistBatch: (ids) => ok(batchOf(ids, [media(rec(11)), media(rec(12))])),
      taste: (ids) => ok({ data: Object.fromEntries(ids.map((id, i) => [`s${i}`, { idMal: id, genres: ["Drama"], tags: [{ name: "Iyashikei", rank: 90 }] }])) }),
      tenrai: () => ok({ data: [] }),
    }, 10, null, { negative: { genres: new Map(), titles: ["Some dropped show"] } });
    assert.equal(res.analysis.titles, 2);
    assert.equal(res.analysis.analysed, 2);
    assert.equal(res.analysis.tags, 1);
    assert.equal(res.analysis.dropped, 1);
    // Two titles is not enough evidence for a defining tag; the heading stays quiet.
    assert.deepEqual(res.analysis.signature, []);
    assert.ok(res.cards.every((c) => typeof c.why === "string" && c.why.length));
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
