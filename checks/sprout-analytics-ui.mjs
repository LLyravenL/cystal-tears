import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
globalThis.window = dom.window; globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const calls = [];
const analysis = { rated: { count: 78, total: 86 }, impactful: [{ id: 5680, title: 'K-On!', score: 10, predicted: 8.7 }], surprising: [{ id: 393, title: 'Escaflowne', score: 5, predicted: 7.7 }] };
class FakeXHR {
  open(method, url) { this.url = url; }
  setRequestHeader() {}
  send(body) { calls.push({ url: this.url, body: JSON.parse(body) }); queueMicrotask(() => { this.readyState = 4; this.status = 200; this.responseText = JSON.stringify(analysis); this.onreadystatechange(); }); }
  abort() {}
}
globalThis.XMLHttpRequest = FakeXHR;
const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
let root;
try {
  const { StatsView } = await vite.ssrLoadModule('/src/StatsPanel.jsx');
  const user = { name: 'My display name', sourceName: 'leloill1', provider: 'anilist' };
  const media = { id: 5681, idMal: 5680, title: { english: 'K-On!' }, genres: [], episodes: 13 };
  const account = { auth: { user, loading: false }, entries: [{ id: 1, status: 'COMPLETED', score: 10, progress: 13, media }], listLoading: false, listError: '' };
  let opened;
  root = createRoot(document.querySelector('#root'));
  await act(async () => root.render(React.createElement(StatsView, { account, onSignIn() {}, onWatch: value => { opened = value; } })));
  assert.equal(calls.length, 0, 'analytics are loaded only when opened');
  const controls = document.querySelector('.stats-controls');
  const toggle = controls.querySelector('.stats-analytics-toggle');
  assert.equal(controls.firstElementChild.getAttribute('aria-label'), 'Titles included in statistics');
  assert.equal(controls.lastElementChild, toggle, 'analytics control is after the left-hand scope controls');
  assert.equal(toggle.textContent.trim(), 'For You analytics');
  assert.equal(toggle.querySelector('svg'), null, 'analytics control matches the plain scope buttons');
  const entireList = [...controls.querySelectorAll('.stats-scope button')].find(button => button.textContent === 'Entire list');
  await act(async () => entireList.click());
  assert.equal(entireList.getAttribute('aria-pressed'), 'true');
  await act(async () => { toggle.click(); await new Promise(resolve => setTimeout(resolve, 10)); });
  assert.equal(controls.querySelector('.stats-scope'), null, 'scope controls are hidden in analytics');
  assert.equal(controls.querySelector('p'), null, 'scope description is hidden in analytics');
  assert.equal(toggle.textContent.trim(), 'Back to statistics');
  assert.deepEqual(calls, [{ url: '/api/sprout-analytics', body: { username: 'leloill1', provider: 'anilist' } }]);
  assert.match(document.querySelector('.for-you-analytics').textContent, /91%/);
  assert.match(document.querySelector('.for-you-analytics').textContent, /78 of 86/);
  assert.match(document.querySelector('.for-you-analytics').textContent, /Most impactful ratings/);
  assert.equal((document.querySelector('.for-you-analytics').textContent.match(/Sprout/g) || []).length, 1, 'one discreet source credit');
  assert.match(document.querySelector('.for-you-analysis-credit').textContent, /public profile username is shared/);
  assert.match(document.querySelector('.for-you-analytics').textContent, /Most surprising ratings/);
  assert.match(document.querySelector('.for-you-analytics').textContent, /-2.7/);
  await act(async () => document.querySelector('.analysis-title').click());
  assert.equal(opened.idMal, 5680);
  assert.equal(opened.idAniList, 5681);
  assert.equal(opened.title.english, 'K-On!');
  await act(async () => toggle.click());
  assert(document.querySelector('.stats-grid'), 'back to ordinary statistics');
  assert.equal(controls.querySelector('[aria-label="Titles included in statistics"]'), controls.firstElementChild);
  assert.equal([...controls.querySelectorAll('.stats-scope button')].find(button => button.textContent === 'Entire list').getAttribute('aria-pressed'), 'true', 'previous statistics scope is preserved');
  assert.match(controls.querySelector('p').textContent, /Every status/);
  console.log('Sprout analytics UI: right-hand control, hidden scope, preserved selection, real model values and navigation passed');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close(); dom.window.close();
}
