import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
for (const key of ['window', 'document', 'localStorage', 'sessionStorage', 'location', 'history', 'Event', 'CustomEvent', 'XMLHttpRequest']) globalThis[key] = dom.window[key];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.fetch = async () => { throw Error('offline test'); };
const pendingKitsu = [];
class FakeXHR {
  open(method, url) { this.url = url; }
  setRequestHeader() {}
  send() {
    if (this.url.startsWith('/api/kitsu/banner?')) { pendingKitsu.push(this); return; }
    queueMicrotask(() => this.respond({ data: {} }));
  }
  respond(data) { this.status = 200; this.responseText = JSON.stringify(data); this.readyState = 4; this.onreadystatechange?.(); }
  abort() {}
}
globalThis.XMLHttpRequest = window.XMLHttpRequest = FakeXHR;
const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
let root;
try {
  const { WatchPage, RoomAnimePlayer } = await vite.ssrLoadModule('/src/App.jsx');
  root = createRoot(document.querySelector('#root'));
  const anime = { id: 2075, idMal: 2075, idAniList: 2075, title: { romaji: 'Kiko-chan Smile' }, episodes: 51, status: 'FINISHED', titlePageBackdrop: 'https://media.kitsu.app/kiko/banner.jpg' };
  let selected = 1;
  const render = async () => act(async () => root.render(React.createElement(WatchPage, { anime, episode: selected, onEpisode: n => { selected = n; }, variant: 'sub', provider: 'mclaren', onVariant() {}, onProvider() {}, onSave() {}, onBack() {}, onWatch() {}, onLoaded() {}, onHostParty() {} })));
  const click = async el => act(async () => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));
  const buttons = () => [...document.querySelectorAll('.episode-art-card')];
  const banner = () => [...document.querySelectorAll('.episode-cover img')].map(img => img.getAttribute('src'));
  await render();
  assert.equal(buttons().length, 24);
  assert(banner().every(src => src === anime.titlePageBackdrop));
  assert.equal(banner().length, 24);
  assert.match(document.querySelector('.player-frame iframe').getAttribute('src'), /8bzH2st5ilA\?autoplay=0/);
  assert.deepEqual([...document.querySelector('[aria-label="Episode range"]').options].map(x => x.textContent), ['1–24', '25–48', '49–51']);
  await click(document.querySelector('[aria-label="Next episode group"]'));
  assert.equal(buttons().length, 24);
  await click(document.querySelector('[aria-label="Select episode 47"]'));
  assert.equal(selected, 47);
  await render();
  assert.match(document.querySelector('.player-frame iframe').getAttribute('src'), /5N6LKvTawwY\?autoplay=0/);
  assert.match(document.querySelector('[role="note"]').textContent, /03:07.*03:17/);
  assert(banner().every(src => src === anime.titlePageBackdrop));
  await click(document.querySelector('[aria-label="Next episode group"]'));
  assert.equal(buttons().length, 3);
  await click(document.querySelector('[aria-label="Select episode 51"]'));
  await render();
  assert.match(document.querySelector('.player-frame iframe').getAttribute('src'), /UYy2Nmy3U8E/);
  assert([...document.querySelectorAll('.playback-controls button')].find(b => b.textContent.includes('Next')).disabled);
  assert(document.querySelector('[aria-label="Next episode group"]').disabled);
  await click([...document.querySelectorAll('.playback-controls button')].find(b => b.textContent.includes('Previous')));
  assert.equal(selected, 50);
  const img = document.querySelector('.episode-cover img');
  await act(async () => img.dispatchEvent(new dom.window.Event('error')));
  const retried = document.querySelector('.episode-cover img');
  assert.match(retried.getAttribute('src'), /^\/api\/art/);
  await act(async () => retried.dispatchEvent(new dom.window.Event('error')));
  assert(document.querySelector('.episode-image-placeholder'), 'broken banner falls back to placeholder, not an episode still');
  // Direct/resume navigation resolves title-specific Kitsu artwork if TMDB has no match.
  await act(async () => root.unmount());
  root = createRoot(document.querySelector('#root'));
  const direct = { ...anime, titlePageBackdrop: undefined };
  await act(async () => root.render(React.createElement(WatchPage, { anime: direct, episode: 1, onEpisode() {}, variant: 'sub', provider: 'mclaren', onVariant() {}, onProvider() {}, onSave() {}, onBack() {}, onWatch() {}, onLoaded() {}, onHostParty() {} })));
  assert.equal(banner().length, 0, 'no unrelated artwork while loading');
  await act(async () => { pendingKitsu.at(-1).respond({ banner: 'https://media.kitsu.app/kiko/direct.jpg' }); await new Promise(r => setTimeout(r, 10)); });
  assert.equal(banner().length, 24);
  assert(banner().every(src => src === 'https://media.kitsu.app/kiko/direct.jpg'));
  // A late Kitsu response for a previous identity must not leak into another title.
  await act(async () => root.unmount());
  root = createRoot(document.querySelector('#root'));
  await act(async () => root.render(React.createElement(WatchPage, { anime: { ...direct, title: { romaji: 'Another Kiko lookup' } }, episode: 1, onEpisode() {}, variant: 'sub', provider: 'mclaren', onLoaded() {} })));
  const oldRequest = pendingKitsu.at(-1);
  await act(async () => root.render(React.createElement(WatchPage, { anime: { id: 9999, idMal: 9999, title: { romaji: 'Different anime' }, episodes: 1 }, episode: 1, onEpisode() {}, variant: 'sub', provider: 'mclaren', onLoaded() {} })));
  await act(async () => { oldRequest.respond({ banner: 'https://media.kitsu.app/kiko/old.jpg' }); await new Promise(r => setTimeout(r, 10)); });
  assert(!banner().some(src => src.includes('/kiko/old.jpg')));
  await act(async () => root.render(React.createElement(RoomAnimePlayer, { selection: { animeId: 2075, episode: 47, variant: 'sub', provider: 'mclaren', title: 'Kiko' } })));
  assert.match(document.querySelector('iframe').getAttribute('src'), /5N6LKvTawwY\?autoplay=0/);
  console.log('Kiko episode UI: pagination, selection, playback, warning, title banner and boundaries passed');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close(); dom.window.close();
}
