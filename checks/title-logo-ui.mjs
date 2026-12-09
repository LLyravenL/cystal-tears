import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const css = readFileSync(new URL('../src/title-logo.css', import.meta.url), 'utf8');
assert.match(css, /\.simple-title \.simple-title-name\s*\{[^}]*margin-right:\s*auto;[^}]*text-align:\s*left/s, 'desktop keeps the readable title on the left');
assert.match(css, /\.simple-title \.simple-title-heading\s*\{[^}]*justify-content:\s*space-between/s, 'desktop separates the logo and readable title');
assert.match(css, /@media \(max-width:\s*760px\)[\s\S]*?\.simple-title \.simple-title-logo-mobile\s*\{[^}]*width:\s*min\(42vw, 150px\);[^}]*margin:\s*0 auto 12px/s, 'mobile keeps the separate logo small and centred');
assert.doesNotMatch(css, /simple-title-name\s*\{[^}]*position:\s*absolute/s, 'the readable title is never visually removed');
const responsive = readFileSync(new URL('../src/title-responsive.css', import.meta.url), 'utf8');
assert.match(responsive, /\.simple-title \.simple-title-layout\s*\{[^}]*margin:\s*132px 0 0/s, 'mobile content starts lower in the unchanged banner');
assert.match(responsive, /\.simple-title \.simple-title-aside dl > \.simple-title-extra-fact\s*\{[^}]*display:\s*none/s, 'mobile hides secondary facts by default');
assert.match(responsive, /\.simple-title \.simple-title-more-details\s*\{[^}]*display:\s*block/s, 'mobile reveals the More details disclosure');

process.env.VITE_TMDB_API_KEY = 'test-key';
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
for (const key of ['window', 'document', 'localStorage', 'sessionStorage', 'location', 'history', 'Event', 'CustomEvent']) globalThis[key] = dom.window[key];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
class FakeImage {
  set src(url) { queueMicrotask(() => this.onload?.()); }
}
globalThis.Image = FakeImage;
const held = [];
const requests = [];
const titles = { 9001: 'First title', 9002: 'No logo' };
const tmdbIds = { 'First title': 901, 'No logo': 902 };
class FakeXHR {
  open(method, url) { this.url = url; }
  setRequestHeader() {}
  send() {
    requests.push(this.url);
    const url = new URL(this.url, 'http://localhost');
    if (url.pathname.startsWith('/tmdb-api/search/')) {
      const name = url.searchParams.get('query');
      const id = tmdbIds[name];
      const item = id ? { id, name, original_language: 'ja', first_air_date: '2005-01-01', genre_ids: [16] } : null;
      queueMicrotask(() => this.respond({ results: url.pathname.endsWith('/tv') && item ? [item] : [] }));
    } else if (/\/tmdb-api\/tv\/\d+\/images$/.test(url.pathname)) {
      held.push(this);
    } else if (/\/tenrai-api\/anime\/\d+\/full$/.test(url.pathname)) {
      const id = Number(url.pathname.match(/\d+/)[0]);
      const name = titles[id] || 'Air';
      queueMicrotask(() => this.respond({ data: { mal_id: id, title: name, episodes: 2, type: 'TV', year: 2005, status: 'Finished Airing' } }));
    } else if (url.pathname === '/api/anilist') {
      queueMicrotask(() => this.respond({ data: { Media: null } }));
    } else {
      queueMicrotask(() => this.respond({ data: [], banner: null, items: [] }));
    }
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
const item = (id, name) => ({ id, idMal: id, idAniList: id, title: { english: name }, format: 'TV', seasonYear: 2005, episodes: 2, status: 'FINISHED', genres: [], studios: { nodes: [] } });
try {
  const { default: TitlePage } = await vite.ssrLoadModule('/src/TitlePage.jsx');
  root = createRoot(document.getElementById('root'));
  const render = async anime => { await act(async () => root.render(React.createElement(TitlePage, { anime, onBack() {}, onOpen() {}, onWatch() {}, onSave() {} }))); await flush(); };
  const heading = () => document.querySelector('.simple-title-heading');
  const respondLogo = async (id, logos) => {
    const request = held.find(req => req.url.includes(`/tv/${id}/images?`));
    assert.ok(request, `title logo request for ${id}`);
    await act(async () => request.respond({ logos }));
    await flush();
  };

  await render(item(9001, 'First title'));
  assert.equal(heading().textContent, 'First title');
  assert.equal(document.querySelector('.simple-title-logo'), null, 'text remains the only title while the lookup is pending');
  await respondLogo(901, [{ file_path: '/first.png', iso_639_1: 'en' }]);
  assert.equal(document.querySelector('.simple-title-logo-desktop').getAttribute('src'), '/tmdb-img/t/p/w500/first.png');
  assert.equal(document.querySelector('.simple-title-logo-mobile').getAttribute('src'), '/tmdb-img/t/p/w500/first.png');
  assert(heading().firstElementChild.classList.contains('simple-title-name'), 'desktop readable title stays on the left');
  assert(heading().lastElementChild.classList.contains('simple-title-logo-desktop'), 'desktop logo follows the readable title on the right');
  assert.equal(heading().textContent, 'First title', 'the readable title remains while the logo loads');
  assert(!document.querySelector('.simple-title-logo-desktop').classList.contains('is-loaded'), 'the desktop logo waits for a successful load');
  assert(!document.querySelector('.simple-title-logo-mobile').classList.contains('is-loaded'), 'the mobile logo waits for a successful load');
  const poster = document.querySelector('.simple-title-poster');
  const mobileLogo = document.querySelector('.simple-title-logo-mobile');
  const facts = document.querySelector('.simple-title-aside dl');
  assert(poster.compareDocumentPosition(mobileLogo) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING, 'mobile logo sits below the cover');
  assert(mobileLogo.compareDocumentPosition(facts) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING, 'mobile logo sits above the details');
  assert.deepEqual([...facts.children].map(row => row.querySelector('dt').textContent), ['Type', 'Episodes', 'Duration', 'Status', 'Season', 'Studio', 'Score', 'Native title'], 'desktop keeps the complete facts list');
  assert.deepEqual([...document.querySelectorAll('.simple-title-more-details dl > div > dt')].map(node => node.textContent), ['Status', 'Season', 'Studio', 'Native title'], 'secondary facts are available in More details');
  assert.match(document.querySelector('.simple-title-more-details summary').textContent, /More details/);
  await act(async () => document.querySelector('.simple-title-logo-desktop').dispatchEvent(new dom.window.Event('load')));
  await act(async () => document.querySelector('.simple-title-logo-mobile').dispatchEvent(new dom.window.Event('load')));
  assert(document.querySelector('.simple-title-logo-desktop').classList.contains('is-loaded'));
  assert(document.querySelector('.simple-title-logo-mobile').classList.contains('is-loaded'));
  assert.equal(heading().textContent, 'First title', 'a loaded logo is additional to the readable title');
  await act(async () => document.querySelector('.simple-title-logo-desktop').dispatchEvent(new dom.window.Event('error')));
  await act(async () => document.querySelector('.simple-title-logo-mobile').dispatchEvent(new dom.window.Event('error')));
  assert.equal(document.querySelector('.simple-title-logo'), null, 'broken logos are removed');
  assert.equal(heading().textContent, 'First title', 'the readable title survives a broken logo');

  await render(item(9002, 'No logo'));
  await respondLogo(902, []);
  assert.equal(document.querySelector('.simple-title-logo'), null, 'a missing logo adds no empty title treatment');
  assert.equal(heading().textContent, 'No logo');

  await render(item(101, 'Air'));
  assert.equal(document.querySelector('.simple-title-logo-desktop')?.getAttribute('src'), '/featured/logos/101.webp', 'the title page shares curated watch logos');
  assert.equal(document.querySelector('.simple-title-logo-mobile')?.getAttribute('src'), '/featured/logos/101.webp');
  assert(!requests.some(url => /\/tv\/101\/images/.test(url)), 'curated logos do not request a replacement');
  await act(async () => document.querySelector('.simple-title-logo-desktop').dispatchEvent(new dom.window.Event('load')));
  await act(async () => document.querySelector('.simple-title-logo-mobile').dispatchEvent(new dom.window.Event('load')));
  assert.equal(heading().querySelectorAll('.simple-title-name').length, 1, 'the accessible text title is not duplicated');
  console.log('PASS: title-page logos across layouts, curated priority, loading, missing and broken fallbacks');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close(); dom.window.close();
}
process.exit(0);
