// Checks for src/StatsPanel.jsx: the KPI strip and donut stay consistent with the title
// total in both scopes, Entire list falls back to the account watch-time when a watched
// title's runtime is missing locally, and pre-1950s releases appear in Release decade.
import assert from 'node:assert/strict';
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
  console.log('stats-panel: donut/Other bucket, hours fallback and pre-1950s decades passed');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close(); dom.window.close();
}
