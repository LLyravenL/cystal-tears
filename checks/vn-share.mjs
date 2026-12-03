import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { VISUAL_NOVELS, EXTRA_WALKTHROUGHS } from '../src/visual-novels.js';
import { sharedVn, vnShareUrl } from '../src/vn-share.js';
import { readNavigation } from '../src/navigation-state.js';

const entries = [...VISUAL_NOVELS, ...EXTRA_WALKTHROUGHS];
assert.equal(entries.length, 8);
for (const novel of entries) {
  const url = vnShareUrl(novel.id, 'https://example.test');
  assert.equal(new URL(url).pathname, `/share/vn/${novel.id}`);
  assert.equal(sharedVn(new URL(url).pathname.split('/').at(-1)).id, novel.id);
  assert.equal(readNavigation(null, `?vn=${novel.id}`).view, 'visual-novels');
}
for (const id of ['v70', 'missing', '../air', '', 'AIR']) {
  assert.equal(sharedVn(id), null);
  assert.equal(vnShareUrl(id, 'https://example.test'), null);
}

const dom = new JSDOM('<div id="root"></div>', { url: 'https://example.test/' });
for (const name of ['window','document','HTMLElement','HTMLInputElement','localStorage','history']) globalThis[name] = dom.window[name];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
// jsdom does not implement media playback; title audio is exercised separately.
globalThis.Audio = class extends dom.window.EventTarget { constructor(src) { super(); this.src=src; this.volume=1; } play() { return Promise.resolve(); } pause() {} load() {} removeAttribute() {} };
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = () => ({matches:false,addEventListener(){},removeEventListener(){}});
globalThis.fetch = async () => ({ok:false,json:async()=>({})});
const { outputFiles } = await build({stdin:{contents:`
  import React,{act} from 'react'; import {createRoot} from 'react-dom/client';
  import VisualNovels from './src/VisualNovels.jsx';
  export {act}; export const root=createRoot(document.getElementById('root'));
  export function mount(key) { root.render(<VisualNovels key={key} onClose={()=>{}} />); }
  export function clear() { root.render(null); }
`,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,format:'esm',platform:'browser',loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"development"','import.meta.env':'{}'}});
const {act, root, mount, clear} = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
const wait = () => new Promise(resolve=>setTimeout(resolve,50));
try {
  for (const novel of entries) {
    history.replaceState(null, '', `/?vn=${novel.id}`);
    await act(async()=>{mount(novel.id);await wait();});
    assert.ok(document.querySelector('.tp'), `${novel.id}: shared title opens`);
    assert.equal(history.state.vnState.novel.id, novel.id);
    assert.equal(window.location.search, '', 'Share parameter is consumed after opening');
    const count = history.length;
    await act(async()=>{clear();mount(`${novel.id}-refresh`);await wait();});
    assert.equal(history.length, count, 'Refreshing a title does not add a history entry');
    assert.equal(history.state.vnState.novel.id, novel.id);
    await act(async()=>{history.back();await wait();});
    assert.ok(document.querySelector('.vn-print'), `${novel.id}: Back opens the gallery`);
    await act(async()=>{history.forward();await wait();});
    assert.equal(history.state.vnState.novel.id, novel.id, `${novel.id}: Forward restores title`);
    assert.ok(document.querySelector('.tp'));
    await act(async()=>{clear();await wait();});
  }
  console.log('All eight VN share links: direct open, refresh, Back and Forward passed');
} finally { await act(async()=>root.unmount()); dom.window.close(); }
process.exit(0);
