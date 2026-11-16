import assert from 'node:assert/strict';
import { installCorvette, normalizeStreams, publicMediaUrl } from '../server/corvette.mjs';
for (const u of ['javascript:alert(1)', 'http://cdn.example/a', 'https://127.0.0.1/a', 'https://[::1]/a', 'https://user:pass@cdn.example/a', 'https://host.local/a']) assert.equal(publicMediaUrl(u), '');
const stream = { name: 'HD', type: 'sub', url: 'https://cdn.example/video.m3u8', subtitles: [{ url: 'https://cdn.example/en.vtt', lang: 'en' }] };
assert.equal(normalizeStreams({ servers: [stream] }, 'sub').length, 1);
assert.equal(normalizeStreams({ servers: [stream] }, 'dub').length, 0);
assert.equal(normalizeStreams({ servers: [{ ...stream, referer: 'https://example.com' }, { embed: 'https://example.com' }, { ...stream, url: 'https://cdn.example/a.mpd' }] }, 'sub').length, 0);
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
