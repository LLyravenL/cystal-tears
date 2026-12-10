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
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
const pending = [];
const requests = [];
const imageAttempts = [];
const outcomes = new Map();
class FakeImage {
  set src(url) {
    imageAttempts.push(url);
    const action = outcomes.get(url) || 'load';
    if (action !== 'hold') queueMicrotask(() => action === 'fail' ? this.onerror?.() : this.onload?.());
  }
}
globalThis.Image = FakeImage;
class FakeXHR {
  open(method, url) { this.url = url; }
  setRequestHeader() {}
  send() {
    requests.push(this.url);
    if (this.url.startsWith('/tmdb-api/') || this.url.startsWith('/api/kitsu/banner?') || this.url === '/tenrai-api/anime/43/full') { pending.push(this); return; }
    let data = { data: {} };
    if (/\/characters$|\/relations$|\/recommendations$/.test(this.url)) data = { data: [] };
    queueMicrotask(() => this.respond(data));
  }
  respond(data) { this.status = 200; this.responseText = JSON.stringify(data); this.readyState = 4; this.onreadystatechange?.(); }
  abort() {}
}
globalThis.XMLHttpRequest = window.XMLHttpRequest = FakeXHR;
const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
let root;
const flush = async () => { await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); }); };
const resolveRequests = async (predicate, body) => {
  await act(async () => {
    for (const req of pending.filter(r => !r.resolved && predicate(r.url))) { req.resolved = true; req.respond(typeof body === 'function' ? body(req.url) : body); }
    await new Promise(resolve => setTimeout(resolve, 5));
  });
};
try {
  const { default: TitlePage } = await vite.ssrLoadModule('/src/TitlePage.jsx');
  const { HistoryThumb } = await vite.ssrLoadModule('/src/App.jsx');
  const { artProxy } = await vite.ssrLoadModule('/src/art.js');
  root = createRoot(document.querySelector('#root'));
  const anime = (id, name, extra = {}) => ({ id, idMal: id, title: { english: name, ...extra }, genres: [], studios: { nodes: [] } });
  const render = async (item, onWatch = () => {}) => { await act(async () => root.render(React.createElement(TitlePage, { anime: item, onBack() {}, onOpen() {}, onWatch, onSave() {} }))); await flush(); };
  const banner = () => document.querySelector('.simple-title').style.getPropertyValue('--title-banner');
  const kitsu = id => `https://media.kitsu.app/anime/${id}/cover_image.jpg`;
  const resolveKitsu = (id, url) => resolveRequests(u => u === `/api/kitsu/banner?malId=${id}`, { banner: url });
  const resolveTmdb = (name, results) => resolveRequests(u => u.startsWith('/tmdb-api/') && new URL(u, 'http://localhost').searchParams.get('query') === name, u => ({ results: u.includes('/search/tv?') ? results : [] }));
  const hit = (name, path) => ({ name, original_language: 'ja', genre_ids: [16], backdrop_path: path });
  await render(anime(1001, 'First title'));
  await resolveKitsu(1001, kitsu(1001));
  assert.equal(banner(), 'none', 'Kitsu waits for the TMDB lookup');
  await resolveTmdb('First title', [hit('Unrelated', '/wrong.jpg'), hit('First title', '/first.jpg')]);
  assert.match(banner(), /first\.jpg/);
  assert.match(document.querySelector('.simple-title-source').textContent, /Backdrop: TMDB\./);
  assert.equal(document.querySelector('.simple-title-source a').href, 'https://image.tmdb.org/t/p/w1280/first.jpg');
  assert(!imageAttempts.includes(kitsu(1001)), 'Kitsu does not preempt a working TMDB image');

  // When the TMDB route fails, try the mapped Kitsu direct address then its proxy.
  outcomes.set('/tmdb-img/t/p/w1280/fail.jpg', 'fail');
  outcomes.set(kitsu(1002), 'fail');
  await render(anime(1002, 'Second title'));
  assert.equal(banner(), 'none', 'navigation never shows the previous title backdrop');
  await resolveKitsu(1002, kitsu(1002));
  await resolveTmdb('Second title', [hit('Second title', '/fail.jpg')]);
  await flush();
  assert.match(banner(), /\/api\/art/);
  assert(imageAttempts.indexOf('/tmdb-img/t/p/w1280/fail.jpg') < imageAttempts.indexOf(kitsu(1002)));
  assert(imageAttempts.includes(artProxy(kitsu(1002))));
  assert.match(document.querySelector('.simple-title-source').textContent, /Backdrop: Kitsu\./);
  assert.equal(document.querySelector('.simple-title-source a').href, kitsu(1002));

  // A failed English search can match the original name instead; unrelated results are rejected.
  await render(anime(1003, 'English name', { romaji: 'Original name' }));
  await resolveKitsu(1003, kitsu(1003));
  await resolveTmdb('English name', [hit('Unrelated', '/wrong.jpg')]);
  assert.equal(banner(), 'none');
  assert(requests.some(u => u.includes('query=Original%20name')));
  await resolveTmdb('Original name', [hit('Original name', '/original.jpg')]);
  assert.match(banner(), /original\.jpg/);

  // Hourglass is an explicit exception even when a TMDB banner exists. The
  // sync dialog uses the exact same selected Catbox image.
  const hourglassProxy = '/api/hourglass-banner';
  const hourglassDirect = 'https://files.catbox.moe/uhsqvs.png';
  await render(anime(622, 'Hourglass test'));
  assert.match(banner(), /hourglass-banner/);
  await resolveKitsu(622, kitsu(622));
  await resolveTmdb('Hourglass test', [hit('Hourglass test', '/hourglass-tmdb.jpg')]);
  assert.match(banner(), /hourglass-banner/, 'the user-selected image beats TMDB and Kitsu');
  assert.match(document.querySelector('.simple-title-source').textContent, /Backdrop: Catbox\./);
  assert.equal(document.querySelector('.simple-title-source a').href, hourglassDirect);
  await act(async () => document.querySelector('.title-watch-edit').click());
  await flush();
  assert.equal(document.querySelector('.title-sync-hero-image').getAttribute('src'), hourglassProxy, 'the actual sync dialog uses the same image');
  await act(async () => document.querySelector('.title-sync-close').click());

  // Futari uses its own selected image on both title and sync surfaces.
  await render(anime(8765, 'Futari Gurashi'));
  assert.match(banner(), /futari-banner/);
  assert.equal(document.querySelector('.simple-title-source a').href, 'https://files.catbox.moe/592rlb.jpg');
  await act(async () => document.querySelector('.title-watch-edit').click());
  await flush();
  assert.equal(document.querySelector('.title-sync-hero-image').getAttribute('src'), '/api/futari-banner');
  await act(async () => document.querySelector('.title-sync-close').click());

  // If the proxy fails, try the Catbox original before TMDB or Kitsu.
  outcomes.set(hourglassProxy, 'fail');
  await render(anime(1009, 'Other title'));
  await render(anime(622, 'Hourglass proxy failure'));
  await resolveKitsu(622, kitsu(622));
  await resolveTmdb('Hourglass proxy failure', [hit('Hourglass proxy failure', '/hourglass-backup.jpg')]);
  assert.match(banner(), /files\.catbox\.moe/);
  assert.equal(document.querySelector('.simple-title-source a').href, hourglassDirect);

  // Both Catbox routes failing falls through to TMDB, then Kitsu normally.
  outcomes.set(hourglassDirect, 'fail');
  await render(anime(1010, 'Another title'));
  await render(anime(622, 'Hourglass both failures'));
  await resolveKitsu(622, kitsu(622));
  await resolveTmdb('Hourglass both failures', [hit('Hourglass both failures', '/hourglass-fallback.jpg')]);
  assert.match(banner(), /hourglass-fallback\.jpg/);
  assert.match(document.querySelector('.simple-title-source').textContent, /Backdrop: TMDB\./);
  // If TMDB has no match, the same failure path reaches mapped Kitsu.
  await render(anime(1012, 'Different title'));
  await render(anime(622, 'Hourglass Kitsu fallback'));
  await resolveKitsu(622, kitsu(622));
  await resolveTmdb('Hourglass Kitsu fallback', []);
  assert.match(banner(), /anime\/622\/cover_image/);
  assert.match(document.querySelector('.simple-title-source').textContent, /Backdrop: Kitsu\./);
  outcomes.delete(hourglassProxy);
  outcomes.delete(hourglassDirect);

  // AniList-only imports still get the exception, but a conflicting MAL ID does not.
  await render({ id: 622, idAniList: 622, title: { english: 'AniList Hourglass' }, genres: [], studios: { nodes: [] } });
  assert.match(banner(), /hourglass-banner/);
  await render({ ...anime(437, 'Conflicting title'), idAniList: 622 });
  assert.doesNotMatch(banner(), /hourglass-banner|catbox/);

  // The title page already resolves Kitsu art in parallel with its banner search.
  // Opening sync before TMDB settles must reuse that result immediately.
  await render(anime(1013, 'Kitsu ready first'));
  await resolveKitsu(1013, kitsu(1013));
  assert.equal(banner(), 'none', 'title-page backdrop remains pending while TMDB resolves');
  await act(async () => document.querySelector('.title-watch-edit').click());
  await flush();
  assert.equal(document.querySelector('.title-sync-hero-image').getAttribute('src'), kitsu(1013), 'sync immediately uses the already-resolved Kitsu artwork');
  await act(async () => document.querySelector('.title-sync-close').click());

  // Kitsu's generic placeholder is not used as a title backdrop.
  await render(anime(1011, 'No art'));
  await resolveKitsu(1011, '/art/kitsu-default-cover.webp');
  await resolveTmdb('No art', []);
  assert.equal(banner(), 'none');

  // Exhausted real URLs return to the gradient, not a generic or unrelated image.
  outcomes.set('/tmdb-img/t/p/w1280/broken.jpg', 'fail');
  outcomes.set(kitsu(1006), 'fail');
  outcomes.set(artProxy(kitsu(1006)), 'fail');
  await render(anime(1006, 'Broken images'));
  await resolveKitsu(1006, kitsu(1006));
  await resolveTmdb('Broken images', [hit('Broken images', '/broken.jpg')]);
  await flush();
  assert.equal(banner(), 'none', 'all failures leave the gradient');
  assert.doesNotMatch(document.querySelector('.simple-title-source').textContent, /Backdrop:/);

  // A new provider list must restart at TMDB after the previous list exhausted.
  await render(anime(1007, 'Late Kitsu'));
  await resolveTmdb('Late Kitsu', [hit('Late Kitsu', '/late.jpg')]);
  assert.match(banner(), /late\.jpg/);
  await resolveKitsu(1007, kitsu(1007));
  assert.match(banner(), /late\.jpg/);

  // A stalled TMDB image eventually gives Kitsu its turn.
  outcomes.set('/tmdb-img/t/p/w1280/stalled.jpg', 'hold');
  await render(anime(1008, 'Stalled image'));
  await resolveKitsu(1008, kitsu(1008));
  await resolveTmdb('Stalled image', [hit('Stalled image', '/stalled.jpg')]);
  assert.match(banner(), /stalled\.jpg/);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 4100)); });
  assert.match(banner(), /1008/);

  // Both Ah! My Goddess adaptations share the same Japanese original title.
  const goddess = { ...anime(9901, 'Ah! My Goddess', { native: 'ああっ女神さまっ' }), format: 'OVA', seasonYear: 1993 };
  await render(goddess);
  await resolveKitsu(9901, kitsu(9901));
  const goddessResults = [
    { ...hit('Ah! My Goddess', '/goddess-2005.jpg'), id: 912, original_name: 'ああっ女神さまっ', first_air_date: '2005-01-06' },
    { ...hit('Oh! My Goddess', '/goddess-1993.jpg'), id: 29117, original_name: 'ああっ女神さまっ', first_air_date: '1993-02-21' },
  ];
  await resolveRequests(u => u.startsWith('/tmdb-api/') && ['Ah! My Goddess', 'ああっ女神さまっ'].includes(new URL(u, 'http://localhost').searchParams.get('query')), u => ({ results: u.includes('/search/tv?') ? goddessResults : [] }));
  assert.match(banner(), /goddess-1993\.jpg/);
  assert(!imageAttempts.includes('/tmdb-img/t/p/w1280/goddess-2005.jpg'));

  // Realistic title collision: wait for the film's details before searching,
  // rather than accepting a similarly named TV adaptation with incomplete data.
  await render(anime(43, 'Ghost in the Shell'));
  await resolveKitsu(43, kitsu(43));
  assert.equal(banner(), 'none');
  assert(!requests.some(u => u.includes('query=Ghost%20in%20the%20Shell')), 'wait for the movie identity');
  await resolveRequests(u => u === '/tenrai-api/anime/43/full', { data: { mal_id: 43, title: 'Ghost in the Shell', title_english: 'Ghost in the Shell', title_japanese: 'Ghost in the Shell', type: 'Movie', year: 1995 } });
  await resolveRequests(u => u.startsWith('/tmdb-api/') && new URL(u, 'http://localhost').searchParams.get('query') === 'Ghost in the Shell', u => ({ results: u.includes('/search/tv?')
    ? [{ ...hit('Ghost in the Shell', '/ghost-tv.jpg'), id: 5, first_air_date: '2026-04-01' }]
    : [{ id: 9323, title: 'Ghost in the Shell', original_language: 'ja', genre_ids: [16], release_date: '1995-11-18', backdrop_path: '/ghost-film.jpg' }] }));
  assert.match(banner(), /ghost-film\.jpg/, 'the 1995 film wins');
  assert.match(document.querySelector('.simple-title-source').textContent, /Backdrop: TMDB\./);
  assert(!imageAttempts.includes('/tmdb-img/t/p/w1280/ghost-tv.jpg'), 'never draw the wrong adaptation');

  // Late responses from the prior title must never change the current one.
  await render(anime(1004, 'Slow old title'));
  await render(anime(1005, 'New title'));
  await resolveKitsu(1005, kitsu(1005));
  await resolveTmdb('New title', []);
  assert.match(banner(), /1005/);
  await resolveKitsu(1004, kitsu(1004));
  await resolveTmdb('Slow old title', [hit('Slow old title', '/old.jpg')]);
  assert.match(banner(), /1005/);
  // The exact image the user saw must travel with Kiko into the player.
  let watched;
  await render({ ...anime(2075, 'Kiko-chan Smile'), idAniList: 2075, format: 'TV', seasonYear: 1996 }, (item) => { watched = item; });
  await resolveKitsu(2075, kitsu(2075));
  await resolveTmdb('Kiko-chan Smile', [hit('Kiko-chan Smile', '/kiko.jpg')]);
  assert.match(banner(), /kiko\.jpg/);
  await act(async () => document.querySelector('.title-watch-button').click());
  assert.equal(watched.titlePageBackdrop, '/tmdb-img/t/p/w1280/kiko.jpg');
  // Initial D uses exactly the same title search as the Continue Watching card,
  // not an unrelated or separately curated season still.
  const historyHost = document.createElement('div');
  document.body.appendChild(historyHost);
  const historyRoot = createRoot(historyHost);
  for (const [id, name] of [[185, 'Initial D First Stage'], [186, 'Initial D Second Stage'], [187, 'Initial D Third Stage'], [18, 'Initial D Fourth Stage'], [15059, 'Initial D Fifth Stage'], [22507, 'Initial D Final Stage'], [822, 'Initial D Extra Stage'], [821, 'Initial D Battle Stage'], [3931, 'Initial D Battle Stage 2'], [47410, 'Initial D Battle Stage 3']]) {
    const item = { ...anime(id, name), format: 'TV', seasonYear: 1998, coverImage: { large: 'https://s4.anilist.co/cover/initial.jpg' } };
    await render(item);
    await resolveKitsu(id, kitsu(id));
    await resolveTmdb(name, [hit(name, `/history-${id}.jpg`)]);
    await act(async () => historyRoot.render(React.createElement(HistoryThumb, { anime: item })));
    await flush();
    const historyImage = historyHost.querySelector('img').getAttribute('src');
    assert.equal(historyImage, `/tmdb-img/t/p/w1280/history-${id}.jpg`);
    assert(banner().includes(historyImage), `title and history agree for ${name}`);
  }
  const coverOnly = { ...anime(5228, 'Initial D Extra Stage 2'), format: 'TV', seasonYear: 2008, coverImage: { large: 'https://s4.anilist.co/cover/initial.jpg' } };
  await render(coverOnly);
  await resolveKitsu(5228, kitsu(5228));
  await resolveTmdb('Initial D Extra Stage 2', []);
  await act(async () => historyRoot.render(React.createElement(HistoryThumb, { anime: coverOnly })));
  await flush();
  assert(banner().includes(historyHost.querySelector('img').getAttribute('src')), 'same cover when history has no TMDB banner');
  await act(async () => historyRoot.unmount());
  historyHost.remove();
  // Normal (non-special) titles carry the exact visible banner into the player too.
  let normalWatched;
  await render({ ...anime(12345, 'Ordinary Show'), format: 'TV', seasonYear: 2001 }, item => { normalWatched = item; });
  await resolveKitsu(12345, kitsu(12345));
  await resolveTmdb('Ordinary Show', [hit('Ordinary Show', '/ordinary.jpg')]);
  await act(async () => document.querySelector('.title-watch-button').click());
  assert.equal(normalWatched.titlePageBackdrop, '/tmdb-img/t/p/w1280/ordinary.jpg');
  // The identified DVD specials use the Flights of Fancy banner, even without a search match.
  await render({ ...anime(2198, 'Flights of Fancy Specials'), format: 'SPECIAL', seasonYear: 2007 });
  await resolveKitsu(2198, '');
  await resolveTmdb('Flights of Fancy Specials', []);
  assert.match(banner(), /25f4O29zAPMQrhEdu1pz8VlDaBZ/);
  console.log('Title backdrop UI: provider order, failures, alternate names, placeholders and navigation passed');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close(); dom.window.close();
}
