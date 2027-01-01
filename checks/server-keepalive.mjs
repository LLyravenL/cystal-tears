// Render free-tier sleep: the server pings itself every 10 minutes, a scheduled
// workflow backs that up, the browser sends a direct wake ping on load, and GET
// api calls retry across the ~1 minute cold-start window (writes never retry).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const server = read('server/index.mjs');
assert.match(server, /KEEP_ALIVE_URL/, 'server keep-alive can be pointed at its public URL');
assert.match(server, /RENDER_EXTERNAL_URL/, 'server keep-alive falls back to the URL Render injects');
assert.match(server, /10 \* 60 \* 1000/, 'server pings itself every 10 minutes, ahead of the 15-minute spin-down');
assert.match(server, /\/api\/health/, 'server keep-alive pings the health route');

const workflow = read('.github/workflows/keep-alive.yml');
assert.match(workflow, /cron: "\*\/10 \* \* \* \*"/, 'workflow pings on a 10-minute schedule');
assert.match(workflow, /cystal-tears-1\.onrender\.com\/api\/health/, 'workflow pings the Render health endpoint');

const network = read('src/network.js');
assert.match(network, /export function wakeBackend/, 'browser wake ping is exported');
assert.match(network, /mode: "no-cors"/, 'wake ping is a fire-and-forget simple request');
assert.match(network, /new Set\(\[502, 503, 504\]\)/, 'only gateway/waking statuses retry');

const app = read('src/App.jsx');
assert.match(app, /wakeBackend\(\);\s*\}, \[\]\)/, 'the app sends the wake ping on load');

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

console.log('server-keepalive: self-ping + scheduled ping + browser wake ping wired, GETs retry through cold starts, writes untouched');
