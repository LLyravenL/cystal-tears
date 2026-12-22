import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' });
for (const key of ['window', 'document', 'localStorage', 'sessionStorage', 'Event', 'CustomEvent']) globalThis[key] = dom.window[key];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const pending = [];
class FakeXHR {
  open(method, url) { this.method = method; this.url = url; }
  setRequestHeader() {}
  send(body) { this.body = body ? JSON.parse(body) : {}; pending.push(this); }
  respond(data, status = 200) { this.status = status; this.responseText = JSON.stringify(data); this.readyState = 4; this.onreadystatechange?.(); }
  abort() {}
}
globalThis.XMLHttpRequest = window.XMLHttpRequest = FakeXHR;
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
const { createRoot } = await import('react-dom/client');
let root;
const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
const select = value => act(async () => { const element = document.querySelector('[aria-label="Episode range"]'); element.value = String(value); element.dispatchEvent(new window.Event('change', { bubbles: true })); });
const click = label => act(async () => document.querySelector(`[aria-label="${label}"]`).click());
const links = () => [...document.querySelectorAll('.dl-episodes a')];
const range = () => document.querySelector('[aria-label="Episode range"]');
const respond = (url, data, status = 200) => { const request = pending.find(item => item.url === url && !item.done); assert(request, `request for ${url}`); request.done = true; request.respond(data, status); };
try {
  const { default: AniSnatchEpisodes, episodeCountFor, anisnatchEpisodeUrl } = await vite.ssrLoadModule('/src/AniSnatchEpisodes.jsx');
  assert.equal(episodeCountFor({ episodes: 220 }), 220);
  assert.equal(episodeCountFor({ episodes: 0, nextAiringEpisode: { episode: 1151 } }), 1150);
  assert.equal(episodeCountFor({ episodes: 500, nextAiringEpisode: { episode: 501 } }), 500);
  assert.equal(anisnatchEpisodeUrl(235, 1101), 'https://dl.anisnatch.ru/anime/235/1101');
  root = createRoot(document.querySelector('#root'));
  let closed = 0;
  const close = () => { closed++; };
  const render = (props) => act(async () => root.render(React.createElement(AniSnatchEpisodes, { title: 'Naruto', aniListId: 9020, malId: 20, episodes: 220, onClose: close, ...props })));

  await render({});
  assert.equal(links().length, 50, 'Naruto renders only 50 links at once');
  assert.match(links()[0].href, /\/20\/1$/);
  assert.match(links()[49].href, /\/20\/50$/);
  assert.equal(range().options.length, 5);
  assert.equal(document.querySelector('[aria-label="Previous episode group"]').disabled, true);
  await click('Next episode group');
  assert.match(links()[0].href, /\/20\/51$/);
  assert.match(links()[49].href, /\/20\/100$/);
  await select(4);
  assert.equal(links().length, 20, 'last range is truncated to the announced total');
  assert.match(links()[0].href, /\/20\/201$/);
  assert.match(links()[19].href, /\/20\/220$/);
  assert.equal(document.querySelector('[aria-label="Next episode group"]').disabled, true);
  await click('Previous episode group');
  assert.equal(range().value, '3');
  await act(async () => document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  assert.equal(closed, 1);

  await render({ title: 'Detective Conan', aniListId: 235, malId: 235, episodes: 0, status: 'RELEASING' });
  assert.equal(links().length, 50, 'ongoing titles show a usable list immediately');
  assert.equal(document.querySelector('[aria-label="Next episode group"]').disabled, false);
  assert.equal(range().value, '0', 'changing titles resets the range');
  const ani = pending.find(item => item.url === '/api/anilist' && item.body.variables.id === 235 && !item.done);
  assert(ani, 'ongoing titles request the AniList airing count');
  assert.match(ani.body.query, /nextAiringEpisode/);
  await act(async () => { ani.done = true; ani.respond({ data: { Media: { episodes: null, nextAiringEpisode: { episode: 1151 } } } }); });
  assert.equal(range().options.length, 23);
  assert.equal(range().options[22].textContent, '1101–1150');
  await select(22);
  assert.equal(links().length, 50);
  assert.match(links()[0].href, /\/235\/1101$/);
  assert.match(links()[49].href, /\/235\/1150$/);

  await render({ title: 'Unknown total', aniListId: 99998, malId: 99998, episodes: 0, status: 'RELEASING' });
  await act(async () => respond('/api/anilist', { data: { Media: null } }));
  await flush();
  await act(async () => respond('/tenrai-api/anime/99998/episodes', { data: [{ mal_id: 1 }], pagination: { last_visible_page: 3 } }));
  await flush();
  await act(async () => respond('/tenrai-api/anime/99998/episodes?page=3', { data: [{ mal_id: 220 }], pagination: { last_visible_page: 3 } }));
  await flush();
  assert.equal(range().options.length, 5, 'Jikan supplies a fallback for an unknown AniList count');
  assert.equal(range().options[4].textContent, '201–220');

  await render({ title: 'Unavailable count', aniListId: 99997, malId: 99997, episodes: 0 });
  await act(async () => respond('/api/anilist', {}, 503));
  await flush();
  await act(async () => respond('/tenrai-api/anime/99997/episodes', {}, 503));
  await flush();
  assert.equal(links().length, 50, 'network failures never blank the list');
  await click('Next episode group');
  assert.match(links()[0].href, /\/99997\/51$/);
  await render({ title: 'Huge total', aniListId: 9001, malId: 1, episodes: 100000, status: 'FINISHED' });
  assert.equal(links().length, 50, 'a huge announced total still renders only 50 links at once');
  assert.ok(range().options.length <= 60, 'the range selector never renders a runaway number of <option>s');
  await select(59);
  assert.equal(links().length, 50);
  assert.match(links()[0].href, /\/1\/2951$/, 'windowed range keeps the page in view');
  await click('Next episode group');
  assert.match(links()[0].href, /\/1\/3001$/);

  console.log('Downloads: Naruto ranges, ongoing Conan counts, 50 links per page, bounded selector and offline fallback passed.');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close();
  dom.window.close();
}
