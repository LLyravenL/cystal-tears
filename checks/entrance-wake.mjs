// The Render backend sleeps when idle (no keep-alive pings anywhere). The
// entrance gate's Retry button wakes it by calling the server directly and
// waiting for the answer, then re-checking access. In-app GETs also retry
// across a wake-up window; writes never retry.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const exists = (p) => existsSync(new URL(`../${p}`, import.meta.url));

// No 24/7 wake anywhere: no server self-ping, no env knob, no scheduled workflow.
assert.doesNotMatch(read('server/index.mjs'), /KEEP_ALIVE_URL|pingSelf|keepAliveTimer/, 'server does not ping itself on a timer');
assert.doesNotMatch(read('render.yaml'), /KEEP_ALIVE_URL/, 'no keep-alive env in the Render blueprint');
assert.equal(exists('.github/workflows/keep-alive.yml'), false, 'no scheduled ping workflow');

// The entrance gate's retry wakes the server direct, then re-checks access.
const gate = read('src/AccessGate.jsx');
assert.match(gate, /import \{ wakeBackend \} from "\.\/network\.js"/, 'gate imports the direct wake call');
assert.match(gate, /await wakeBackend\(\)/, 'retry waits for the server to answer');
assert.match(gate, /onClick=\{restart\}/, 'retry button runs the wake-then-check flow');

const network = read('src/network.js');
assert.match(network, /export async function wakeBackend/, 'wakeBackend waits for the answer');
assert.match(network, /BACKEND_ORIGIN\}\/api\/health/, 'wakeBackend calls the server health route directly');
assert.doesNotMatch(network, /setInterval\(/, 'wake is on-demand only, never a timer');
assert.match(network, /new Set\(\[502, 503, 504\]\)/, 'only gateway/waking statuses retry');

const app = read('src/App.jsx');
assert.doesNotMatch(app, /wakeBackend/, 'no wake ping on plain page load — only the entrance retry calls the server');

// Behavioural: a GET that meets a waking server (504) or a dropped connection
// retries and resolves; a POST never retries; a plain 404 never retries.
const queue = [];
const sent = [];
class FakeXHR {
  open(method, url) { this.method = method; this.url = url; }
  setRequestHeader() {}
  send() {
    sent.push(this.url);
    const plan = queue.shift() || { status: 500, text: '{}' };
    setTimeout(() => {
      if (plan.networkError) { this.onerror?.(); return; }
      this.readyState = 4;
      this.status = plan.status;
      this.responseText = plan.text;
      this.onreadystatechange?.();
    }, 0);
  }
  abort() {}
}
globalThis.XMLHttpRequest = FakeXHR;
delete globalThis.window;
const { apiJson } = await import('../src/network.js');

queue.push({ status: 504, text: '' }, { status: 200, text: '{"data":{"ok":true}}' });
assert.deepEqual(await apiJson('/api/health'), { data: { ok: true } }, 'GET rides out a 504 wake-up');
assert.equal(sent.length, 2, 'GET retried exactly once');

queue.push({ networkError: true }, { status: 200, text: '{"data":{"ok":true}}' });
assert.deepEqual(await apiJson('/api/health'), { data: { ok: true } }, 'GET rides out a dropped connection');
assert.equal(sent.length, 4, 'GET retried after the network failure');

queue.push({ status: 504, text: '' });
await assert.rejects(apiJson('/api/health', { method: 'POST' }), (e) => e.status === 504);
assert.equal(sent.length, 5, 'POST is never retried');

queue.push({ status: 404, text: '{"error":"nope"}' });
await assert.rejects(apiJson('/api/health'), (e) => e.status === 404);
assert.equal(sent.length, 6, 'a real 404 is not retried');

console.log('entrance-wake: no timers anywhere, gate retry wakes Render direct and waits, GETs retry through cold starts, writes untouched');
