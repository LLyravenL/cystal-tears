import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

process.env.VITE_TMDB_API_KEY = 'test-key';
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
for (const key of ['window', 'document', 'localStorage', 'sessionStorage', 'location', 'history', 'Event', 'CustomEvent']) globalThis[key] = dom.window[key];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const held = [];
const requests = [];
const titles = { 'First show': 901, 'Second show': 902, 'No logo': 903, 'Portrait show': 904 };
class FakeXHR {
  open(_method, url) { this.url = url; }
  setRequestHeader() {}
  send() {
    requests.push(this.url);
    const url = new URL(this.url, 'http://localhost');
    if (url.pathname.startsWith('/tmdb-api/search/')) {
      const title = url.searchParams.get('query');
      const id = titles[title];
      const item = id ? { id, name: title, original_language: 'ja', first_air_date: '2005-01-01', genre_ids: [16] } : null;
      queueMicrotask(() => this.respond({ results: url.pathname.endsWith('/tv') && item ? [item] : [] }));
    } else if (/\/tmdb-api\/tv\/\d+\/images$/.test(url.pathname)) {
      held.push(this);
    } else if (/\/tenrai-api\/anime\/\d+\/full$/.test(url.pathname)) {
      const id = Number(url.pathname.match(/\d+/)[0]);
      const name = Object.keys(titles).find(key => titles[key] === id) || 'Air';
      queueMicrotask(() => this.respond({ data: { mal_id: id, title: name, episodes: 2, type: 'TV', year: 2005, status: 'Finished Airing' } }));
    } else queueMicrotask(() => this.respond({ data: [], poster: null, items: [], sources: [] }));
  }
  respond(data) { this.status = 200; this.responseText = JSON.stringify(data); this.readyState = 4; this.onreadystatechange?.(); }
  abort() {}
}
globalThis.XMLHttpRequest = window.XMLHttpRequest = FakeXHR;
globalThis.fetch = async () => new Response(JSON.stringify({ items: [], sources: [] }), { headers: { 'content-type': 'application/json' } });
const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
let root;
const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 25)); });
const item = (id, name) => ({ id, idMal: id, idAniList: id, title: { english: name }, format: 'TV', seasonYear: 2005, episodes: 2, status: 'FINISHED', titlePageBackdrop: `/banner-${id}.jpg` });
try {
  const { WatchPage } = await vite.ssrLoadModule('/src/App.jsx');
  root = createRoot(document.getElementById('root'));
  const render = async anime => { await act(async () => root.render(React.createElement(WatchPage, { anime, episode: 1, onEpisode() {}, variant: 'sub', provider: 'mclaren', onVariant() {}, onProvider() {}, onSave() {}, onBack() {}, onWatch() {}, onLoaded() {}, onHostParty() {} }))); await flush(); };
  const respond = async (id, logos) => { const request = held.find(r => r.url.includes(`/tv/${id}/images?`)); assert.ok(request, `logo request for ${id}`); await act(async () => { request.respond({ logos }); }); await flush(); };
  await render(item(901, 'First show'));
  assert.equal(document.querySelector('.watch-title-logo'), null, 'text remains visible while a logo is loading');
  await render(item(902, 'Second show'));
  await respond(901, [{ file_path: '/old.png', iso_639_1: 'en' }]);
  assert.equal(document.querySelector('.watch-title-logo'), null, 'late result from previous title cannot leak into current title');
  await respond(902, [{ file_path: '/new.png', iso_639_1: 'en' }]);
  assert.equal(document.querySelector('.watch-title-logo').getAttribute('src'), '/tmdb-img/t/p/w500/new.png');
  assert.equal(document.querySelector('.watch-title-current').getAttribute('aria-label'), 'Second show');
  await act(async () => document.querySelector('.watch-title-logo').dispatchEvent(new dom.window.Event('load')));
  assert.ok(document.querySelector('.watch-title-logo').classList.contains('is-loaded'));
  assert.equal(document.querySelector('.watch-title-current').getAttribute('aria-label'), 'Second show', 'the logo slot keeps an accessible title name');
  await act(async () => document.querySelector('.watch-title-logo').dispatchEvent(new dom.window.Event('error')));
  assert.equal(document.querySelector('.watch-title-logo'), null, 'broken remote logos leave the requested empty slot');
  assert.equal(document.querySelector('.watch-title-current').getAttribute('aria-label'), 'Second show');
  await render(item(903, 'No logo'));
  await respond(903, []);
  assert.equal(document.querySelector('.watch-title-logo'), null, 'missing logos leave the slot empty');
  assert.equal(document.querySelector('.watch-title-current').getAttribute('aria-label'), 'No logo');
  await render(item(477, 'Aria the Animation'));
  assert.equal(document.querySelector('.watch-title-logo').getAttribute('src'), '/featured/logos/477.webp', 'local curated logo remains first choice');
  assert.ok(!requests.some(url => /\/tv\/477\/images/.test(url)), 'known logos do not request a replacement');
  await act(async () => root.unmount());
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  root = createRoot(document.getElementById('root'));
  await render(item(904, 'Portrait show'));
  assert.equal(document.querySelector('.watch-player-logo'), null, 'the player title waits for the optional logo');
  assert.equal(document.querySelector('.watch-player-title-group h1').textContent, 'Portrait show', 'normal text remains while the logo is unavailable');
  assert(!document.querySelector('.watch-player-title-group').classList.contains('has-logo'));
  await respond(904, [{ file_path: '/portrait.png', iso_639_1: 'en' }]);
  assert.equal(document.querySelector('.watch-player-logo').getAttribute('src'), '/tmdb-img/t/p/w500/portrait.png', 'portrait moves the optional anime logo into the player title');
  assert(!document.querySelector('.watch-player-title-group').classList.contains('has-logo'), 'text remains until the image actually loads');
  await act(async () => document.querySelector('.watch-player-logo').dispatchEvent(new dom.window.Event('load')));
  assert.ok(document.querySelector('.watch-player-title-group').classList.contains('has-logo'), 'a loaded logo replaces the visible text title');
  assert.ok(document.querySelector('.watch-player-title-group h1').classList.contains('watch-visually-hidden'), 'the text title remains accessible without appearing twice');
  await act(async () => document.querySelector('.watch-player-logo').dispatchEvent(new dom.window.Event('error')));
  assert.equal(document.querySelector('.watch-player-logo'), null, 'a broken logo is removed');
  assert(!document.querySelector('.watch-player-title-group').classList.contains('has-logo'), 'a broken logo restores the normal text title');
  assert(!document.querySelector('.watch-player-title-group h1').classList.contains('watch-visually-hidden'));
  assert.equal(document.querySelector('.watch-player-header-portrait .watch-title-logo'), null, 'the mobile taskbar no longer carries the anime logo');
  assert.equal(document.querySelector('.watch-player-header-portrait .watch-title-current'), null, 'the mobile taskbar drops the empty logo slot');
  console.log('PASS: dynamic logos, title-switch races, text fallback, curated art and portrait player-title behavior');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close(); dom.window.close();
}
process.exit(0);
