import assert from 'node:assert/strict';
import { installCorvette, normalizeStreams, publicMediaUrl, CORVETTE_PROVIDERS } from '../server/corvette.mjs';
for (const u of ['javascript:alert(1)', 'http://cdn.example/a', 'https://127.0.0.1/a', 'https://[::1]/a', 'https://user:pass@cdn.example/a', 'https://host.local/a']) assert.equal(publicMediaUrl(u), '');
const stream = { name: 'HD', type: 'sub', url: 'https://cdn.example/video.m3u8', subtitles: [{ url: 'https://cdn.example/en.vtt', lang: 'en' }] };
assert.equal(normalizeStreams({ servers: [stream] }, 'sub').length, 1);
assert.equal(normalizeStreams({ servers: [stream] }, 'dub').length, 0);
assert.equal(normalizeStreams({ servers: [{ ...stream, referer: 'https://example.com' }, { embed: 'https://example.com' }, { ...stream, url: 'https://cdn.example/a.mpd' }] }, 'sub').length, 2);
async function request(options, params = {}, query = {}) {
  let handler;
  installCorvette({ get: (_, fn) => { handler = fn; } }, options);
  const res = { statusCode: 200, set() {}, status(n) { this.statusCode = n; return this; }, json(data) { this.data = data; return this; } };
  await handler({ params: { provider: 'anikoto', id: '21', episode: '1', ...params }, query }, res);
  return res;
}
assert.equal((await request({ baseUrl: '' })).statusCode, 503);
assert.equal((await request({}, { provider: 'arbitrary' })).statusCode, 400);
assert.equal((await request({}, { id: '../bad' })).statusCode, 400);
assert.equal((await request({}, {}, { type: 'invalid' })).statusCode, 400);
let called;
const ok = await request({ baseUrl: 'http://whoapi:3000', fetchImpl: async (url, options) => {
  called = String(url);
  assert.equal(options.redirect, 'error');
  return { ok: true, json: async () => ({ servers: [{ ...stream, type: 'dub' }] }) };
} }, {}, { type: 'dub' });
assert.equal(called, 'http://whoapi:3000/watch/anikoto/21/1?type=dub');
assert.equal(ok.data.servers.length, 1);
assert.equal((await request({ baseUrl: 'http://whoapi:3000', fetchImpl: async () => { throw Error('private details'); } })).statusCode, 502);
console.log('PASS: Corvette validation, configuration, upstream routing and compatible-stream filtering');

const protectedResult = normalizeStreams({ servers: [{ ...stream, referer: 'https://megaplay.buzz/', embed: 'https://megaplay.buzz/stream/ani/21/1/sub' }] }, 'sub');
assert.equal(protectedResult.length, 1, 'do not silently discard streams with Referer metadata');
assert.ok(protectedResult[0].embed);
const absent = await request({ baseUrl: 'https://whoapi.example', fetchImpl: async () => ({ status: 404 }) });
assert.equal(absent.statusCode, 200);
assert.match(absent.data.message, /no streams/i);
const proxied = await request({ baseUrl: 'https://whoapi.example', mediaProxyUrl: 'https://proxy.example/proxy', fetchImpl: async () => ({ ok: true, json: async () => ({ servers: [stream] }) }) });
assert.equal(new URL(proxied.data.servers[0].url).searchParams.get('url'), Buffer.from(stream.url).toString('base64url'));
console.log('PASS: protected metadata/embed retained, provider misses explained, optional configured media proxy');

assert.equal(CORVETTE_PROVIDERS[0], 'gotaku');
let gotakuUrl;
const gotaku = await request({ baseUrl: 'https://whoapi.example', fetchImpl: async url => {
  gotakuUrl = String(url);
  return { ok: true, json: async () => ({ servers: [stream] }) };
} }, { provider: 'gotaku' });
assert.equal(gotaku.statusCode, 200);
assert.equal(gotakuUrl, 'https://whoapi.example/watch/gotaku/21/1?type=sub');
