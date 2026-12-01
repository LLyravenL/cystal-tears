// Queue and title integration, including a poll racing a successful request.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<div id="root"></div>', { url: 'https://example.test/' });
for (const name of ['window', 'document', 'HTMLElement', 'localStorage', 'history']) globalThis[name] = dom.window[name];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
let ids = ['v901'], full = false, failPost = false, holdNext = false, releasePoll, postCount = 0;
const response = data => ({ ok: true, json: async () => data });
globalThis.fetch = window.fetch = async (url, options = {}) => {
  if (String(url) !== '/api/vn/requests') return response({ results: [] });
  if (options.method === 'POST') {
    postCount++;
    if (failPost) return { ok: false, status: 503, json: async () => ({ error: 'Try again' }) };
    const { vndbId } = JSON.parse(options.body);
    const already = ids.includes(vndbId);
    if (!already) ids = [...ids, vndbId];
    return response({ ok: true, already });
  }
  const snapshot = { requestedIds: [...ids], requests: ids.map(vndbId => ({ vndbId })), count: ids.length, full };
  if (holdNext) { holdNext = false; return new Promise(resolve => { releasePoll = () => resolve(response(snapshot)); }); }
  return response(snapshot);
};
const { outputFiles } = await build({
  stdin: { contents: `import React, {act} from 'react';
    import {createRoot} from 'react-dom/client';
    import NovelTitle from './src/NovelTitle.jsx';
    import {useRequestQueue, refreshRequests} from './src/vn-requests.js';
    const root = createRoot(document.getElementById('root'));
    function Screen({novel}) { const queue = useRequestQueue(); return <NovelTitle key={novel.id} novel={novel} requestedIds={queue.requestedIds} queueFull={queue.full} onRequested={refreshRequests} onBack={()=>{}} />; }
    export {root, refreshRequests, act};
    export function show(novel) { root.render(<Screen novel={novel} />); }`, resolveDir: process.cwd(), loader: 'jsx' },
  bundle: true, write: false, format: 'esm', platform: 'browser',
  define: { 'process.env.NODE_ENV': '"development"', 'import.meta.env': '{}' }, loader: { '.css': 'empty' },
});
const { act, root, show, refreshRequests } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
const wait = () => new Promise(resolve => setTimeout(resolve, 20));
const novel = id => ({ id, vndbId: id, source: 'vndb', title: `Novel ${id}`, description: 'A story.', screens: ['a', 'b', 'c'], tags: [] });
const display = async id => act(async () => { show(novel(id)); await wait(); });
const button = () => document.querySelector('.tp-request');
try {
  await display('v901');
  assert.match(button().textContent, /Requested/);
  assert(button().disabled, 'an existing request from any visitor is disabled');
  await display('v777');
  assert.match(button().textContent, /Request to add/);
  failPost = true;
  await act(async () => { button().click(); await wait(); });
  assert.match(button().textContent, /Try again/);
  assert(!button().disabled, 'failed requests stay retryable');
  failPost = false;
  holdNext = true;
  let oldPoll;
  await act(async () => { oldPoll = refreshRequests(); await wait(); });
  assert(releasePoll, 'older poll is held in flight');
  await act(async () => { button().click(); await wait(); });
  assert.match(button().textContent, /Requested/);
  assert.equal(postCount, 2);
  await display('v778');
  assert.match(button().textContent, /Request to add/, 'request status does not leak to another title');
  await display('v777');
  assert.match(button().textContent, /Requested/, 'the request remains visible after leaving and returning');
  await act(async () => { releasePoll(); await oldPoll; await wait(); });
  assert.match(button().textContent, /Requested/, 'an older poll cannot erase a confirmed request');
  full = true;
  await act(async () => { await refreshRequests(); await wait(); });
  assert.match(button().textContent, /Requested/, 'requested takes precedence over a full queue');
  await display('v778');
  assert.match(button().textContent, /Queue full/);
  full = false; ids = ['v901'];
  await act(async () => { await refreshRequests(); await wait(); });
  await display('v777');
  assert.match(button().textContent, /Request to add/, 'an owner-cleared request is no longer marked requested');
  ids.push('v777');
  await act(async () => { root.render(null); await wait(); });
  await display('v777');
  assert.match(button().textContent, /Requested/, 'a fresh title visit restores server request status');
  await act(async () => root.unmount());
  console.log('VN request state: existing, retry, navigation, poll race, full queue and clear passed');
} finally { dom.window.close(); }
// A shared reconnecting notification client intentionally outlives components.
process.exit(0);
