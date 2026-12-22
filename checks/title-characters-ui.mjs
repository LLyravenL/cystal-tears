// Rendering checks; scroll performance must still be measured on a real device.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const styles = readFileSync(new URL('../src/title-characters.css', import.meta.url), 'utf8');
const mainRule = styles.match(/\.simple-title-main\.characters-visible\s*\{[^}]*\}/s)[0];
assert.match(mainRule, /backdrop-filter:\s*none\s*!important/);
assert.doesNotMatch(mainRule, /background\s*:/, 'retain the original transparent desktop and mobile backgrounds');
assert.match(styles, /\.simple-title-glass-header::before\s*\{[^}]*backdrop-filter:\s*blur\(16px\)/s, 'only the bounded title header restores its glass blur');
assert.match(styles, /@media \(max-width:\s*760px\)[\s\S]*?\.simple-title-glass-header::before\s*\{[^}]*backdrop-filter:\s*blur\(12px\)/s, 'phone glass uses its original blur');
assert.match(styles, /\.simple-character-card\s*\{[^}]*content-visibility:\s*auto/s);
assert.doesNotMatch(styles.match(/\.simple-character-card\s*\{[^}]*\}/s)[0], /backdrop-filter|box-shadow/);
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
for (const name of ['window', 'document', 'localStorage', 'sessionStorage', 'location', 'history', 'Image', 'Event', 'CustomEvent']) globalThis[name] = dom.window[name];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
const characters = Array.from({ length: 200 }, (_, i) => ({ character: { mal_id: i + 1, name: `Character ${i + 1}`, images: { jpg: { image_url: `https://example.test/${i}.jpg` } } }, role: i ? 'Supporting' : 'Main' }));
const entry = id => ({ mal_id: id, title: `Anime ${id}`, images: { jpg: { image_url: '/art.jpg' } } });
class FakeXHR {
  open(method, url) { this.url = url; }
  setRequestHeader() {}
  send() {
    let data = { data: {} };
    if (this.url.endsWith('/characters')) data = { data: characters };
    else if (this.url.endsWith('/recommendations')) data = { data: [{ entry: entry(30), votes: 5 }] };
    else if (this.url.endsWith('/relations')) data = { data: [{ relation: 'Sequel', entry: [{ type: 'anime', mal_id: 20, name: 'Anime 20' }] }] };
    else if (this.url.endsWith('/anime/20')) data = { data: entry(20) };
    else if (this.url.endsWith('/full')) data = { data: entry(1) };
    queueMicrotask(() => { this.status = 200; this.responseText = JSON.stringify(data); this.readyState = 4; this.onreadystatechange?.(); });
  }
  abort() {}
}
globalThis.XMLHttpRequest = window.XMLHttpRequest = FakeXHR;
const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
let root;
try {
  const { default: TitlePage } = await vite.ssrLoadModule('/src/TitlePage.jsx');
  let opened;
  root = createRoot(document.querySelector('#root'));
  const anime = { id: 1, idMal: 1, title: { english: 'Anime 1' }, genres: [], studios: { nodes: [] } };
  await act(async () => { root.render(React.createElement(TitlePage, { anime, onBack() {}, onOpen(value) { opened = value; }, onWatch() {}, onSave() {} })); await new Promise(resolve => setTimeout(resolve, 80)); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 80)); });
  assert.equal(document.querySelectorAll('.simple-character-card').length, 60, 'only the first batch of characters is drawn');
  const showMore = async () => {
    while (document.querySelector('.simple-character-more')) {
      await act(async () => document.querySelector('.simple-character-more').click());
    }
  };
  await showMore();
  assert.equal(document.querySelectorAll('.simple-character-card').length, 200, 'every character remains available');
  assert(document.querySelector('.simple-title-main.characters-visible'));
  const header = document.querySelector('.simple-title-glass-header');
  assert(header.querySelector('.simple-title-summary'), 'title and synopsis sit in the bounded glass area');
  assert(header.querySelector('.simple-title-tabs'), 'tabs remain with the title');
  assert(!header.querySelector('.simple-character-grid'), 'the long character list stays outside the blur');
  const image = document.querySelector('.simple-character-card img');
  assert.equal(image.getAttribute('loading'), 'lazy');
  assert.equal(image.getAttribute('width'), '45');
  assert.equal(image.alt, 'Character 1');
  assert.match(document.querySelector('.simple-character-card').textContent, /Character 1.*Main/);
  const tab = name => [...document.querySelectorAll('.simple-title-tabs button')].find(button => button.textContent.trim() === name);
  await act(async () => tab('Related').click());
  assert(!document.querySelector('.simple-title-main.characters-visible'), 'other tabs retain their original panel styling');
  assert.equal(document.querySelectorAll('.simple-character-card').length, 0);
  assert.match(document.querySelector('.simple-related-card').textContent, /Anime 20/);
  await act(async () => document.querySelector('.simple-related-card').click());
  assert.equal(opened.id, 20);
  await act(async () => tab('Recommendations').click());
  assert.match(document.querySelector('.simple-related-card').textContent, /Anime 30/);
  await act(async () => tab('Characters').click());
  assert.equal(document.querySelectorAll('.simple-character-card').length, 200);
  console.log('Title characters: full list, lazy images, low-cost styles and unaffected tabs passed');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close(); dom.window.close();
}
