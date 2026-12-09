import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
for (const key of ['window', 'document', 'localStorage', 'sessionStorage', 'location', 'history', 'Event', 'CustomEvent']) globalThis[key] = dom.window[key];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const kitsu = [];
class FakeXHR {
  open(method, url) { this.url = url; }
  setRequestHeader() {}
  send() {
    if (this.url.startsWith('/api/kitsu/banner?')) { kitsu.push(this); return; }
    queueMicrotask(() => this.respond({ data: null }));
  }
  respond(data) { this.status = 200; this.responseText = JSON.stringify(data); this.readyState = 4; this.onreadystatechange?.(); }
  abort() {}
}
globalThis.XMLHttpRequest = window.XMLHttpRequest = FakeXHR;
globalThis.fetch = async url => {
  const mixed = String(url).includes('/api/episodes/5001?');
  return new Response(JSON.stringify({ items: mixed ? [{ number: 1, title: 'First', thumbnail: 'https://static.tvmaze.com/ep1.jpg' }] : [], sources: [] }), { headers: { 'content-type': 'application/json' } });
};
const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
let root;
try {
  const { WatchPage, EpisodeThumbnail } = await vite.ssrLoadModule('/src/App.jsx');
  root = createRoot(document.querySelector('#root'));
  const base = { title: { english: 'Test show' }, format: 'TV', seasonYear: 2006, episodes: 2, status: 'FINISHED' };
  const render = async anime => act(async () => {
    root.render(React.createElement(WatchPage, { anime, episode: 1, onEpisode() {}, variant: 'sub', provider: 'mclaren', onVariant() {}, onProvider() {}, onSave() {}, onBack() {}, onWatch() {}, onLoaded() {}, onHostParty() {} }));
    await new Promise(r => setTimeout(r, 25));
  });
  const image = n => document.querySelectorAll('.episode-cover')[n - 1]?.querySelector('img');
  const src = n => image(n)?.getAttribute('src');
  const fail = async n => act(async () => image(n).dispatchEvent(new dom.window.Event('error')));
  const mixed = { ...base, id: 5001, idMal: 5001, idAniList: 5001, titlePageBackdrop: '/tmdb-img/test-banner.jpg' };
  await render(mixed);
  assert.equal(document.querySelector('.watch-header-art img')?.getAttribute('src'), mixed.titlePageBackdrop, 'header uses the current title banner');
  assert.equal(document.querySelector('.watch-title-logo'), null, 'unknown title keeps text instead of an unrelated logo');
  assert.match(src(1), /^\/api\/episode-image\/5001\/1\?/);
  assert.equal(src(2), mixed.titlePageBackdrop, 'only the missing episode gets the exact title banner');
  await fail(1); // proxied still -> original still
  assert.equal(src(1), 'https://static.tvmaze.com/ep1.jpg');
  await fail(1); // original still -> title banner
  assert.equal(src(1), mixed.titlePageBackdrop, 'broken episode images fall back to title banner');
  await fail(1);
  assert(document.querySelectorAll('.episode-image-placeholder').length === 1, 'broken banner leaves a placeholder');

  const empty = { ...base, id: 5002, idMal: 5002, idAniList: 5002 };
  await render(empty);
  assert.equal(src(1), undefined, 'do not reuse prior title while fallback is loading');
  await act(async () => { kitsu.find(x => x.url.includes('malId=5002')).respond({ banner: 'https://media.kitsu.app/anime/5/cover_image/banner.jpg' }); await new Promise(r => setTimeout(r, 20)); });
  assert.equal(src(1), 'https://media.kitsu.app/anime/5/cover_image/banner.jpg');
  assert.equal(src(2), src(1), 'no episode images: every card uses title banner');
  await fail(2);
  assert.match(src(2), /^\/api\/art\?/);
  await fail(2);
  assert(document.querySelectorAll('.episode-image-placeholder').length === 1);

  // A response belonging to a prior title cannot replace the current fallback.
  await render({ ...base, id: 5003, idMal: 5003, idAniList: 5003 });
  const stale = kitsu.find(x => x.url.includes('malId=5003'));
  await render({ ...base, id: 5004, idMal: 5004, idAniList: 5004 });
  await act(async () => { kitsu.find(x => x.url.includes('malId=5004')).respond({ banner: 'https://media.kitsu.app/anime/4/cover_image/new.jpg' }); await new Promise(r => setTimeout(r, 20)); });
  await act(async () => { stale.respond({ banner: 'https://media.kitsu.app/anime/3/cover_image/old.jpg' }); await new Promise(r => setTimeout(r, 20)); });
  assert.match(src(1), /new\.jpg/);
  assert.match(document.querySelector('.watch-header-art img').getAttribute('src'), /new\.jpg/, 'late response cannot overwrite current header art');

  // Match a wordmark by MAL identity, even when the selected record has a different AniList id.
  const air = { ...base, id: 101, idMal: 101, idAniList: 101, title: { english: 'Air' }, titlePageBackdrop: '/custom-air.jpg' };
  await render(air);
  assert.equal(document.querySelector('.watch-title-logo')?.getAttribute('src'), '/featured/logos/101.webp');
  assert.equal(document.querySelector('.watch-header-art img')?.getAttribute('src'), '/custom-air.jpg');
  await act(async () => document.querySelector('.watch-header-art img').dispatchEvent(new dom.window.Event('error')));
  assert.equal(document.querySelector('.watch-header-art img')?.getAttribute('src'), '/featured/crisp/101-banner.webp', 'broken title art falls back to the matching featured banner');
  await act(async () => document.querySelector('.watch-title-logo').dispatchEvent(new dom.window.Event('load')));
  assert.ok(document.querySelector('.watch-title-current h1').classList.contains('watch-title-has-logo'));
  await act(async () => document.querySelector('.watch-title-logo').dispatchEvent(new dom.window.Event('error')));
  assert.equal(document.querySelector('.watch-title-logo'), null, 'failed logo restores the text heading');
  assert.ok(!document.querySelector('.watch-title-current h1').classList.contains('watch-title-has-logo'));
  await render({ ...base, id: 59619, idMal: 59619, idAniList: 180425, titlePageBackdrop: '/rain.jpg' });
  assert.equal(document.querySelector('.watch-title-logo')?.getAttribute('src'), '/featured/logos/180425.webp', 'different MAL and AniList ids resolve to the correct wordmark');
  await render({ ...base, id: 5004, idMal: 5004, idAniList: 5004, titlePageBackdrop: '/other.jpg' });
  assert.equal(document.querySelector('.watch-title-logo'), null, 'logo from a previous title is not reused');
  assert.equal(document.querySelector('.watch-header-art img')?.getAttribute('src'), '/other.jpg');

  // The special also gets its curated season banner on direct/resume entry.
  await render({ ...base, id: 2198, idMal: 2198, idAniList: 2198, format: 'SPECIAL' });
  await act(async () => { kitsu.find(x => x.url.includes('malId=2198')).respond({ banner: '' }); await new Promise(r => setTimeout(r, 20)); });
  await fail(1); await fail(1);
  assert.equal(src(1), '/tmdb-img/t/p/w1280/25f4O29zAPMQrhEdu1pz8VlDaBZ.jpg');

  // The verified specials use their own stills; failed stills use their season banner.
  await act(async () => root.unmount());
  root = createRoot(document.querySelector('#root'));
  const specials = { ...base, id: 2198, idMal: 2198, idAniList: 2198, title: { english: 'Ah! My Goddess: Flights of Fancy Specials' }, format: 'SPECIAL', titlePageBackdrop: '/tmdb-img/t/p/w1280/25f4O29zAPMQrhEdu1pz8VlDaBZ.jpg' };
  await render(specials);
  assert.match(decodeURIComponent(src(1)), /h17bbH39BA8lLbvaOg39AYkmnhG/);
  assert.match(decodeURIComponent(src(2)), /iEqyYpACz1bQiOsPQJ8mfpvzH4k/);
  assert.match(document.querySelectorAll('.episode-art-info strong')[0].textContent, /Everyone Has a Destiny/);
  await fail(1); await fail(1);
  assert.equal(src(1), specials.titlePageBackdrop);

  // Catbox banner stays the first choice in the screening header, too.
  await render({ ...base, id: 622, idMal: 622, idAniList: 622 });
  await act(async () => { kitsu.find(x => x.url.includes('malId=622')).respond({ banner: '' }); await new Promise(r => setTimeout(r, 20)); });
  assert.equal(document.querySelector('.watch-header-art img')?.getAttribute('src'), '/api/hourglass-banner');
  await act(async () => document.querySelector('.watch-header-art img').dispatchEvent(new dom.window.Event('error')));
  assert.equal(document.querySelector('.watch-header-art img')?.getAttribute('src'), 'https://files.catbox.moe/uhsqvs.png');

  // Catbox remains first even when normal artwork and a title fallback exist.
  await act(async () => root.render(React.createElement(EpisodeThumbnail, { animeId: 622, malId: 622, aniListId: 622, number: 1, entry: { thumbnail: 'https://static.tvmaze.com/other.jpg' }, fallback: ['/tmdb-img/other.jpg'] })));
  assert.equal(document.querySelector('img').getAttribute('src'), '/api/hourglass-banner');
  console.log('Episode banner fallback UI: mixed, missing and broken stills, Kitsu, verified specials, and Catbox passed');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close(); dom.window.close();
}
