// Offline checks for the optional TokyoInsider title-page link. No live requests.
import assert from "node:assert/strict";
import {
  parseTokyoInsiderIndex, matchTokyoInsider, animeTitleCandidates,
  createTokyoInsiderResolver, TOKYOINSIDER_INDEX_URL,
} from "../server/tokyoinsider.mjs";
import { createTokyoInsiderLoader, validTokyoInsiderUrl } from "../src/tokyoinsider.js";
import { getMalId, getAniListId } from "../src/id-mapper.js";

const page = (rows) => `<html><body>${rows.map(([title, path], i) =>
  `<div class="${i % 2 ? "c_h2b" : "c_h2"}"><a href="${path}">${title}</a></div>`).join("")}
  <div class="c_h2"><a href="/anime/B/Bleach_(TV)/episode/1">Bleach episode 1</a></div>
  <div class="sidebar"><a href="/anime/N/Not_In_The_Index_(TV)">Sidebar only</a></div></body></html>`;

const index = parseTokyoInsiderIndex(page([
  ["Yuusei Shounen Papii (TV)", "/anime/Y/Yuusei_Shounen_Papii_(TV)"],
  ["Air (TV)", "/anime/A/Air_(TV)"],
  ["Air (Movie)", "/anime/A/Air_(Movie)"],
  ["Kanon (2006) (TV)", "/anime/K/kanon(2006)_(TV)"],
  ["Clannad After Story (TV)", "/anime/C/Clannad_After_Story_(TV)"],
  ["Angel Beats! (TV)", "/anime/A/Angel_Beats!_(TV)"],
  ["Little Busters! (TV)", "/anime/L/Little_Busters!_(TV)"],
  ["Attack on Titan (TV)", "/anime/A/Attack_on_Titan_(TV)"],
  ["Attack on titan 2nd Season (TV)", "/anime/A/Attack_on_titan_2nd_Season_(TV)"],
  ["Shingeki no Kyojin Season 2 (TV)", "/anime/S/Shingeki_no_Kyojin_Season_2_(TV)"],
  ["Kimi no Na Wa (Movie)", "/anime/K/Kimi_no_Na_Wa_(Movie)"],
  ["Fruits Basket (TV)", "/anime/F/Fruits_Basket_(TV)"],
  ["Fruits Basket (2019) (TV)", "/anime/F/Fruits_Basket_(2019)_(TV)"],
  ["Duplicate (TV)", "/anime/D/Duplicate_(TV)"],
  ["Duplicate (TV)", "/anime/D/Duplicate_(TV)"],
  ["Ambiguous (TV)", "/anime/A/Ambiguous_(TV)"],
  ["Ambiguous (TV)", "/anime/A/Ambiguous_(TV)_alternate"],
]));
const match = (anime) => matchTokyoInsider(anime, index);
const tv = (title, extra = {}) => ({ title, type: "TV", ...extra });
const url = (slug, letter = slug[0]) => `https://www.tokyoinsider.com/anime/${letter}/${slug}`;

const response = (body, status = 200) => ({
  status,
  headers: { get: () => null },
  arrayBuffer: async () => new TextEncoder().encode(typeof body === "string" ? body : JSON.stringify(body)).buffer,
});

const cases = [
  ["parses the full-index rows and preserves the supplied example URL", () => {
    assert.equal(match(tv("Yuusei Shounen Papii")).url, url("Yuusei_Shounen_Papii_(TV)", "Y"));
    assert.ok(index.some((e) => e.title === "Little Busters! (TV)"));
    assert.ok(!index.some((e) => e.url.includes("/episode/")));
    assert.ok(!index.some((e) => e.title === "Sidebar only"));
    assert.equal(index.filter((e) => e.title === "Duplicate (TV)").length, 1);
  }],
  ["matches the spotlight titles without confusing TV and movie versions", () => {
    assert.equal(match(tv("Air")).url, url("Air_(TV)", "A"));
    assert.equal(match({ title: "Air", type: "Movie" }).url, url("Air_(Movie)", "A"));
    assert.equal(match(tv("Kanon (2006)", { year: 2006 })).url, url("kanon(2006)_(TV)", "K"));
    assert.equal(match(tv("Clannad: After Story")).url, url("Clannad_After_Story_(TV)", "C"));
    assert.equal(match(tv("Angel Beats!")).url, url("Angel_Beats!_(TV)", "A"));
    assert.equal(match(tv("Little Busters!")).url, url("Little_Busters!_(TV)", "L"));
  }],
  ["uses English, romaji and synonyms, including accent/case differences", () => {
    assert.equal(match(tv("Shingeki no Kyojin", { title_english: "Attack on Titan" })).url, url("Attack_on_Titan_(TV)", "A"));
    assert.equal(match(tv("Unknown English name", { title_synonyms: ["Yuusei Shounen Papii"] })).url, url("Yuusei_Shounen_Papii_(TV)", "Y"));
    assert.equal(match(tv("Yūsei Shounen Papii")).url, url("Yuusei_Shounen_Papii_(TV)", "Y"));
    assert.ok(animeTitleCandidates({ title: "Same", title_english: "Same", title_synonyms: ["Other"] }).length === 2);
  }],
  ["keeps sequels separate and accepts equivalent season notation", () => {
    assert.equal(match(tv("Attack on Titan Season 2")).url, url("Attack_on_titan_2nd_Season_(TV)", "A"));
    assert.equal(match(tv("Shingeki no Kyojin 2nd Season")).url, url("Shingeki_no_Kyojin_Season_2_(TV)", "S"));
    assert.equal(match(tv("Attack on Titan")).url, url("Attack_on_Titan_(TV)", "A"));
    assert.equal(match(tv("Attack on Titan Season 3")), null);
    assert.equal(match(tv("Yuusei Shounen")), null, "no substring match");
  }],
  ["uses explicit years to distinguish remakes", () => {
    assert.equal(match(tv("Fruits Basket", { year: 2001 })).url, url("Fruits_Basket_(TV)", "F"));
    assert.equal(match(tv("Fruits Basket (2019)", { year: 2019 })).url, url("Fruits_Basket_(2019)_(TV)", "F"));
    assert.equal(match(tv("Fruits Basket", { year: 2025 })), null);
  }],
  ["hides absent, ambiguous and adult titles", () => {
    assert.equal(match(tv("Completely Missing")), null);
    assert.equal(match(tv("Ambiguous")), null);
    assert.equal(match(tv("Yuusei Shounen Papii", { rating: "Rx" })), null);
    assert.equal(match(tv("Yuusei Shounen Papii", { genres: [{ name: "Hentai" }] })), null);
    assert.equal(match(null), null);
    assert.equal(matchTokyoInsider(tv("Air"), []), null);
  }],
  ["rejects unsafe or non-series hrefs", () => {
    assert.equal(validTokyoInsiderUrl(url("Yuusei_Shounen_Papii_(TV)", "Y")), true);
    for (const bad of [
      "http://www.tokyoinsider.com/anime/A/Air_(TV)",
      "https://evil.example/anime/A/Air_(TV)",
      "https://www.tokyoinsider.com.evil.example/anime/A/Air_(TV)",
      "https://user@www.tokyoinsider.com/anime/A/Air_(TV)",
      "https://www.tokyoinsider.com/anime/A/Air_(TV)/episode/1",
      "https://www.tokyoinsider.com/anime/A/../Air_(TV)",
      "https://www.tokyoinsider.com/anime/A/Air_(TV)?x=1",
      "https://www.tokyoinsider.com/anime/A/Air_(TV)#x",
      "javascript:alert(1)",
    ]) assert.equal(validTokyoInsiderUrl(bad), false, bad);
    const unsafe = parseTokyoInsiderIndex(page([["Bad", "https://evil.example/anime/B/Bad_(TV)"]]));
    assert.equal(unsafe.length, 0);
  }],
  ["resolver shares the index fetch and returns null for a missing title", async () => {
    const calls = [];
    const resolver = createTokyoInsiderResolver({
      indexUrl: TOKYOINSIDER_INDEX_URL,
      cache: (await import("../server/upstream-cache.mjs")).createUpstreamCache({
        fetchImpl: async (u) => {
          calls.push(u);
          return u === TOKYOINSIDER_INDEX_URL ? response(page([["Yuusei Shounen Papii (TV)", "/anime/Y/Yuusei_Shounen_Papii_(TV)"]]))
            : response({ data: { mal_id: 6448, title: "Yuusei Shounen Papii", type: "TV" } });
        },
      }),
    });
    const [a, b] = await Promise.all([resolver(6448), resolver(6448)]);
    assert.deepEqual(a, b);
    assert.equal(a.url, url("Yuusei_Shounen_Papii_(TV)", "Y"));
    assert.equal(calls.filter((u) => u === TOKYOINSIDER_INDEX_URL).length, 1);
    assert.equal(await resolver(999999), null);
    assert.equal(await resolver(-1), null);
  }],
  ["resolver fails closed on an outage or challenge page", async () => {
    for (const body of ["<html>Just a moment...</html>", ""]) {
      const resolver = createTokyoInsiderResolver({
        cache: (await import("../server/upstream-cache.mjs")).createUpstreamCache({
          fetchImpl: async (u) => u === TOKYOINSIDER_INDEX_URL ? response(body) : response({ data: tv("Air") }),
        }),
      });
      await assert.rejects(resolver(101), (e) => e.status === 503);
    }
  }],
  ["browser loader caches matches/misses, deduplicates requests and retries failures", async () => {
    let calls = 0;
    let fail = true;
    let clock = 0;
    const load = createTokyoInsiderLoader({
      now: () => clock,
      request: async (u) => {
        calls++;
        assert.equal(u, "/api/downloads/tokyoinsider/6448");
        if (fail) throw Error("offline");
        return { download: { title: "Yuusei Shounen Papii (TV)", url: url("Yuusei_Shounen_Papii_(TV)", "Y") } };
      },
    });
    assert.equal(await load(6448), null);
    fail = false;
    const [a, b] = await Promise.all([load(6448), load(6448)]);
    assert.equal(calls, 2);
    assert.deepEqual(a, b);
    await load(6448);
    assert.equal(calls, 2);
    clock += 3600001;
    await load(6448);
    assert.equal(calls, 3);
    assert.equal(await load(0), null);
  }],
  ["AniList-only imports can resolve their MAL id for the download lookup", () => {
    const mal = getMalId(16498); // Attack on Titan (AniList id)
    assert.equal(typeof mal, "number");
    assert.equal(getAniListId(mal), 16498);
    assert.equal(getMalId(0), null);
  }],
  ["browser loader rejects a malformed backend destination", async () => {
    const load = createTokyoInsiderLoader({ request: async () => ({ download: { title: "Bad", url: "https://evil.example" } }) });
    assert.equal(await load(1), null);
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try { await fn(); console.log("ok   -", name); }
  catch (e) { failed++; console.error("FAIL -", name, "\n     ", e.stack); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
