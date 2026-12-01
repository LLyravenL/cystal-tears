import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' });
for (const name of ['window', 'document', 'localStorage', 'sessionStorage', 'location', 'history', 'Image', 'Event', 'CustomEvent']) globalThis[name] = dom.window[name];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
window.scrollTo = () => {}; window.HTMLElement.prototype.scrollTo = () => {};
globalThis.addEventListener = window.addEventListener.bind(window); globalThis.removeEventListener = window.removeEventListener.bind(window);
globalThis.innerWidth = 1200; globalThis.innerHeight = 800;
window.HTMLMediaElement.prototype.pause = function () {};
window.HTMLMediaElement.prototype.play = async function () {};
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
localStorage.setItem('ct-music-enabled', 'false');
const calls = [];
const media = (id, name) => ({ id: 1000 + id, idMal: id, title: { english: name, romaji: name }, coverImage: { extraLarge: `https://s4.anilist.co/${id}.jpg` }, averageScore: 80, isAdult: false, genres: ['Drama'], tags: [{ name: 'Tragedy', rank: 90 }], format: 'TV', studios: { nodes: [] } });
let pendingGuest = null, holdGuest = false, pendingSprout = null, holdSprout = false;
globalThis.fetch = window.fetch = async url => new Response(JSON.stringify(url === '/api/access' ? { allowed: true, csrf: 'a' } : {}), { status: 200, headers: { 'Content-Type': 'application/json' } });
class FakeXHR {
  constructor() { this.headers = {}; }
  open(method, url) { this.url = url; }
  setRequestHeader(k, v) { this.headers[k] = v; }
  send(raw) {
    const body = raw ? JSON.parse(raw) : null;
    calls.push({ url: this.url, body, headers: this.headers });
    let data = { data: [] };
    if (this.url === '/api/anilist') {
      const query = body?.query || '';
      if (query.includes('MediaListCollection(userName:')) {
        data = { data: { User: { id: 1, name: 'connected' }, MediaListCollection: { lists: [{ entries: [{ id: 1, status: 'COMPLETED', score: 10, media: media(101, 'Air') }] }] } } };
      } else if (query.includes('recommendations(sort:')) {
        data = { data: { s0: { recommendations: { nodes: [
          { rating: 20, mediaRecommendation: media(33, 'Guest pick') },
          { rating: 19, mediaRecommendation: media(22, 'Already tracked') },
          { rating: 18, mediaRecommendation: media(44, 'Second guest pick') },
        ] } } } };
        if (holdGuest) { pendingGuest = () => this.finish(data); return; }
      } else if (query.includes('Media(idMal:')) {
        data = { data: { s0: media(101, 'Air') } };
      } else { data = { data: { Page: { media: [] } } }; }
    }
    if (this.url === '/api/sprout-recommendations') {
      data = { recommendations: [{ id: 66, predictedRating: 9 }], animeData: { 66: { id: 66, title: 'Profile pick', media_type: 'tv', genres: [] } } };
      if (holdSprout) { pendingSprout = () => this.finish(data); return; }
    }
    this.finish(data);
  }
  finish(data) { queueMicrotask(() => { this.status = 200; this.responseText = JSON.stringify(data); this.readyState = 4; this.onreadystatechange?.(); }); }
  abort() {}
}
globalThis.XMLHttpRequest = window.XMLHttpRequest = FakeXHR;
const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
let root;
const settle = async () => act(async () => { await new Promise(resolve => setTimeout(resolve, 120)); });
const mount = async () => { root = createRoot(document.querySelector('#root')); await act(async () => { root.render(React.createElement(App)); await new Promise(resolve => setTimeout(resolve, 100)); }); await settle(); };
let App;
try {
  ({ default: App } = await vite.ssrLoadModule('/src/App.jsx'));
  await mount();
  assert.match(document.querySelector('.home-for-you').textContent, /Tell us what you love/);
  assert.match(document.querySelector('.home-for-you').textContent, /Save a few favourites/);
  assert(!calls.some(call => call.url === '/api/sprout-recommendations'));
  assert(!calls.some(call => call.body?.query?.includes('recommendations(sort:')));
  await act(async () => root.unmount()); root = null;

  localStorage.setItem('watchlist', JSON.stringify({
    101: { idMal: 101, idAniList: 100, title: 'Air', manualAdded: true, cover: 'https://s4.anilist.co/101.jpg' },
    22: { idMal: 22, title: 'Already tracked', status: 'COMPLETED', score: 4, cover: 'https://s4.anilist.co/22.jpg' },
  }));
  await mount();
  assert.match(document.querySelector('.home-for-you').textContent, /Guest pick/, 'a signed-out user gets local recommendations');
  assert.doesNotMatch(document.querySelector('.home-for-you').textContent, /Already tracked/, 'tracked titles do not return');
  assert.equal(document.querySelector('.home-for-you .card-prediction'), null, 'guest cards do not invent predicted scores');
  const guestRequests = calls.filter(call => call.body?.query?.includes('recommendations(sort:'));
  assert(guestRequests.length > 0);
  assert(guestRequests.every(call => call.headers['X-Anilist-Lane'] === 'background'));
  assert(!calls.some(call => call.url === '/api/sprout-recommendations'), 'signed-out users do not call the profile service');
  await act(async () => { document.querySelector('.home-for-you .save-heart').click(); }); await settle();
  assert.equal(document.querySelectorAll('.home-for-you .save-heart').length, 1, 'saving a recommendation immediately excludes it');
  await act(async () => root.unmount()); root = null;

  // A delayed guest lookup must never overwrite results after signing in.
  localStorage.clear(); localStorage.setItem('ct-music-enabled', 'false');
  localStorage.setItem('watchlist', JSON.stringify({ 101: { idMal: 101, idAniList: 100, title: 'Air', manualAdded: true, cover: 'https://s4.anilist.co/101.jpg' } }));
  holdGuest = true; pendingGuest = null;
  await mount();
  assert(pendingGuest, 'guest recommendation request is pending');
  await act(async () => document.querySelector('[aria-label="Sign in with AniList or MyAnimeList"]').click());
  const input = document.querySelector('input[placeholder="e.g. Lenoirmystere"]');
  assert(input);
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'connected');
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await act(async () => { input.form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); });
  await settle();
  assert(calls.some(call => call.url === '/api/sprout-recommendations' && call.body.username === 'connected'));
  await act(async () => { pendingGuest(); }); await settle();
  const homeButton = [...document.querySelectorAll('.sidebar button')].find(button => button.textContent.trim() === 'Home');
  await act(async () => homeButton.click()); await settle();
  assert.match(document.querySelector('.home-for-you').textContent, /Profile pick/);
  assert.doesNotMatch(document.querySelector('.home-for-you').textContent, /Guest pick/, 'late guest result cannot replace profile recommendations');
  await act(async () => root.unmount()); root = null;

  // A delayed profile lookup must likewise not replace guest results after signing out.
  localStorage.clear(); localStorage.setItem('ct-music-enabled', 'false');
  localStorage.setItem('watchlist', JSON.stringify({ 101: { idMal: 101, idAniList: 100, title: 'Air', manualAdded: true, cover: 'https://s4.anilist.co/101.jpg' } }));
  localStorage.setItem('ct-anime-account-provider', 'anilist');
  localStorage.setItem('ct-anilist-username', 'connected');
  holdGuest = false; holdSprout = true; pendingSprout = null;
  await mount();
  assert(pendingSprout, 'profile recommendation request is pending');
  await act(async () => document.querySelector('[aria-label="Open AniList profile"]').click());
  await settle();
  const signOut = [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Sign out');
  assert(signOut);
  await act(async () => signOut.click()); await settle();
  await act(async () => pendingSprout()); await settle();
  const home = [...document.querySelectorAll('.sidebar button')].find(button => button.textContent.trim() === 'Home');
  await act(async () => home.click()); await settle();
  assert.match(document.querySelector('.home-for-you').textContent, /Guest pick/);
  assert.doesNotMatch(document.querySelector('.home-for-you').textContent, /Profile pick/, 'late profile result cannot replace guest recommendations');
  console.log('Guest For You: empty list, local favorites, exclusions, background requests, login and logout races passed');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close(); dom.window.close();
}
