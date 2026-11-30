import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
globalThis.Image = dom.window.Image;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const response = () => Promise.resolve(new Response(JSON.stringify({ user: null, configured: false, banner: '' }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
globalThis.fetch = response;
window.fetch = response;
const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
let root;
try {
  const { default: ListEditor } = await vite.ssrLoadModule('/src/ListEditor.jsx');
  let saved = null;
  const anime = { id: 101, title: { english: 'Air' }, episodes: 12 };
  const history = { episode: 7, updatedAt: 50 };
  const props = () => ({ anime, historyEntry: history, localEntry: saved, onClose() {}, onSaveLocal(_anime, form, metadata) { saved = { ...form, historySeenAt: metadata.historyUpdatedAt }; } });
  root = createRoot(document.querySelector('#root'));
  await act(async () => { root.render(React.createElement(ListEditor, props())); });
  assert.equal(document.querySelector('[aria-label="List status"]').value, 'CURRENT');
  const input = document.querySelector('[aria-label="Watched episodes"]');
  assert.equal(input.value, '7');
  // Submit a user correction, then reopen against the same stored history.
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, '5');
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    input.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  await act(async () => { document.querySelector('.title-sync-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); });
  assert.equal(saved.progress, 5);
  assert.equal(saved.historySeenAt, 50);
  await act(async () => { root.render(React.createElement(ListEditor, { ...props(), key: 'reopened' })); });
  assert.equal(document.querySelector('[aria-label="Watched episodes"]').value, '5', 'opening again respects a saved correction');
  const { AccountPage } = await vite.ssrLoadModule('/src/Community.jsx');
  const localEntries = [{ id: 101, idMal: 101, idAniList: 150, title: { english: 'Air' }, status: 'CURRENT', statusSource: 'local', progress: 5, episodes: 12 }];
  const account = { auth: { loading: false, user: null }, entries: [], listLoading: false, listError: '', logout() {}, login() {}, refresh() {}, reloadList() {}, changeName() {} };
  await act(async () => { root.render(React.createElement(AccountPage, { account, localEntries, onWatch() {} })); });
  assert.match(document.querySelector('.profile-library').textContent, /Air/);
  assert.match(document.querySelector('.profile-library').textContent, /5 \/ 12/);
  account.auth = { loading: false, user: { name: 'Test', provider: 'anilist' } };
  account.entries = [{ id: 1, status: 'CURRENT', progress: 1, media: { id: 150, idMal: 101, title: { english: 'Air' }, episodes: 12 } }];
  await act(async () => { root.render(React.createElement(AccountPage, { account, localEntries, onWatch() {} })); });
  assert.match(document.querySelector('.profile-library').textContent, /Air/, 'local entries remain visible with a connected account');
  assert.equal(document.querySelectorAll('.library-row').length, 1, 'the local and remote entry are visually merged');
  assert.match(document.querySelector('.profile-library').textContent, /5 \/ 12/);
  assert.equal(account.entries[0].progress, 1, 'provider entry is not modified');
  localEntries[0].status = 'PAUSED';
  await act(async () => { root.render(React.createElement(AccountPage, { account, localEntries: [...localEntries], onWatch() {} })); });
  assert.equal(document.querySelector('.library-row'), null, 'local status moves the row out of the provider status');
  const paused = [...document.querySelectorAll('.profile-status-grid button')].find(button => button.textContent.includes('Paused'));
  await act(async () => paused.click());
  assert.equal(document.querySelectorAll('.library-row').length, 1);
  assert.equal(account.entries[0].status, 'CURRENT', 'display overlay never changes provider status');
  console.log('Local tracking UI: history prefills, saved corrections survive reopening, and local profile entries render');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close();
  dom.window.close();
}
