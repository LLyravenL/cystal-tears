import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { flixcloudSources, resolveFlixcloud, installFlixcloud, hennesseyFailureCode } from '../server/flixcloud.mjs';
const source = { dataType: 'sub', hardsub: true, softsub: false, dataLink: 'https://flixcloud.cc/e/test-id?v=3' };
const body = { success: true, servers: [
  { ...source, hardsub: false, dataLink: 'https://flixcloud.cc/e/test-id?v=1' },
  { ...source, dataType: 'dub' }, source,
] };
assert.deepEqual(flixcloudSources(body), ['https://flixcloud.cc/e/test-id?v=1', source.dataLink]);
assert.deepEqual(flixcloudSources(body, 'dub'), [source.dataLink]);
for (const change of [
  { dataType: 'dub' },
  { dataLink: 'https://flixcloud.cc.evil.test/e/id' }, { dataLink: 'http://flixcloud.cc/e/id' },
  { dataLink: 'https://evil.test/e/id' }, { dataLink: 'javascript:alert(1)' },
  { dataLink: 'https://user:pass@flixcloud.cc/e/id' }, { dataLink: 'https://flixcloud.cc:123/e/id' },
  { dataLink: 'https://flixcloud.cc/other/id' },
]) assert.deepEqual(flixcloudSources({ success: true, servers: [{ ...source, ...change }] }), []);
assert.deepEqual(flixcloudSources({ success: false, servers: [source] }), []);
assert.deepEqual(flixcloudSources({ success: true }), []);
let calls = 0;
const fetchMock = async (url, options) => {
  calls++;
  assert.equal(url, 'https://reanime.to/api/flix/21/1');
  assert.equal(options.redirect, 'follow');
  assert.ok(options.signal);
  return { ok: true, json: async () => body };
};
assert.deepEqual(await resolveFlixcloud(21, 1, 'sub', fetchMock), { url: 'https://flixcloud.cc/e/test-id?v=1', sources: ['https://flixcloud.cc/e/test-id?v=1', source.dataLink] });
for (const [id, episode] of [[0, 1], ['../21', 1], [21, '-1'], [21, '1?evil=1'], [21, 1.5]]) {
  await assert.rejects(resolveFlixcloud(id, episode, 'sub', fetchMock), { status: 400 });
}
assert.equal(calls, 1, 'invalid input never reaches upstream');
await assert.rejects(resolveFlixcloud(21, 1, 'sub', async () => ({ ok: false })), { status: 502 });
await assert.rejects(resolveFlixcloud(21, 1, 'sub', async () => ({ ok: true, json: async () => ({ success: true, servers: [] }) })), { status: 404 });

let handler;
installFlixcloud({ get: (path, fn) => {
  assert.equal(path, '/api/players/hennessey/:id/:episode/:variant'); handler = fn;
} }, { log: () => {}, asyncRoute: (fn) => fn, cached: async () => { throw Object.assign(new Error('No hard subs'), { status: 404 }); } });
const res = { headers: {}, statusCode: 200, set(k, v) { this.headers[k] = v; return this; }, status(code) { this.statusCode = code; return this; }, json(data) { this.data = data; return this; } };
await handler({ params: { id: '../21', episode: '1', variant: 'sub' } }, res);
assert.equal(res.statusCode, 400);
await handler({ params: { id: '21', episode: '1', variant: 'sub' } }, res);
assert.equal(res.statusCode, 404);
assert.equal(res.headers['Cache-Control'], 'no-store');

// Run the component's effect with deferred results to exercise switching/unmounting.
const frame = readFileSync(new URL('../src/FlixCloudFrame.jsx', import.meta.url), 'utf8');
const start = frame.indexOf('    let cancelled = false;');
const effect = frame.slice(start, frame.indexOf('\n  }, [key]);', start));
const pending = [];
let result;
const context = vm.createContext({ id: 21, episode: 1, variant: 'sub', attempt: 0, key: '21:1:sub:0',
  apiJson: (url) => new Promise((resolve, reject) => pending.push({ url, resolve, reject })),
  setResult: (value) => { result = value; },
});
const firstCleanup = vm.runInContext(`(() => {${effect}})()`, context);
firstCleanup();
context.episode = 2; context.key = '21:2:sub:0';
vm.runInContext(`(() => {${effect}})()`, context);
pending[0].resolve({ url: 'old' });
await Promise.resolve();
assert.equal(result, undefined, 'old response ignored after episode switch');
pending[1].resolve({ url: source.dataLink });
await Promise.resolve();
assert.equal(result.url, source.dataLink);
assert.equal(result.key, '21:2:sub:0');
assert.ok(frame.includes('result?.key !== key'), 'previous episode iframe never shown while resolving');
const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
assert.equal((app.match(/<FlixCloudFrame /g) || []).length, 2, 'solo and watch-together integration');
assert.ok(!app.includes('zokoanime.video') && !app.includes('up.railway.app/embed/ani/'));

// Screenshot regression: AniList 622 episode 1 supplies ordinary Sub sources, not H-SUB.
const screenshot = { success: true, servers: [
  { serverName: 'HD-1', dataType: 'sub', hardsub: false, softsub: false, dataLink: 'https://flixcloud.cc/e/an44k3fonk31?v=1' },
  { serverName: 'HD-2', dataType: 'sub', hardsub: false, softsub: false, dataLink: 'https://flixcloud.cc/e/dasm6omxk431?v=2' },
] };
assert.equal(flixcloudSources(screenshot, 'sub')[0], 'https://flixcloud.cc/e/dasm6omxk431?v=2');
assert.deepEqual(flixcloudSources(screenshot, 'dub'), [], 'never play Japanese audio when Dub was requested');
assert.equal(flixcloudSources({ success: true, servers: [{ ...source, hardsub: undefined, softsub: true }] }).length, 1);
await assert.rejects(resolveFlixcloud(21, 1, 'bad', fetchMock), { status: 400 });
let route;
const cacheKeys = [];
installFlixcloud({ get: (_path, fn) => { route = fn; } }, { asyncRoute: (fn) => fn,
  cached: async (key) => { cacheKeys.push(key); return { url: source.dataLink }; }
});
for (const variant of ['sub', 'dub']) await route({ params: { id: '21', episode: '1', variant } }, res);
assert.deepEqual(cacheKeys, ['hennessey-v2-21-1-sub', 'hennessey-v2-21-1-dub']);
assert.equal((app.match(/<FlixCloudFrame[^>]*variant=\{variant\}/g) || []).length, 2);
assert.ok(frame.includes('${variant}'), 'component re-resolves on audio changes');
assert.ok(!frame.includes('Loading Hennessey ·') && !frame.includes('hard-subbed'));
assert.ok(!app.includes('note: "Hard-sub only'));
assert.ok(!res.data.error?.includes('FlixCloud'));

await assert.rejects(resolveFlixcloud(21, 1, 'sub', async () => ({ ok: true, json: async () => ({ success: false }) })), { status: 502 });
// Server errors must not leak upstream URLs or provider branding to the screen.
let failedRoute;
const logs = [];
installFlixcloud({ get: (_path, fn) => { failedRoute = fn; } }, { asyncRoute: (fn) => fn,
  cached: async () => { throw new Error('FlixCloud fetch failed'); }, log: (line) => logs.push(line)
});
await failedRoute({ params: { id: '622', episode: '1', variant: 'sub' } }, res);
assert.equal(res.statusCode, 502);
assert.ok(res.data.error.includes('Hennessey'));
assert.ok(!res.data.error.includes('FlixCloud'));
assert.equal(logs.length, 1, 'upstream errors are diagnosable in server logs');
console.log('PASS: Hennessey Sub/Dub selection, screenshot title regression, URL validation, errors, cache isolation, cancellation and UI labels');

for (const [error, expected] of [
  [{ status: 404 }, 'NO_SOURCE'],
  [{ name: 'TimeoutError' }, 'LOOKUP_TIMEOUT'],
  [{ upstreamStatus: 403 }, 'LOOKUP_HTTP_403'],
  [{ upstreamStatus: 429 }, 'LOOKUP_HTTP_429'],
  [{ upstreamStatus: 503 }, 'LOOKUP_HTTP_503'],
  [{ name: 'SyntaxError' }, 'LOOKUP_RESPONSE'],
  [{ invalidResponse: true }, 'LOOKUP_RESPONSE'],
  [{ cause: { code: 'ENOTFOUND' } }, 'LOOKUP_DNS'],
  [{ cause: { code: 'CERT_HAS_EXPIRED' } }, 'LOOKUP_TLS'],
  [{ cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } }, 'LOOKUP_TIMEOUT'],
  [{ message: 'private upstream URL or secret' }, 'LOOKUP_CONNECTION'],
]) assert.equal(hennesseyFailureCode(error), expected);
assert.equal(res.data.code, 'LOOKUP_CONNECTION');
// Execute the real effect again and verify the API diagnostic survives to component state.
context.key = 'diagnostic-test';
vm.runInContext(`(() => {${effect}})()`, context);
pending[2].reject(Object.assign(new Error('Hennessey unavailable'), { code: 'LOOKUP_HTTP_403' }));
await Promise.resolve(); await Promise.resolve();
assert.equal(result.code, 'LOOKUP_HTTP_403');
assert.ok(frame.includes('Diagnostic: {result.code}'));
console.log('PASS: phone-readable diagnostics classify HTTP, timeout, DNS, TLS and response failures without exposing raw error details');
