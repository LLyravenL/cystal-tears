import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { pickTitleTmdbLogoMatch, pickTmdbLogoPath } from '../src/tmdb-match.js';

const tv = { id: 20, name: 'A Title', original_name: '原作', original_language: 'ja', first_air_date: '2005-01-01', genre_ids: [16], backdrop_path: null };
const ova = { id: 21, name: 'A Title', original_name: '原作', original_language: 'ja', first_air_date: '1993-01-01', genre_ids: [16] };
const film = { id: 22, title: 'A Title', original_language: 'ja', release_date: '2005-01-01', genre_ids: [16] };
const live = { id: 23, name: 'A Title', original_language: 'ja', first_air_date: '2005-01-01', genre_ids: [18] };
const other = { id: 24, name: 'An Unrelated Show', original_language: 'ja', genre_ids: [16] };
const found = { tv: [other, live, tv, ova, tv], movie: [film] };
assert.deepEqual(pickTitleTmdbLogoMatch(found, { names: ['A Title'], format: 'TV', year: 2005 }), { kind: 'tv', id: 20 });
assert.deepEqual(pickTitleTmdbLogoMatch(found, { names: ['原作'], format: 'OVA', year: 1993 }), { kind: 'tv', id: 21 });
assert.deepEqual(pickTitleTmdbLogoMatch(found, { names: ['A Title'], format: 'MOVIE', year: 2005 }), { kind: 'movie', id: 22 });
assert.equal(pickTitleTmdbLogoMatch(found, { names: ['A Title'], year: 2005 }), null, 'same-named film and series are ambiguous');
assert.equal(pickTitleTmdbLogoMatch(found, { names: ['A Title'], format: 'TV' }), null, 'same-named adaptations need a year');
assert.equal(pickTitleTmdbLogoMatch(found, { names: ['A Title'], format: 'TV', year: 2015 }), null, 'wrong year is not accepted');
assert.equal(pickTitleTmdbLogoMatch({ tv: [other], movie: [] }, { names: ['A Title'] }), null, 'unrelated results are rejected');
assert.equal(pickTitleTmdbLogoMatch({ tv: [live], movie: [] }, { names: ['A Title'] }), null, 'live action is rejected when genre is known');
assert.equal(pickTitleTmdbLogoMatch({ tv: [{ ...tv, id: 'oops' }], movie: [] }, { names: ['A Title'] }), null);
assert.equal(pickTmdbLogoPath([{ file_path: '/jp.png', iso_639_1: 'ja', vote_average: 10 }, { file_path: '/en.png', iso_639_1: 'en', vote_average: 1 }]), '/en.png');
assert.equal(pickTmdbLogoPath([{ file_path: 'https://evil.example/a.png' }, { file_path: '/../../escape.svg' }]), null);
assert.equal(pickTmdbLogoPath([]), null);

const source = readFileSync(new URL('../src/catalogue.js', import.meta.url), 'utf8')
  .replace(/^import .*;$/gm, '').replaceAll('import.meta.env.VITE_TMDB_API_KEY', '"test-key"').replace(/export /g, '');
const storage = new Map();
const localStorage = { getItem: k => storage.get(k) || null, setItem: (k,v) => storage.set(k,v) };
const calls = [];
const xhrJson = async url => {
  calls.push(url);
  if (url.includes('/search/tv?')) return { results: [tv] };
  if (url.includes('/search/movie?')) return { results: [] };
  if (url.includes('/tv/20/images?')) return { logos: [{ file_path: '/jp.png', iso_639_1: 'ja' }, { file_path: '/en.png', iso_639_1: 'en' }] };
  throw new Error('Unexpected request');
};
const load = () => {
  const context = vm.createContext({ localStorage, xhrJson, pickTitleTmdbLogoMatch, pickTmdbLogoPath, console, Date });
  vm.runInContext(source, context);
  return (code) => vm.runInContext(code, context);
};
let run = load();
const query = 'fetchTMDbTitleLogo({ names: ["A Title"], format: "TV", year: 2005 })';
assert.deepEqual(await Promise.all([run(query), run(query)]), ['/tmdb-img/t/p/w500/en.png', '/tmdb-img/t/p/w500/en.png']);
assert.equal(calls.length, 3, 'search and logo requests are shared while in flight');
run = load();
assert.equal(await run(query), '/tmdb-img/t/p/w500/en.png');
assert.equal(calls.length, 3, 'successful logos persist across page contexts');
assert.equal(await run('fetchTMDbTitleLogo({ names: ["No match"], format: "MOVIE", year: 2005 })'), null);
assert.equal(calls.filter(url => url.includes('/images?')).length, 1, 'unmatched title never requests images');
const noKeySource = source.replaceAll('"test-key"', '""');
const noKey = vm.createContext({ localStorage, xhrJson, pickTitleTmdbLogoMatch, pickTmdbLogoPath, console, Date });
vm.runInContext(noKeySource, noKey);
const beforeNoKey = calls.length;
assert.equal(await vm.runInContext(query, noKey), null, 'a missing TMDB key falls back to title text');
assert.equal(calls.length, beforeNoKey, 'a missing key makes no requests');
const badCacheKey = JSON.stringify([['A Title'], 'TV', 2005]);
storage.set('ct-tmdb-logos-v1', JSON.stringify({ [badCacheKey]: { at: Date.now(), url: 'https://evil.example/logo.png' } }));
run = load();
assert.equal(await run(query), '/tmdb-img/t/p/w500/en.png', 'untrusted cached logo URLs are ignored');
const partialCalls = [];
const partialXHR = async url => {
  partialCalls.push(url);
  if (url.includes('/search/tv?')) return { results: [tv] };
  if (url.includes('/search/movie?')) throw new Error('unavailable');
  throw new Error('should not look up images');
};
const partialStorage = { getItem: () => null, setItem() {} };
const partial = vm.createContext({ localStorage: partialStorage, xhrJson: partialXHR, pickTitleTmdbLogoMatch, pickTmdbLogoPath, console, Date });
vm.runInContext(source, partial);
assert.equal(await vm.runInContext(query, partial), null, 'incomplete search results cannot establish a safe match');
assert.equal(partialCalls.length, 2, 'no logo request follows a partially failed search');


console.log('PASS: title-safe TMDB logo matching, language preference, request deduplication and persistent cache');
