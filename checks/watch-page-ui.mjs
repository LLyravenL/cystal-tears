import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
for (const key of ['window', 'document', 'localStorage', 'sessionStorage', 'location', 'history', 'Event', 'CustomEvent']) globalThis[key] = dom.window[key];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
class FakeXHR {
  open(method, url) { this.url = url; }
  setRequestHeader() {}
  send() { queueMicrotask(() => { this.status = 200; const data = this.url.includes('/anime/9921/full') ? { mal_id: 9921, title: 'Test show', episodes: 2, status: 'Finished Airing' } : []; this.responseText = JSON.stringify({ data }); this.readyState = 4; this.onreadystatechange?.(); }); }
  abort() {}
}
globalThis.XMLHttpRequest = window.XMLHttpRequest = FakeXHR;
globalThis.fetch = async () => new Response(JSON.stringify({ items: [], sources: [] }), { headers: { 'content-type': 'application/json' } });
const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
let root;
try {
  const { WatchPage } = await vite.ssrLoadModule('/src/App.jsx');
  const { progressFromMessage, readWatchProgress } = await vite.ssrLoadModule('/src/watch-progress.js');
  root = createRoot(document.getElementById('root'));
  const anime = { id: 9921, idMal: 9921, idAniList: 9921, title: { english: 'Test show' }, episodes: 2, status: 'FINISHED', genres: ['Drama'], description: 'A story.' };
  let episode = 1, provider = 'mclaren', variant = 'sub', back = 0, party = 0, saved = 0;
  const render = () => act(async () => root.render(React.createElement(WatchPage, { anime, episode, provider, variant, onEpisode: n => { episode = n; }, onProvider: p => { provider = p; }, onVariant: v => { variant = v; }, onBack: () => back++, onHostParty: () => party++, onSave: () => saved++, onWatch() {}, onLoaded() {} })));
  const click = el => act(async () => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
  await render();
  assert.match(document.querySelector('.watch-title-current').textContent, /Episode 1 \/ 2Test show/);
  assert.equal(document.querySelectorAll('.watch-title-back').length, 1);
  assert.equal(document.querySelectorAll('.episode-cover-play, .episode-selected-check').length, 0);
  assert.ok(document.querySelector('.watch-player-backdrop'), 'landscape preserves the cover backdrop');
  assert.ok(document.querySelector('.server-folder-trigger .folder-icon'), 'server selector retains its folder icon');
  assert.ok(document.querySelector('.server-folder-trigger small'), 'current server remains visible');
  assert.ok([...document.querySelectorAll('.watch-details .detail-actions a')].every(a => !a.querySelector('svg')), 'title links have no decorative arrows');
  assert.equal(document.querySelectorAll('.watch-episode-progress').length, 2);
  assert.match(document.querySelector('#watch-episode-progress-1').textContent, /unavailable/);
  assert.equal(document.querySelector('.episode-art-card').getAttribute('aria-pressed'), 'true');
  assert.equal(document.querySelector('.episode-panel .tabs button').getAttribute('aria-pressed'), 'true');
  await click(document.querySelector('.watch-title-back')); assert.equal(back, 1);
  await click(document.querySelector('[aria-label="Host a watch party"]')); assert.equal(party, 1);
  await click(document.querySelector('.detail-actions .primary')); assert.equal(saved, 1);
  const iframe = document.querySelector('.player-frame iframe');
  const data = { source: 'aniembed', version: 1, name: 'progress', data: { currentTime: 50, duration: 200 } };
  const send = (origin, source, payload = data) => act(async () => window.dispatchEvent(new window.MessageEvent('message', { origin, source, data: payload })));
  await send('https://wrong.example', iframe.contentWindow);
  await send('https://aniembed.se', window);
  assert.match(document.querySelector('#watch-episode-progress-1').textContent, /unavailable/, 'untrusted messages cannot set progress');
  await send('https://aniembed.se', iframe.contentWindow);
  assert.match(document.querySelector('#watch-episode-progress-1').textContent, /25 percent/);
  assert.equal(document.querySelector('.watch-episode-progress i').style.width, '25%');
  assert.equal(readWatchProgress(9921, localStorage)['1'], .25, 'real progress persists on this device');
  assert.deepEqual(readWatchProgress(9921, { getItem() { throw new Error('blocked'); } }), {}, 'blocked storage is optional');
  assert.deepEqual(readWatchProgress(9921, { getItem() { return '{broken'; } }), {}, 'corrupt storage is ignored');
  assert.equal(progressFromMessage({ origin: 'https://aniembed.se', source: iframe.contentWindow, data: { ...data, data: { time: 50 } } }, iframe, 'https://aniembed.se'), null, 'duration must be known');
  await click(document.querySelector('.server-folder-trigger'));
  const server = document.querySelector('[role="radio"][aria-checked="false"]');
  assert.ok(server, 'server selector exposes existing server choices');
  await click(server);
  assert.notEqual(provider, 'mclaren');
  await render();
  assert.equal(document.querySelector('.server-folder-trigger').getAttribute('aria-expanded'), 'false');
  const newFrame = document.querySelector('.player-frame iframe');
  await send('https://aniembed.se', newFrame.contentWindow, { ...data, data: { currentTime: 180, duration: 200 } });
  assert.match(document.querySelector('#watch-episode-progress-1').textContent, /25 percent/, 'unsupported providers do not update progress');
  await click(document.querySelectorAll('.episode-panel .tabs button')[1]);
  assert.ok(document.querySelector('.detail-list'), 'details tab remains available');
  await click(document.querySelectorAll('.episode-panel .tabs button')[2]);
  assert.ok(document.querySelector('.mini-list, .episode-panel .muted'), 'similar tab remains available');
  await click(document.querySelectorAll('.episode-panel .tabs button')[0]);
  await click(document.querySelector('[aria-label="Select episode 2"]'));
  assert.equal(episode, 2);
  await render();
  assert.match(document.querySelector('.watch-title-current').textContent, /Episode 2 \/ 2Test show/);
  assert.match(document.querySelector('#watch-episode-progress-2').textContent, /unavailable/, 'opening an episode does not invent progress');
  await act(async () => root.unmount());
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  root = createRoot(document.getElementById('root'));
  episode = 1; provider = 'mclaren';
  await render();
  assert.ok(document.querySelector('.watch-portrait-back'), 'portrait retains its previous watch layout');
  assert.equal(document.querySelectorAll('.episode-cover-play').length, 2, 'portrait episode artwork is unchanged');
  assert.equal(document.querySelectorAll('.watch-episode-progress').length, 2, 'portrait also has progress bars');
  assert.match(document.querySelector('#watch-episode-progress-1').textContent, /25 percent/, 'progress carries across orientations');
  assert.match(document.querySelector('#watch-episode-progress-2').textContent, /unavailable/);
  const portraitFrame = document.querySelector('.player-frame iframe');
  await send('https://aniembed.se', portraitFrame.contentWindow, { ...data, data: { currentTime: 100, duration: 200 } });
  assert.match(document.querySelector('#watch-episode-progress-1').textContent, /50 percent/, 'portrait receives trusted player progress');
  assert.equal(document.querySelector('.watch-episode-progress i').style.width, '50%');
  assert.equal(document.querySelector('.episode-art-card').getAttribute('aria-describedby'), 'watch-episode-progress-1');
  console.log('PASS: landscape and portrait watch controls, folder, backdrop, episode selection and trusted progress');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close(); dom.window.close();
}
process.exit(0);
