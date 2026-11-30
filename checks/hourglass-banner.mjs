import assert from 'node:assert/strict';
import { installHourglassBanner } from '../server/hourglass-banner.mjs';
import { HOURGLASS_BANNER_ORIGINAL, userTitleBackdropCandidates } from '../src/title-banners.js';

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const image = Buffer.concat([signature, Buffer.from('selected banner')]);
let requestCount = 0;
let time = 1;
let behavior = 'ok';
let handler;
installHourglassBanner({ get(path, fn) { assert.equal(path, '/api/hourglass-banner'); handler = fn; } }, {
  now: () => time,
  fetchImpl: async (url, options) => {
    requestCount++;
    assert.equal(url, HOURGLASS_BANNER_ORIGINAL, 'only the exact selected URL can be fetched');
    assert.equal(options.redirect, 'error');
    if (behavior === 'offline') throw Error('offline');
    if (behavior === 'html') return new Response('not an image', { headers: { 'content-type': 'text/html' } });
    if (behavior === 'bad-png') return new Response('not a PNG', { headers: { 'content-type': 'image/png' } });
    if (behavior === 'oversized') return new Response(Buffer.alloc(8 * 1024 * 1024 + 1), { headers: { 'content-type': 'image/png' } });
    return new Response(image, { headers: { 'content-type': 'image/png' } });
  },
});
const request = async (query = {}) => {
  const res = { headers: {}, code: 200, set(k, v) { this.headers[k] = v; return this; }, status(n) { this.code = n; return this; }, end() { return this; }, send(body) { this.body = body; return this; } };
  await handler({ query }, res);
  return res;
};
const [first, simultaneous] = await Promise.all([request({ url: 'https://example.com/evil.png' }), request()]);
assert.equal(requestCount, 1, 'concurrent episode thumbnails share one download');
assert.deepEqual(first.body, image);
assert.deepEqual(simultaneous.body, image);
assert.equal(first.headers['Content-Type'], 'image/png');
assert.equal(first.headers['X-Content-Type-Options'], 'nosniff');
await request();
assert.equal(requestCount, 1, 'image bytes are cached');
time += 60 * 60 * 1000 + 1;
for (const failure of ['offline', 'html', 'bad-png', 'oversized']) {
  behavior = failure;
  const result = await request();
  assert.equal(result.code, 503, `${failure} fails safely`);
  assert.equal(result.headers['Cache-Control'], 'no-store');
}
behavior = 'ok';
assert.deepEqual((await request()).body, image, 'a failed fetch is retried rather than cached');
assert.deepEqual(userTitleBackdropCandidates(622, 622), ['/api/hourglass-banner', HOURGLASS_BANNER_ORIGINAL]);
assert.deepEqual(userTitleBackdropCandidates(437, 622), [], 'conflicting MAL IDs do not borrow the exception');
console.log('Hourglass banner: exact same image, safe same-origin route, coalescing, retry and title isolation passed');
