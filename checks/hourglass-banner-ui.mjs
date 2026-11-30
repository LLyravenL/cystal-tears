import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let success = new Set();
let attempts = [];
class FakeImage {
  set src(value) {
    attempts.push(value);
    queueMicrotask(() => { if (success.has(value)) this.onload?.(); else this.onerror?.(); });
  }
}
globalThis.Image = FakeImage;
const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
let root;
try {
  const { default: AnimeTitleBanner } = await vite.ssrLoadModule('/src/AnimeTitleBanner.jsx');
  const { userTitleBackdropCandidates } = await vite.ssrLoadModule('/src/title-banners.js');
  const { artMemory } = await vite.ssrLoadModule('/src/art.js');
  const priority = userTitleBackdropCandidates(622, 622);
  const fallback = '/fallback-banner.png';
  // A past direct failure must not silently hide the chosen artwork on later visits.
  for (const url of priority) artMemory.note(url, false, 404);
  root = createRoot(document.querySelector('#root'));
  const render = async (key) => act(async () => root.render(React.createElement(AnimeTitleBanner, { key, src: priority[0], fallbackSrc: fallback, prioritySrcs: priority })));
  success = new Set([priority[0], fallback]);
  await render('proxy');
  assert.equal(attempts[0], priority[0], 'always retry the selected image despite old failure memory');
  assert.equal(document.querySelector('img').getAttribute('src'), priority[0]);

  attempts = [];
  success = new Set([priority[1], fallback]);
  await render('direct');
  assert.deepEqual(attempts.slice(0, 2), priority, 'try the original if the same-origin route fails');
  assert.equal(document.querySelector('img').getAttribute('src'), priority[1]);

  attempts = [];
  success = new Set([fallback]);
  await render('fallback');
  assert.deepEqual(attempts.slice(0, 3), [...priority, fallback]);
  assert.equal(document.querySelector('img').getAttribute('src'), fallback, 'other artwork remains available if the selected image is unreachable');
  console.log('Hourglass sync banner UI: selected image retry, same-image fallback and normal fallback passed');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close();
  dom.window.close();
}
