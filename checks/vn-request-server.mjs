import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const original = process.cwd();
const temp = mkdtempSync(path.join(os.tmpdir(), 'ct-vn-requests-'));
try {
  mkdirSync(path.join(temp, 'data'));
  const requests = Array.from({ length: 75 }, (_, i) => ({ id: `r${i}`, vndbId: `v${i + 1}`, title: `Novel ${i + 1}`, session: 'visitor' }));
  writeFileSync(path.join(temp, 'data/vn-requests.json'), JSON.stringify({ requests, months: {} }));
  process.chdir(temp);
  const { installVnRequests } = await import(new URL('../server/vn-requests.mjs', import.meta.url));
  const routes = new Map();
  const app = { get: (route, handler) => routes.set(`GET ${route}`, handler), post: (route, ...handlers) => routes.set(`POST ${route}`, handlers.at(-1)) };
  installVnRequests(app);
  const call = (method, route, request = {}) => {
    let payload, status = 200;
    routes.get(`${method} ${route}`)({ sessionID: 'someone', session: {}, get: () => '', ...request }, {
      status(code) { status = code; return this; }, json(value) { payload = value; return this; },
    });
    return { status, payload };
  };
  const first = call('GET', '/api/vn/requests').payload;
  assert.equal(first.requests.length, 60);
  assert.equal(first.requestedIds.length, 75, 'the entire active queue is represented');
  assert(first.requestedIds.includes('v75'), 'old requests beyond the displayed 60 remain known');
  assert(first.requestedIds.every(id => /^v\d+$/.test(id)), 'only public VNDB IDs are added');
  const duplicate = call('POST', '/api/vn/requests', { body: { vndbId: 'v75', title: 'Novel 75' } });
  assert.equal(duplicate.payload.already, true);
  const cleared = call('POST', '/api/vn/requests/:id/done', { params: { id: 'r74' }, session: { viewer: { name: 'leloill1' } } });
  assert.equal(cleared.status, 200);
  assert(!call('GET', '/api/vn/requests').payload.requestedIds.includes('v75'), 'clearing removes requested status');
  console.log('VN request server: complete public IDs, duplicate detection and owner clear passed');
} finally {
  process.chdir(original);
  rmSync(temp, { recursive: true, force: true });
}
