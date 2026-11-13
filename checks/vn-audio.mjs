import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<div id="root"></div>', {url:'https://example.test'});
for (const name of ['window','document','HTMLElement']) globalThis[name] = dom.window[name];
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const instances=[];
let rejectPlay=false;
class FakeAudio extends dom.window.EventTarget {
  constructor(url) { super(); this.url=url; this.volume=1; this.paused=true; instances.push(this); }
  play() { if(rejectPlay) return Promise.reject(new Error('autoplay')); this.paused=false; return Promise.resolve(); }
  pause() { this.paused=true; }
}
globalThis.Audio=FakeAudio;
const holds=[];
window.addEventListener('ct-vn-audio',e=>holds.push(e.detail));
const {outputFiles}=await build({stdin:{contents:`
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {useNovelAudio} from './src/vn-audio.js';
export {act};
export const root=createRoot(document.getElementById('root'));
export let stop;
function Test({url,enabled}) { stop=useNovelAudio(url,enabled); return null; }
export function mount(url,enabled=true) { root.render(React.createElement(Test,{url,enabled})); }
`,resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'browser',define:{'process.env.NODE_ENV':'"development"'}});
const app=await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
await app.act(async()=>{app.mount(null);});
assert.equal(instances.length,0,'Unassigned novels are silent');
await app.act(async()=>{app.mount('/permitted-test.mp3'); await wait(20);});
assert.equal(holds.at(-1),true);
assert.equal(instances[0].volume,0,'Starts silent while site music fades');
await wait(1120);
assert.ok(instances[0].volume>.3,'Fades in');
await app.stop();
assert.equal(instances[0].paused,true);
assert.equal(instances[0].volume,0);
assert.equal(holds.at(-1),false,'Fades down and releases music hold');
rejectPlay=true;
await app.act(async()=>{app.mount('/blocked-test.mp3'); await wait(20);});
assert.equal(holds.at(-1),false,'Autoplay rejection restores site music');
rejectPlay=false;
document.dispatchEvent(new window.Event('pointerdown'));
await wait(20);
assert.equal(holds.at(-1),true,'Next user interaction retries playback');
instances.at(-1).dispatchEvent(new window.Event('error'));
assert.equal(holds.at(-1),false,'Media failure releases hold');
await app.act(async()=>{app.root.unmount();});
console.log('Invisible VN audio: unassigned silence, fade-in/out, autoplay retry and media-error recovery passed');
dom.window.close();
// React's browser scheduler can retain its MessageChannel in this Node fixture.
process.exit(0);
