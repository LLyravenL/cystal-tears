// Checks for src/StatsPanel.jsx: the KPI strip and donut stay consistent with the title
// total in both scopes, Entire list falls back to the account watch-time when a watched
// title's runtime is missing locally, and pre-1950s releases appear in Release decade.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
globalThis.window = dom.window; globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
const entry = (id, status, score, progress, media = {}) => ({
  id: id * 10, status, score, progress, completedAt: null,
  media: { id, idMal: id, title: { english: `Title ${id}` }, format: 'TV', seasonYear: 2010, season: 'SPRING', averageScore: 70, duration: 24, genres: ['Drama'], studios: { nodes: [{ name: 'Studio A' }] }, coverImage: { medium: `m${id}.jpg` }, ...media },
});
const entries = [
  entry(1, 'COMPLETED', 9, 12, { duration: null, seasonYear: 1947 }),
  entry(2, 'CUSTOM', 8, 1, { seasonYear: 1950 }),
  entry(3, 'PLANNING', 0, 0, { duration: null }),
];
const accountUser = { name: 'Tester', provider: 'anilist', statistics: { anime: { count: 3, episodesWatched: 13, minutesWatched: 18000, minutesWatchedApproximate: false } } };
let root;
try {
  const { StatsPanel } = await vite.ssrLoadModule('/src/StatsPanel.jsx');
  root = createRoot(document.querySelector('#root'));
  await act(async () => root.render(React.createElement(StatsPanel, { entries, loading: false, listError: '', profileName: 'tester', provider: 'anilist', accountUser, onWatch() {} })));
  const kpiValues = () => [...document.querySelectorAll('.stats-kpi strong')].map((s) => s.textContent.trim());
  // Watched scope: Planning excluded; the CUSTOM-status title still lands in the donut (Other).
  assert.deepEqual(kpiValues().slice(0, 2), ['2', '50%'], 'watched titles and completed share');
  assert.equal(document.querySelector('.stats-donut-centre strong').textContent.trim(), '2', 'donut centre matches watched title total');
  assert.match(document.querySelector('.stats-legend').textContent, /Other/, 'unknown status bucketed as Other');
  // Entire list: all three titles, hours fall back to the account total (300h) because the
  // completed title's runtime is missing locally, and old releases show in Release decade.
  const entire = [...document.querySelectorAll('.stats-scope button')].find((b) => b.textContent === 'Entire list');
  await act(async () => entire.click());
  assert.equal(kpiValues()[0], '3', 'entire list title total');
  assert.equal(kpiValues()[4], '300', 'entire list hours fall back to account minutes');
  assert.equal(document.querySelector('.stats-donut-centre strong').textContent.trim(), '3', 'donut centre matches entire title total');
  const text = document.querySelector('#root').textContent;
  assert.match(text, /1940s/, '1947 release appears in Release decade');
  assert.match(text, /1950s/, '1950 release appears in Release decade');
  // Donut palette: seven distinct shades, neighbours (cyclically) far enough apart to tell
  // apart at a glance, none so pale it disappears on the light panel — while every shade
  // stays in the site's blue-green family (blue/green dominant, red never the lead channel).
  const shades = [...readFileSync(new URL('../src/StatsPanel.jsx', import.meta.url), 'utf8').match(/const SHADES = \[([^\]]+)\]/)[1].matchAll(/#([0-9a-f]{6})/gi)].map((m) => m[1].toLowerCase());
  assert.equal(shades.length, 7, 'seven donut shades for up to seven status rows');
  assert.equal(new Set(shades).size, 7, 'donut shades are all distinct');
  const rgb = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const dist = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
  for (let i = 0; i < shades.length; i++) {
    const a = shades[i], b = shades[(i + 1) % shades.length];
    assert.ok(dist(a, b) >= 60, `neighbouring shades ${a}/${b} are distinguishable`);
  }
  for (const h of shades) {
    const [r, g, b] = rgb(h);
    assert.ok(b >= r && g >= r && Math.max(r, g, b) <= 210, `#${h} stays in the blue-green family and is not a pale tint`);
  }
  console.log('stats-panel: donut/Other bucket, hours fallback, pre-1950s decades and distinguishable donut palette passed');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close(); dom.window.close();
}
