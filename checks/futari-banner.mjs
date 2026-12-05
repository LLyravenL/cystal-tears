import assert from 'node:assert/strict';
import { installFutariBanner } from '../server/hourglass-banner.mjs';
let handler, mode = 'ok', calls = 0;
const image = Buffer.from([0xff, 0xd8, 0xff, 0x12, 0x34]);
installFutariBanner({ get(path, fn) { assert.equal(path, '/api/futari-banner'); handler = fn; } }, {
  fetchImpl: async (url, options) => {
    calls++;
    assert.equal(url, 'https://files.catbox.moe/592rlb.jpg');
    assert.equal(options.redirect, 'error');
    if (mode === 'bad') return new Response('not jpeg', { headers: { 'content-type': 'image/jpeg' } });
    return new Response(image, { headers: { 'content-type': 'image/jpeg' } });
  },
});
const request = async () => {
  const res = { headers: {}, code: 200, set(k,v) { this.headers[k]=v; return this; }, status(n) { this.code=n; return this; }, end() { return this; }, send(body) { this.body=body; return this; } };
  await handler({query:{url:'https://attacker.invalid'}},res); return res;
};
mode='bad'; assert.equal((await request()).code,503);
mode='ok'; const [a,b] = await Promise.all([request(),request()]);
assert.deepEqual(a.body,image); assert.deepEqual(b.body,image); assert.equal(a.headers['Content-Type'],'image/jpeg');
assert.equal(a.headers['X-Content-Type-Options'],'nosniff'); assert.equal(calls,2);
console.log('Futari banner fixed JPEG route, signature validation, retry and coalescing passed');
