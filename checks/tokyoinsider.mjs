// Offline checks for the optional TokyoInsider title-page link. No live requests.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {
  parseTokyoInsiderIndex, parseTokyoInsiderAutocomplete, matchTokyoInsider, animeTitleCandidates,
  createTokyoInsiderResolver, TOKYOINSIDER_INDEX_URL, TOKYOINSIDER_AUTOCOMPLETE_URL, BUNDLED_TOKYOINSIDER_ENTRIES, BUNDLED_TOKYOINSIDER_COMPLETE,
} from "../server/tokyoinsider.mjs";
import { createTokyoInsiderLoader, validTokyoInsiderUrl } from "../src/tokyoinsider.js";
import { getMalId, getAniListId } from "../src/id-mapper.js";
import { createUpstreamCache } from "../server/upstream-cache.mjs";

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
const noCatalog = { bundledEntries: [], bundledComplete: false };

const cases = [
  ["all 723 individually reviewed mappings resolve by identity without a live TokyoInsider request", async () => {
    const audit = JSON.parse(readFileSync(new URL('../data/tokyoinsider-verified-audit.json', import.meta.url),'utf8'));
    assert.equal(audit.entries.length,723);
    assert.equal(BUNDLED_TOKYOINSIDER_COMPLETE,false,'A reviewed batch is not the full catalogue');
    assert.equal(new Set(audit.entries.map(e=>e.malId)).size,723,'One explicit destination per reviewed MAL identity');
    const resolver = createTokyoInsiderResolver({cache:{get:async ({url}) => {
      assert.ok(url.startsWith('https://api.tenrai.org/'),'Reviewed titles must not require TokyoInsider to be reachable');
      throw Error('Metadata offline: use title-page hints');
    }}});
    for (const entry of audit.entries) {
      assert.ok(validTokyoInsiderUrl(entry.url),entry.title);
      assert.equal(BUNDLED_TOKYOINSIDER_ENTRIES.find(e=>e.malId===entry.malId)?.url,entry.url);
      assert.deepEqual(await resolver(entry.malId,{title:entry.malTitle,format:entry.malFormat,year:entry.year}),
        {title:entry.title,url:entry.url},`${entry.malId}: ${entry.malTitle} must use the reviewed page`);
    }
    const id = value=>BUNDLED_TOKYOINSIDER_ENTRIES.find(e=>e.malId===value)?.url;
    assert.notEqual(id(18689),id(30230),'Diamond no Ace seasons stay separate');
    for (const [a,b] of [[8676,11235],[9919,11737],[14813,23847],[23847,39547],[34798,38474],[38474,53410],[10495,12403],[12403,30279],[28677,24627],[1577,1372],[4044,4823],[5680,7791],[121,5114],[889,1519],[1735,2472],[3455,5667],[5060,8479],[4719,6633],[849,4382],[4181,2167],[3230,4726],[1579,5538]]) {
      assert.ok(id(a) && id(b),`Both identities ${a}/${b} must exist`);
      assert.notEqual(id(a),id(b),`Different adaptations/seasons ${a}/${b} need different pages`);
    }
    assert.equal(id(856),undefined,'Utawarerumono OVA is not the TV adaptation');
    assert.ok(id(3593)?.endsWith('Utawarerumono_(OVA)'));
    assert.equal(id(22777),undefined,'Dragon Ball Kai 2014 must not use the 2009 page');
    assert.equal(id(550),undefined,'Mixed original Yu-Gi-Oh page must remain deferred');
    assert.ok(id(481)?.includes('Duel_Monsters'),'Duel Monsters has its own destination');
    assert.equal(id(2839),undefined,'Mixed Ariel collection must remain deferred');
    const progress = JSON.parse(readFileSync(new URL('../data/tokyoinsider-alphabet-progress.json',import.meta.url),'utf8'));
    assert.equal(progress.complete,false);
    for (const [letter,state] of Object.entries(progress.letters)) {
      assert.equal(state.mapped,BUNDLED_TOKYOINSIDER_ENTRIES.filter(e=>e.url.includes(`/anime/${letter}/`)).length);
      assert.equal(state.status,'partial',`${letter} must have real assignments, not an unstarted placeholder`);
      assert.ok(state.mapped>0,`${letter} needs explicit destinations`);
    }

    assert.notEqual(id(53),id(394),'Ai Yori Aoshi / Enishi stay separate');
    assert.notEqual(id(50),id(880),'Ah My Goddess seasons stay separate');
    assert.equal(id(35113),undefined,'Do not send Africa no Salaryman 2017 ONA to the 2019 TV page');
    assert.equal(id(713),undefined,'The Air movie is not mapped to the TV page');
    assert.equal(id(27655),undefined,'Aldnoah Zero Part 2 is not mapped to Part 1');
  }],
  ["a valid but incomplete autocomplete falls through to the full list", async () => {
    const calls = [];
    const resolver = createTokyoInsiderResolver({...noCatalog,
      cache:createUpstreamCache({fetchImpl:async u => {
        calls.push(u);
        if (u.includes('tenrai.org')) return response({data:{mal_id:101,title:'Air',type:'TV'}});
        if (u === TOKYOINSIDER_AUTOCOMPLETE_URL) return response('var allseries = [["Bleach (TV)","/anime/B/Bleach_(TV)"]];');
        if (u === TOKYOINSIDER_INDEX_URL) return response(page([["Air (TV)","/anime/A/Air_(TV)"]]));
        throw Error(`Unexpected URL ${u}`);
      }}),
    });
    assert.equal((await resolver(101)).url,url('Air_(TV)','A'));
    assert.ok(calls.includes(TOKYOINSIDER_INDEX_URL),'Use full list even though autocomplete parsed successfully');
  }],
  ["catalogue mappers preserve synonyms for download matching", async () => {
    const {mapJikanAnime,mapAniListAnime} = await import('../src/catalogue.js');
    const mapped = mapJikanAnime({mal_id:1,title:'Primary',title_synonyms:['Alias'],titles:[{title:'Another name'}]});
    assert.ok(mapped.synonyms.includes('Alias'));
    assert.ok(mapped.synonyms.includes('Another name'));
    assert.deepEqual(mapAniListAnime({id:1,synonyms:['Alternate']}).synonyms,['Alternate']);
  }],
  ["sparse upstream metadata does not overwrite title-page aliases", async () => {
    const resolver = createTokyoInsiderResolver({
      bundledEntries:parseTokyoInsiderIndex(page([["Hakushaku to Yousei (TV)","/anime/H/Hakushaku_to_Yousei_(TV)"]])),bundledComplete:true,
      cache:createUpstreamCache({fetchImpl:async()=>response({data:{mal_id:4551,title:'Different title',title_synonyms:[],type:'TV'}})}),
    });
    assert.ok(await resolver(4551,{english:'Unknown',synonyms:['Hakushaku to Yousei'],format:'TV'}));
  }],
  ["matches bilingual catalogue labels and split romanisation without losing season identity", () => {
    const entries = parseTokyoInsiderIndex(page([
      ["Earl and Fairy (Hakushaku to Yousei) (TV)", "/anime/E/Earl_and_Fairy_(Hakushaku_to_Yousei)_(TV)"],
      ["Natsume Yuujin-chou (TV)", "/anime/N/Natsume_Yuujin-chou_(TV)"],
      ["Show (Part 2) (TV)", "/anime/S/Show_Part_2_(TV)"],
      ["Show (English Sub) (TV)", "/anime/S/Show_English_Sub_(TV)"],
    ]));
    assert.equal(matchTokyoInsider(tv("Hakushaku to Yousei"), entries)?.title, "Earl and Fairy (Hakushaku to Yousei) (TV)");
    assert.equal(matchTokyoInsider(tv("Earl and Fairy"), entries)?.title, "Earl and Fairy (Hakushaku to Yousei) (TV)");
    assert.equal(matchTokyoInsider(tv("Natsume Yuujinchou"), entries)?.title, "Natsume Yuujin-chou (TV)");
    assert.equal(matchTokyoInsider(tv("Natsume Yuujinchou Season 2"), entries), null);
    assert.equal(matchTokyoInsider(tv("Show"), entries), null, 'Do not strip editions/parts');
    assert.equal(matchTokyoInsider({title:"Earl and Fairy", type:"Movie"}, entries), null);
  }],
  ["recognises First Stage under the catalogue's bare Initial D label, never a later stage", () => {
    const entries = parseTokyoInsiderIndex(page([["Initial D (TV)", "/anime/I/Initial_D_(TV)"]]));
    assert.equal(matchTokyoInsider(tv("Initial D First Stage", {mal_id:185,year:1998}), entries)?.title, "Initial D (TV)");
    assert.equal(matchTokyoInsider(tv("Initial D Second Stage", {mal_id:186,year:1999}), entries), null);
    assert.equal(matchTokyoInsider(tv("Initial D Third Stage", {type:"Movie"}), entries), null);
  }],
  ["browser rechecks richer title metadata rather than caching the first miss forever", async () => {
    let calls = 0;
    const load = createTokyoInsiderLoader({request: async u => {
      calls++;
      const query = new URL(u, 'https://example.test').searchParams;
      const synonyms = JSON.parse(query.get('synonyms') || '[]');
      return {download:synonyms.includes('Hakushaku to Yousei') ? {title:'Earl and Fairy',url:url('Earl_and_Fairy_(Hakushaku_to_Yousei)_(TV)','E')} : null};
    }});
    assert.equal(await load(4551, {english:'Unknown'}), null);
    const hints = {english:'Unknown',synonyms:['Hakushaku to Yousei'],format:'TV'};
    assert.ok(await load(4551, hints));
    assert.ok(await load(4551, hints));
    assert.equal(calls, 2, 'Each distinct metadata set is cached and deduplicated');
  }],
  ["title-page synonyms survive a metadata outage through the resolver", async () => {
    const resolver = createTokyoInsiderResolver({
      bundledEntries: parseTokyoInsiderIndex(page([["Earl and Fairy (Hakushaku to Yousei) (TV)", "/anime/E/Earl_and_Fairy_(Hakushaku_to_Yousei)_(TV)"]])),
      bundledComplete: true,
      cache: createUpstreamCache({fetchImpl:async () => {throw Error('metadata unavailable');}}),
    });
    assert.ok(await resolver(4551,{english:'Unrecognised',synonyms:['Hakushaku to Yousei'],format:'TV'}));
    assert.equal(await resolver(4551,{english:'Unrecognised',synonyms:['Hakushaku to Yousei'],format:'MOVIE'}),null);
  }],
  ["parses the full-index rows and preserves the supplied example URL", () => {
    assert.equal(match(tv("Yuusei Shounen Papii")).url, url("Yuusei_Shounen_Papii_(TV)", "Y"));
    assert.ok(index.some((e) => e.title === "Little Busters! (TV)"));
    assert.ok(!index.some((e) => e.url.includes("/episode/")));
    assert.ok(!index.some((e) => e.title === "Sidebar only"));
    assert.equal(index.filter((e) => e.title === "Duplicate (TV)").length, 1);
    const nested = parseTokyoInsiderIndex('<div class="c_h2"><span><a href="/anime/A/Air_(TV)">Air <em>(TV)</em></a></span></div>');
    assert.equal(nested[0].url, url("Air_(TV)", "A"));
  }],
  ["parses the autocomplete catalogue without evaluating JavaScript", () => {
    const entries = parseTokyoInsiderAutocomplete(`var tags = [
      ["Air (TV)", "/anime/A/Air_(TV)"],
      ['Single (TV)', '/anime/S/Single_(TV)'],
      ["Bad", "https://evil.example/anime/B/Bad_(TV)"],
      ["Episode", "/anime/A/Air_(TV)/episode/1"]
    ];`);
    assert.equal(entries.length, 2);
    assert.equal(entries[0].url, url("Air_(TV)", "A"));
    assert.equal(entries[1].title, "Single (TV)");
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
  ["resolver uses autocomplete first and shares the fetch", async () => {
    const calls = [];
    const resolver = createTokyoInsiderResolver({
      ...noCatalog,
      cache: createUpstreamCache({
        fetchImpl: async (u) => {
          calls.push(u);
          if (u === TOKYOINSIDER_AUTOCOMPLETE_URL) return response('[["Yuusei Shounen Papii (TV)", "/anime/Y/Yuusei_Shounen_Papii_(TV)"]]');
          if (u === TOKYOINSIDER_INDEX_URL) throw Error("index should not be needed");
          return response({ data: { mal_id: 6448, title: "Yuusei Shounen Papii", type: "TV" } });
        },
      }),
    });
    const [a, b] = await Promise.all([resolver(6448), resolver(6448)]);
    assert.deepEqual(a, b);
    assert.equal(a.url, url("Yuusei_Shounen_Papii_(TV)", "Y"));
    assert.equal(calls.filter((u) => u === TOKYOINSIDER_AUTOCOMPLETE_URL).length, 1);
    assert.ok(!calls.includes(TOKYOINSIDER_INDEX_URL));
  }],
  ["resolver falls back to the full index when autocomplete is unusable", async () => {
    const resolver = createTokyoInsiderResolver({
      ...noCatalog,
      cache: createUpstreamCache({
        fetchImpl: async (u) => {
          if (u === TOKYOINSIDER_AUTOCOMPLETE_URL) return response("<html>challenge</html>");
          if (u === TOKYOINSIDER_INDEX_URL) return response(page([["Air (TV)", "/anime/A/Air_(TV)"]]));
          return response({ data: { mal_id: 101, title: "Air", type: "TV" } });
        },
      }),
    });
    assert.equal((await resolver(101)).url, url("Air_(TV)", "A"));
  }],
  ["title-page hints keep the lookup working during a metadata outage", async () => {
    const resolver = createTokyoInsiderResolver({
      ...noCatalog,
      cache: createUpstreamCache({
        fetchImpl: async (u) => {
          if (u === TOKYOINSIDER_AUTOCOMPLETE_URL) return response('[["Air (TV)", "/anime/A/Air_(TV)"]]');
          return response("offline", 500);
        },
      }),
    });
    const result = await resolver(101, { english: "Air", format: "TV", year: 2005 });
    assert.equal(result.url, url("Air_(TV)", "A"));
  }],
  ["a complete supplied catalogue needs no live requests", async () => {
    const resolver = createTokyoInsiderResolver({
      bundledEntries: parseTokyoInsiderIndex(page([["Air (TV)", "/anime/A/Air_(TV)"]])),
      bundledComplete: true,
      cache: createUpstreamCache({ fetchImpl: async () => { throw Error("no network expected"); } }),
    });
    assert.equal((await resolver(101, { english: "Air", format: "TV" })).url, url("Air_(TV)", "A"));
    assert.equal(await resolver(999, { english: "Missing", format: "TV" }), null);
  }],
  ["Initial D First Stage uses its verified bundled series page without scraping another stage", async () => {
    const resolver = createTokyoInsiderResolver({
      cache: createUpstreamCache({
        fetchImpl: async (u) => {
          assert.equal(u, "https://api.tenrai.org/v1/anime/185/full", "only metadata is fetched; the MAL id match needs no live catalogue");
          return response({ data: { mal_id: 185, title: "Initial D First Stage", title_english: "Initial D First Stage", type: "TV", year: 1998 } });
        },
      }),
    });
    assert.deepEqual(await resolver(185), {
      title: "Initial D (TV)",
      url: "https://www.tokyoinsider.com/anime/I/Initial_D_(TV)",
    });
  }],
  ["bundled id matches still respect the adult-content block", async () => {
    const resolver = createTokyoInsiderResolver({
      bundledEntries: [{ title: "Adult (TV)", url: url("Adult_(TV)", "A"), name: "Adult", format: "TV", year: null, malId: 1 }],
      bundledComplete: true,
      cache: createUpstreamCache({ fetchImpl: async () => { throw Error("no network expected"); } }),
    });
    assert.equal(await resolver(1, { english: "Adult", format: "TV", rating: "Rx" }), null);
  }],
  ["resolver fails closed on an outage or challenge page", async () => {
    for (const body of ["<html>Just a moment...</html>", ""]) {
      const resolver = createTokyoInsiderResolver({
        ...noCatalog,
        autocompleteUrl: null,
        cache: createUpstreamCache({
          fetchImpl: async (u) => u === TOKYOINSIDER_INDEX_URL ? response(body) : response({ data: tv("Air") }),
        }),
      });
      await assert.rejects(resolver(101), (e) => e.status === 503 || e.status === 502);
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
  ["browser loader sends title-page metadata as a fallback hint", async () => {
    const load = createTokyoInsiderLoader({
      request: async (u) => {
        assert.ok(u.startsWith("/api/downloads/tokyoinsider/101?"));
        assert.ok(u.includes("english=Air"));
        assert.ok(u.includes("format=TV"));
        return { download: null };
      },
    });
    assert.equal(await load(101, { english: "Air", format: "TV" }), null);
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
