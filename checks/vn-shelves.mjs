import assert from 'node:assert/strict';
import { popularNovels, similarNovels } from '../src/vndb.js';
const calls = [];
globalThis.fetch = async (_url, options) => {
  calls.push(JSON.parse(options.body));
  return { ok: true, json: async () => ({ results: [
    { id: 'v1', title: 'Safe', votecount: 900, image: { url: 'https://t.vndb.org/cv/1.jpg', sexual: 0 } },
    { id: 'v2', title: 'Explicit', content_rating: 2, image: { url: 'https://t.vndb.org/cv/2.jpg' } },
  ] }) };
};
const popular = await popularNovels();
assert.equal(calls[0].sort, 'votecount');
assert.equal(calls[0].reverse, true);
assert.deepEqual(popular.map(n => n.id), ['v1']);
const neighbours = await similarNovels({ id: 'v3', tagIds: ['g1'] });
assert.deepEqual(calls[1].filters, ['and', ['tag', '=', 'g1'], ['content_rating', '<=', 1]]);
assert.deepEqual(neighbours.map(n => n.id), ['v1']);
assert.deepEqual(await similarNovels({ id: 'v1', tagIds: ['g1'] }), []);
console.log('VN popularity, beloved-tag neighbours, self exclusion and content safety passed');
