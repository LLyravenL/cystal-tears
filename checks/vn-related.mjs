import assert from 'node:assert/strict';
import { relatedSeries } from '../src/vndb.js';
const tags = [{ id: 'g1', name: 'Drama', rating: 2, category: 'cont', spoiler: 0 }];
const records = {
  v1: { id: 'v1', title: 'Prequel', released: '2024-01-01', tags, relations: [{ id: 'v2', relation: 'seq', relation_official: true }] },
  v2: { id: 'v2', title: 'Current', released: '2020-01-01', tags, relations: [{ id: 'v1', relation: 'preq', relation_official: true }, { id: 'v3', relation: 'seq', relation_official: true }, { id: 'v5', relation: 'ser', relation_official: false }] },
  v3: { id: 'v3', title: 'Sequel', released: '2010-01-01', tags, relations: [{ id: 'v2', relation: 'preq' }, { id: 'v4', relation: 'seq' }, { id: 'v6', relation: 'ser' }] },
  v4: { id: 'v4', title: 'Later sequel', released: null, tags, relations: [{ id: 'v3', relation: 'preq' }] },
  v5: { id: 'v5', title: 'Unofficial', tags },
  v6: { id: 'v6', title: 'Explicit', tags: [{ id:'g2', name:'Nukige', category:'ero', rating:3 }] },
};
const calls = [];
globalThis.fetch = async (_url, options) => {
  const body = JSON.parse(options.body); calls.push(body);
  return { ok: true, json: async () => ({ results: records[body.filters[2]] ? [records[body.filters[2]]] : [] }) };
};
const result = await relatedSeries('v2');
assert.deepEqual(result.map(item => item.id), ['v1', 'v2', 'v3', 'v4'], 'follow prequel/sequel links, not contradictory release dates');
assert.equal(result.find(item => item.isCurrent).id, 'v2');
assert.ok(calls.every(body => body.fields.includes('relations.relation_official')));
assert.ok(!calls.some(body => body.filters[2] === 'v5'), 'do not follow unofficial works');
assert.deepEqual(await relatedSeries('slug'), []);
assert.ok((await relatedSeries('v2', { limit: 2 })).length <= 2);
const controller = new AbortController(); controller.abort();
await assert.rejects(() => relatedSeries('v2', { signal: controller.signal }), { name: 'AbortError' });
console.log('VN related series: bounded graph, story order, moderation, unofficial exclusion and cancellation passed');
