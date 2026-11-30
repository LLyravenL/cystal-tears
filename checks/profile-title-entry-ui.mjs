import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { getAniListId } from '../src/id-mapper.js';

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.Image = dom.window.Image;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const response = data => new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
globalThis.fetch = async (url) => {
  if (String(url).includes('/auth/me')) return response({ user: null, configured: true });
  return response({ user: null, entry: null, banner: '' });
};
window.fetch = globalThis.fetch;
const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
let root;
try {
  const { default: TitlePage } = await vite.ssrLoadModule('/src/TitlePage.jsx');
  root = createRoot(document.querySelector('#root'));
  const malId = 5680; // K-On!, not its second season
  const aniId = getAniListId(malId);
  assert(aniId);
  const anime = { id: malId, idMal: malId, idAniList: aniId, title: { english: 'K-On!' }, episodes: 13, status: 'FINISHED' };
  const local = { idMal: malId, idAniList: aniId, status: 'PLANNING', progress: 0, score: 0, notes: 'My note' };
  for (const provider of ['mal', 'anilist']) {
    const row = { status: 'COMPLETED', progress: 13, score: 8, repeat: 1, media: { id: provider === 'mal' ? malId : aniId, idMal: malId } };
    const account = { auth: { user: { provider, id: 'user' }, loading: false }, entries: [row], listLoading: false };
    for (const [kind, localEntry] of [
      ['old local save', local],
      ['imported favorite', { idMal: malId, idAniList: aniId, isImported: true, progress: 13, importedScore: 8 }],
    ]) {
      await act(async () => root.render(React.createElement(TitlePage, { key: `${provider}-${kind}`, anime, account, localEntry, historyEntry: { episode: 3, updatedAt: 1 }, onBack() {}, onWatch() {}, onOpen() {}, onSave() {} })));
      await act(async () => document.querySelector('.title-watch-edit').click());
      assert.equal(document.querySelector('[aria-label="List status"]').value, 'COMPLETED', `${provider}: K-On opens with its imported status (${kind})`);
      assert.equal(document.querySelector('[aria-label="Watched episodes"]').value, '13');
      assert.equal(document.querySelector('[aria-label="Score out of 10"]').value, '8');
      assert.equal(document.querySelector('[aria-label="List note"]').value, kind === 'old local save' ? 'My note' : '');
    }
  }
  console.log('K-On title page: MAL and AniList profiles prefill the real sync editor despite an old Planning save');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close();
  dom.window.close();
}
