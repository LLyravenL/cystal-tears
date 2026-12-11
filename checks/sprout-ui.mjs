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
window.scrollTo = () => {};
globalThis.addEventListener = window.addEventListener.bind(window); globalThis.removeEventListener = window.removeEventListener.bind(window);
globalThis.innerWidth = 1200; globalThis.innerHeight = 800;
window.HTMLMediaElement.prototype.pause = function () {};
window.HTMLMediaElement.prototype.play = async function () {}; 
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
window.localStorage.setItem('ct-music-enabled', 'false');
window.localStorage.setItem('ct-anime-account-provider', 'mal');
window.localStorage.setItem('ct-myanimelist-username', 'leloill-vi');
const profile = { user: { name: 'leloill-vi', provider: 'mal' }, entries: [{ status: 'COMPLETED', score: 10, media: { id: 5680, idMal: 5680, title: { english: 'K-On!' } } }] };
const sprout = { recommendations: [{ id: 19, predictedRating: 9.6 }, { id: 20 }], animeData: { 19: { id: 19, title: 'Monster', main_picture: { medium: 'https://cdn.myanimelist.net/images/anime/19.jpg' }, genres: [], media_type: 'tv' }, 20: { id: 20, title: 'Naruto', genres: [], media_type: 'tv' } } };
let sproutUnavailable = false;
const calls = [];
globalThis.fetch = window.fetch = async url => new Response(JSON.stringify(url === '/api/access' ? { allowed: true, csrf: 'a' } : {}), { status: 200, headers: { 'Content-Type': 'application/json' } });
class FakeXHR {
  open(method, url) { this.method = method; this.url = url; }
  setRequestHeader() {}
  send(body) {
    calls.push({ url: this.url, body: body && JSON.parse(body) });
    let data = { data: [] };
    let status = 200;
    if (this.url.startsWith('/api/mal-auth/account?')) { status = 401; data = { error: 'No MAL OAuth session' }; }
    if (this.url.startsWith('/api/mal/account/')) data = profile;
    if (this.url === '/api/sprout-recommendations') data = sproutUnavailable ? { error: 'Unavailable' } : sprout;
    if (this.url === '/api/anilist') {
      const query = body ? JSON.parse(body).query || '' : '';
      data = query.includes('MediaListCollection(userName:')
        ? { data: { User: { id: 1, name: 'leloill1' }, MediaListCollection: { lists: [{ entries: [{ id: 1, ...profile.entries[0], media: { ...profile.entries[0].media, id: 5681 } }] }] } } }
        : { data: {} };
    }
    queueMicrotask(() => { this.status = this.url === '/api/sprout-recommendations' && sproutUnavailable ? 503 : status; this.responseText = JSON.stringify(data); this.readyState = 4; this.onreadystatechange?.(); });
  }
  abort() {}
}
globalThis.XMLHttpRequest = window.XMLHttpRequest = FakeXHR;
const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
let root;
try {
  const { default: App } = await vite.ssrLoadModule('/src/App.jsx');
  root = createRoot(document.querySelector('#root'));
  await act(async () => { root.render(React.createElement(App)); await new Promise(resolve => setTimeout(resolve, 100)); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)); });
  assert.deepEqual(calls.filter(call => call.url === '/api/sprout-recommendations').map(call => call.body), [{ username: 'leloill-vi', provider: 'mal' }]);
  assert.doesNotMatch(document.querySelector('.home-for-you').textContent, /Sprout/i, 'home keeps the provider discreet');
  assert.match(document.querySelector('.home-for-you').textContent, /Monster/);
  const prediction = document.querySelector('.home-for-you .card-prediction[aria-label]');
  assert.match(prediction.textContent, /9.6.*predicted/);
  assert.equal(prediction.getAttribute('aria-label'), 'Predicted rating: 9.6 out of 10');
  assert(prediction.nextElementSibling.classList.contains('poster'), 'prediction is immediately above the poster');
  const emptyPrediction = document.querySelector('.home-for-you .card-prediction[aria-hidden="true"]');
  assert(emptyPrediction && emptyPrediction.nextElementSibling.classList.contains('poster'), 'cards without a prediction retain alignment without a fabricated rating');
  assert.equal(emptyPrediction.textContent.trim(), '');
  assert.equal([...document.querySelectorAll('button')].some(el => /Use (Sprout|Crystal Tears) recommendations/.test(el.textContent)), false);
  await act(async () => { prediction.closest('.anime-card').querySelector('.save-heart').click(); await new Promise(resolve => setTimeout(resolve, 80)); });
  assert.equal(document.querySelector('.home-for-you .card-prediction'), null, 'saving a suggestion removes it from For You immediately');
  assert.equal(calls.filter(call => call.url === '/api/sprout-recommendations').length, 1, 'local changes reuse the current Sprout response');
  await act(async () => root.unmount());
  root = null;
  localStorage.removeItem('watchlist');
  sproutUnavailable = true;
  root = createRoot(document.querySelector('#root'));
  await act(async () => { root.render(React.createElement(App)); await new Promise(resolve => setTimeout(resolve, 100)); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 150)); });
  assert.match(document.querySelector('.home-for-you').textContent, /Recommendations are unavailable/, 'unavailable upstream is explained without substituting another source');
  await act(async () => root.unmount());
  root = null;
  sproutUnavailable = false;
  localStorage.setItem('ct-anime-account-provider', 'anilist');
  localStorage.setItem('ct-anilist-username', 'leloill1');
  root = createRoot(document.querySelector('#root'));
  await act(async () => { root.render(React.createElement(App)); await new Promise(resolve => setTimeout(resolve, 100)); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 150)); });
  assert.deepEqual(calls.filter(call => call.url === '/api/sprout-recommendations').at(-1).body, { username: 'leloill1', provider: 'anilist' });
  assert.doesNotMatch(document.querySelector('.home-for-you').textContent, /Sprout/i, 'home keeps the provider discreet');
  console.log('Sprout UI: automatic recommendations from both profiles, prediction, and unavailable state passed');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close();
  dom.window.close();
}
