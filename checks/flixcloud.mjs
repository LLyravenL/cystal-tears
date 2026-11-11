import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { flixcloudHardSub, resolveFlixcloud, installFlixcloud } from '../server/flixcloud.mjs';
const source = { dataType: 'sub', hardsub: true, softsub: false, dataLink: 'https://flixcloud.cc/e/test-id?v=3' };
const body = { success: true, servers: [
  { ...source, hardsub: false, dataLink: 'https://flixcloud.cc/e/test-id?v=1' },
  { ...source, dataType: 'dub' }, source,
] };
assert.equal(flixcloudHardSub(body), source.dataLink);
for (const change of [
  { hardsub: false }, { hardsub: undefined }, { softsub: true }, { dataType: 'dub' },
  { dataLink: 'https://flixcloud.cc.evil.test/e/id' }, { dataLink: 'http://flixcloud.cc/e/id' },
  { dataLink: 'https://evil.test/e/id' }, { dataLink: 'javascript:alert(1)' },
  { dataLink: 'https://user:pass@flixcloud.cc/e/id' }, { dataLink: 'https://flixcloud.cc:123/e/id' },
  { dataLink: 'https://flixcloud.cc/other/id' },
]) assert.equal(flixcloudHardSub({ success: true, servers: [{ ...source, ...change }] }), null);
assert.equal(flixcloudHardSub({ success: false, servers: [source] }), null);
assert.equal(flixcloudHardSub({ success: true }), null);
let calls = 0;
const fetchMock = async (url, options) => {
  calls++;
  assert.equal(url, 'https://reanime.to/api/flix/21/1');
  assert.equal(options.redirect, 'error');
  assert.ok(options.signal);
  return { ok: true, json: async () => body };
};
assert.deepEqual(await resolveFlixcloud(21, 1, fetchMock), { url: source.dataLink });
for (const [id, episode] of [[0, 1], ['../21', 1], [21, '-1'], [21, '1?evil=1'], [21, 1.5]]) {
  await assert.rejects(resolveFlixcloud(id, episode, fetchMock), { status: 400 });
}
assert.equal(calls, 1, 'invalid input never reaches upstream');
await assert.rejects(resolveFlixcloud(21, 1, async () => ({ ok: false })), { status: 502 });
await assert.rejects(resolveFlixcloud(21, 1, async () => ({ ok: true, json: async () => ({ success: true, servers: [] }) })), { status: 404 });

let handler;
installFlixcloud({ get: (path, fn) => {
  assert.equal(path, '/api/players/flixcloud/:id/:episode'); handler = fn;
} }, { asyncRoute: (fn) => fn, cached: async () => { throw Object.assign(new Error('No hard subs'), { status: 404 }); } });
const res = { headers: {}, statusCode: 200, set(k, v) { this.headers[k] = v; return this; }, status(code) { this.statusCode = code; return this; }, json(data) { this.data = data; return this; } };
await handler({ params: { id: '../21', episode: '1' } }, res);
assert.equal(res.statusCode, 400);
await handler({ params: { id: '21', episode: '1' } }, res);
assert.equal(res.statusCode, 404);
assert.equal(res.headers['Cache-Control'], 'no-store');

// Run the component's effect with deferred results to exercise switching/unmounting.
const frame = readFileSync(new URL('../src/FlixCloudFrame.jsx', import.meta.url), 'utf8');
const start = frame.indexOf('    let cancelled = false;');
const effect = frame.slice(start, frame.indexOf('\n  }, [key]);', start));
const pending = [];
let result;
const context = vm.createContext({ id: 21, episode: 1, key: '21:1:0',
  apiJson: (url) => new Promise((resolve, reject) => pending.push({ url, resolve, reject })),
  setResult: (value) => { result = value; },
});
const firstCleanup = vm.runInContext(`(() => {${effect}})()`, context);
firstCleanup();
context.episode = 2; context.key = '21:2:0';
vm.runInContext(`(() => {${effect}})()`, context);
pending[0].resolve({ url: 'old' });
await Promise.resolve();
assert.equal(result, undefined, 'old response ignored after episode switch');
pending[1].resolve({ url: source.dataLink });
await Promise.resolve();
assert.equal(result.url, source.dataLink);
assert.equal(result.key, '21:2:0');
assert.ok(frame.includes('result?.key !== key'), 'previous episode iframe never shown while resolving');
const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
assert.equal((app.match(/<FlixCloudFrame /g) || []).length, 2, 'solo and watch-together integration');
assert.ok(!app.includes('zokoanime.video') && !app.includes('up.railway.app/embed/ani/'));
console.log('PASS: FlixCloud hard-sub selection, URL validation, errors, input validation, cancellation and both player surfaces');
