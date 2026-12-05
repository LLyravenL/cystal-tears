import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
for (const key of ['window', 'document', 'localStorage', 'sessionStorage', 'location', 'history', 'Event', 'CustomEvent']) globalThis[key] = dom.window[key];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
let root;
try {
  const { EpisodeThumbnail } = await vite.ssrLoadModule('/src/App.jsx');
  const { HOURGLASS_BANNER_ORIGINAL } = await vite.ssrLoadModule('/src/title-banners.js');
  root = createRoot(document.querySelector('#root'));
  const render = async (key, props) => act(async () => root.render(React.createElement(EpisodeThumbnail, { key, ...props })));
  const current = () => document.querySelector('img')?.getAttribute('src');
  const fail = () => act(async () => document.querySelector('img').dispatchEvent(new dom.window.Event('error')));
  const props = { animeId: 622, malId: 622, aniListId: 622, number: 1, entry: { thumbnail: 'https://example.test/episode.jpg' }, fallback: '/tmdb-img/backup.jpg' };

  await render('first', props);
  assert.equal(current(), '/api/hourglass-banner');
  await fail();
  assert.equal(current(), HOURGLASS_BANNER_ORIGINAL, 'retry the exact Catbox image');
  await fail();
  assert.equal(current(), '/api/episode-image/622/1?src=https%3A%2F%2Fexample.test%2Fepisode.jpg', 'normal episode art is still a fallback');
  await fail();
  assert.equal(current(), props.entry.thumbnail);
  await fail();
  assert.equal(current(), props.fallback);
  await fail();
  assert(document.querySelector('.episode-image-placeholder'));

  await render('futari', { ...props, animeId: 8765, malId: 8765, aniListId: 8765, number: 36 });
  assert.equal(current(), '/api/futari-banner');
  await fail();
  assert.equal(current(), 'https://files.catbox.moe/592rlb.jpg');

  await render('second', { ...props, number: 2 });
  assert.equal(current(), '/api/hourglass-banner', 'each episode has the selected image');
  await render('anilist-only', { ...props, malId: 0 });
  assert.equal(current(), '/api/hourglass-banner', 'AniList-only Hourglass is recognized');
  await render('different', { ...props, malId: 437 });
  assert.match(current(), /^\/api\/episode-image\//, 'a conflicting MAL identity never borrows the exception');
  console.log('Hourglass episode thumbnails: rendered exception and all failure fallbacks passed');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close(); dom.window.close();
}
