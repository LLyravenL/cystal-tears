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
assert.deepEqual(calls[1].filters, ['tag', '=', 'g1']);
assert.deepEqual(neighbours.map(n => n.id), ['v1']);
assert.deepEqual(await similarNovels({ id: 'v1', tagIds: ['g1'] }), []);
console.log('VN popularity, beloved-tag neighbours, self exclusion and content safety passed');

// A schema-strict mock must reject the invalid field instead of silently accepting it.
const record = (id, tags = []) => ({ id, title: id, image: { url: 'https://t.vndb.org/cv/1.jpg', sexual: 0 }, tags });
calls.length = 0;
globalThis.fetch = async (_url, options) => {
  const body = JSON.parse(options.body);
  calls.push(body);
  assert.ok(!JSON.stringify(body).includes('content_rating'), 'Kana has no content_rating field or filter');
  const own = body.filters[0] === 'id' && body.filters[1] === '=';
  return { ok: true, json: async () => ({ results: own
    ? [record('v3', [{ id: 'g1', name: 'Drama', rating: 2.5, category: 'cont' }])]
    : [record('v4')] }) };
};
assert.deepEqual((await similarNovels({ id: 'v3', source: 'vndb', title: 'v3' })).map(n => n.id), ['v4']);
assert.equal(calls.length, 2, 'thin results hydrate metadata before finding neighbours');
assert.deepEqual(calls[1].filters, ['tag', '=', 'g1']);
calls.length = 0;
await similarNovels({ id: 'v3', title: 'v3', developerId: 'p1' });
assert.deepEqual(calls[0].filters, ['developer', '=', ['id', '=', 'p1']]);
// Distinguish upstream failure from a genuinely empty recommendation set.
globalThis.fetch = async () => { throw new Error('offline'); };
await assert.rejects(similarNovels({ id: 'v3', tagIds: ['g1'] }), /offline/);
console.log('Schema-strict queries, thin-result hydration, developer filters and failure reporting passed');

// Chrome on Android 6 has fetch but no native AbortController.
const { spawnSync } = await import('node:child_process');
const legacy = spawnSync(process.execPath, ['--input-type=module', '-e', `
  void globalThis.Request; // Initialize Node’s lazy fetch globals before simulating an old browser.
  globalThis.fetch = async () => ({ ok: true });
  delete globalThis.AbortController;
  delete globalThis.AbortSignal;
  await import('./src/vndb.js');
  const controller = new AbortController();
  controller.abort();
  if (!controller.signal.aborted) process.exit(1);
`], { cwd: process.cwd(), encoding: 'utf8' });
assert.equal(legacy.status, 0, legacy.stderr);
console.log('Missing native AbortController compatibility passed');
