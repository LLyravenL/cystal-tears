import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<div id="root"></div>', { url: 'https://example.test/' });
for (const key of ['window', 'document', 'HTMLElement', 'localStorage', 'history']) globalThis[key] = dom.window[key];
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
globalThis.fetch = async () => ({ ok: true, json: async () => ({ results: [] }) });
const RealEventTarget = window.EventTarget;
window.EventTarget = undefined; // Android 6 WebView did not expose a constructor.
let mode = 'blocked', player;
class LegacyAudio extends RealEventTarget {
  constructor(src) { super(); player = this; this.src = src; this.volume = 1; this.paused = true; this.calls = 0; this.loads = 0; }
  play() {
    this.calls++;
    if (mode === 'throw') throw new Error('gesture required');
    if (mode === 'playing') { this.paused = false; queueMicrotask(() => this.dispatchEvent(new window.Event('playing'))); }
    return undefined; // pre-Promise HTMLMediaElement.play()
  }
  pause() { this.paused = true; }
  load() { this.loads++; }
  removeAttribute(name) { if (name === 'src') this.src = ''; }
}
globalThis.Audio = LegacyAudio;
const holds = [];
window.addEventListener('ct-vn-audio', e => holds.push(e.detail));
const { outputFiles } = await build({
  stdin: { contents: `import React,{act} from 'react'; import {createRoot} from 'react-dom/client';
    import NovelTitle from './src/NovelTitle.jsx'; import {VISUAL_NOVELS} from './src/visual-novels.js';
    export {act}; export const root=createRoot(document.getElementById('root'));
    export function mount(){const novel=VISUAL_NOVELS.find(n=>n.id==='hourglass-of-summer'); root.render(<NovelTitle novel={{...novel, source:'vndb', description:'A story'}} onBack={()=>{}}/>);}`,
    loader: 'jsx', resolveDir: process.cwd() }, bundle: true, write: false, format: 'esm', platform: 'browser',
  loader: { '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"development"', 'import.meta.env': '{}' },
});
const { root, act, mount } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const button = () => [...document.querySelectorAll('.tp-soundtrack-notice button')][0];
try {
  await act(async () => { mount(); await wait(30); });
  assert.equal(player.calls, 1);
  assert.equal(button()?.textContent, 'Play music', 'silent legacy autoplay provides an immediate gesture');
  mode = 'playing';
  await act(async () => { button().click(); await wait(20); });
  assert.equal(player.calls, 2, 'gesture retries while the old play call is still pending');
  assert.equal(player.paused, false);
  assert.equal(button(), undefined);
  assert.equal(holds.at(-1), true);
  await act(async () => player.dispatchEvent(new window.Event('ended')));
  assert.match(player.src, /\/02\.mp3$/, 'the same legacy element advances to the next track');
  await act(async () => player.dispatchEvent(new window.Event('error')));
  assert.equal(button()?.textContent, 'Retry music');
  assert.equal(holds.at(-1), false, 'a host failure releases other music');
  await act(async () => { button().click(); await wait(20); });
  assert.equal(player.loads, 1, 'retry reloads a failed source');
  assert.equal(player.paused, false);
  assert.equal(button(), undefined);
  // A synchronous legacy autoplay exception must leave a usable control and
  // release the audio hold instead of throwing out of the React effect.
  await act(async () => player.dispatchEvent(new window.Event('error')));
  mode = 'throw';
  await act(async () => { button().click(); await wait(20); });
  assert.equal(button()?.textContent, 'Play music');
  assert.equal(holds.at(-1), false);
  mode = 'playing';
  await act(async () => { button().click(); await wait(20); });
  assert.equal(button(), undefined);
  await act(async () => root.unmount());
  await wait(5100);
  assert.equal(player.paused, true);
  assert.equal(player.src, '');
  assert.equal(holds.at(-1), false);
  console.log('Hourglass legacy WebView: nonconstructible EventTarget, void play, gesture retry, media failure and cleanup passed');
} finally { dom.window.close(); }
process.exit(0);
