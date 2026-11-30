import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.Image = dom.window.Image;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const remote = { status: 'COMPLETED', progress: 12, score: 8, repeat: 2, notes: 'My note', updatedAt: 40 };
const response = (data) => new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
let firstResolve, secondResolve, gets = 0, writes = 0, sent;
globalThis.fetch = async (url, opts = {}) => {
  if (url === '/api/auth/me') return response({ user: null, configured: true });
  if (url === '/api/mal-auth/me') return response({ user: { id: 1 }, configured: true, csrf: 'token' });
  if (String(url).startsWith('/api/mal/list-entry/')) {
    if (opts.method === 'PUT') { writes++; sent = JSON.parse(opts.body); return response({ entry: { ...remote, ...sent.changes } }); }
    gets++;
    if (gets === 1) return new Promise((resolve) => { firstResolve = resolve; });
    if (gets === 2) return new Promise((resolve) => { secondResolve = resolve; });
  }
  return response({});
};
window.fetch = globalThis.fetch;
const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
let root;
try {
  const { default: ListEditor } = await vite.ssrLoadModule('/src/ListEditor.jsx');
  let saved;
  root = createRoot(document.querySelector('#root'));
  const anime = { id: 5680, title: { english: 'K-On!' }, episodes: 12 };
  const legacy = { status: 'PLANNING', progress: 0, score: 8, repeat: 2, notes: 'My note' };
  await act(async () => root.render(React.createElement(ListEditor, { key: 'legacy', anime, malId: 5680, localEntry: legacy, onClose() {} })));
  assert.equal(gets, 1, 'initial lookup is still pending');
  assert(document.querySelector('.title-sync-provider-button.mal').disabled, 'do not sync a legacy default before the profile lookup finishes');
  await act(async () => { firstResolve(response({ entry: remote, episodes: 12 })); });
  assert.equal(document.querySelector('[aria-label="List status"]').value, 'COMPLETED');

  // An explicit local status may be synced while another default field is still loading.
  // The GET response must not turn that old zero progress into a remote overwrite.
  gets = 0;
  await act(async () => root.render(React.createElement(ListEditor, {
    key: 'edited', anime, malId: 5680,
    localEntry: { ...legacy, status: 'PAUSED', statusSource: 'local' },
    onSaveLocal: (_anime, form) => { saved = form; }, onClose() {},
  })));
  assert.equal(gets, 1);
  await act(async () => document.querySelector('.title-sync-provider-button.mal').click());
  assert.equal(gets, 2, 'sync refresh is pending independently');
  await act(async () => { firstResolve(response({ entry: remote, episodes: 12 })); });
  assert.equal(document.querySelector('[aria-label="List status"]').value, 'PAUSED', 'the explicit local status is preserved');
  await act(async () => { secondResolve(response({ entry: remote, episodes: 12 })); });
  assert.equal(writes, 1);
  assert.deepEqual(sent.changes, { status: 'PAUSED' }, 'late profile data cannot cause stale default progress to overwrite the provider');
  assert.equal(saved.status, 'PAUSED');
  assert.equal(saved.progress, 12);
  console.log('Status sync race: a slow initial lookup cannot turn a completed provider entry into Planning');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close();
  dom.window.close();
}
