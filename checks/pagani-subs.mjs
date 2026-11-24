import assert from 'node:assert/strict';
import { paganiHardsub } from '../src/pagani-subs.js';

const request = (available, number = 2) => async (url) => {
  assert.equal(url, 'https://ani.pm/api/partner/v1/series/21');
  return { ok: true, json: async () => ({ data: { episodeList: [{ number, available }] } }) };
};
const check = (available, lang = 'sub', episode = 2) => paganiHardsub(21, episode, lang, { fetchImpl: request(available) });
assert.equal(await check({ sub: true, subHard: true }), true);
assert.equal(await check({ sub: true, subHard: false }), false);
assert.equal(await check({ sub: false, subHard: false }), true);
assert.equal(await check({ sub: true }), true);
assert.equal(await check({ sub: true, subHard: false, dub: true, dubHard: true }, 'dub'), true);
assert.equal(await check({ sub: true, subHard: true, dub: true, dubHard: false }, 'dub'), false);
assert.equal(await check({ sub: true, subHard: false }, 'sub', 3), true);
assert.equal(await paganiHardsub(21, 2, 'sub', { fetchImpl: async () => ({ ok: false }) }), true);
assert.equal(await paganiHardsub(21, 2, 'sub', { fetchImpl: async () => { throw Error('offline'); } }), true);
console.log('PASS: Pagani prefers the selected audio’s hard subtitles; only confirmed absence selects soft.');
