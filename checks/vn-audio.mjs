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
import {useNovelAudio,VN_AUDIO_FADE_MS,VN_GO_FADE_MS} from './src/vn-audio.js';
export {VN_AUDIO_FADE_MS,VN_GO_FADE_MS};
export {navigateWithAudioFade} from "./src/vn-audio.js";
export {prepareVnAudio,discardPreparedVnAudio} from "./src/vn-youtube-audio.js";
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
assert.equal(app.VN_AUDIO_FADE_MS,5000,'Fade duration is exactly five seconds');
await wait(1200);
assert.ok(instances[0].volume>0 && instances[0].volume<.2,'Still fading after one second, not a short fade');
await wait(4400);
assert.ok(instances[0].volume>.3,'Fades in');
let stopping, navigated=false;
const exitAt = Date.now();
await app.act(async()=>{
  app.navigateWithAudioFade(()=>{stopping=app.stop();return stopping;},()=>{navigated=true;app.mount(null);});
  await wait(20);
});
assert.equal(navigated,true,'Back navigates without awaiting the fade');
assert.ok(Date.now()-exitAt<500,'Back is immediate, not delayed five seconds');
await wait(1100);
assert.equal(instances[0].paused,false,'Outgoing audio remains alive during the five-second fade');
assert.equal(holds.at(-1),true,'Site music stays held until the outgoing fade is done');
await stopping;
assert.ok(Date.now()-exitAt>=5000 && Date.now()-exitAt<6500,'Detached exit fade still lasts five seconds');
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
// Exercise the iframe command channel independently from the music tape singleton.
let musicMessages=0;
const musicListener=()=>{musicMessages++;};
window.addEventListener('message',musicListener);
const holdsBeforeWarm=holds.length;
app.prepareVnAudio('https://youtu.be/X9diLclWJVg');
const preparedHost=document.querySelector('[data-vn-soundtrack]');
assert.ok(preparedHost,'Selected soundtrack is warmed before navigation');
app.prepareVnAudio('https://youtu.be/X9diLclWJVg');
assert.equal(document.querySelectorAll('[data-vn-soundtrack]').length,1,'Warming is bounded to one frame');
assert.equal(holds.length,holdsBeforeWarm,'Warming does not mute the site or start playback');
await app.act(async()=>{app.mount('https://youtu.be/X9diLclWJVg');await wait(20);});
assert.equal(document.querySelector('[data-vn-soundtrack]'),preparedHost,'Title adopts the prepared iframe without reloading');
const host=document.querySelector('[data-vn-soundtrack]');
assert.ok(host,'Mapped YouTube OST mounts its own VN host');
const frame=host.querySelector('iframe');
assert.ok(frame.src.includes('/embed/X9diLclWJVg'));
const commands=[];
frame.contentWindow.postMessage=(body,origin)=>commands.push({body:JSON.parse(body),origin});
const receive=data=>window.dispatchEvent(new window.MessageEvent('message',{source:frame.contentWindow,origin:'https://www.youtube.com',data:JSON.stringify(data)}));
receive({event:'onReady'});
assert.ok(commands.some(c=>c.body.func==='setVolume' && c.body.args[0]===0),'YouTube starts at zero volume');
assert.ok(commands.some(c=>c.body.func==='playVideo'));
receive({event:'onStateChange',info:1});
await wait(5600);
assert.ok(commands.some(c=>c.body.func==='setVolume' && c.body.args[0]===35),'YouTube fades up over five seconds');
assert.equal(musicMessages,0,'VN messages do not reach the legacy music listener');
window.dispatchEvent(new window.MessageEvent('message',{source:window,origin:'https://www.youtube.com',data:'{}'}));
assert.equal(musicMessages,1,'Other players messages are left untouched');
receive({event:'onStateChange',info:0});
assert.ok(commands.some(c=>c.body.func==='seekTo'),'OST loops independently');
assert.equal(app.VN_GO_FADE_MS,2500,'GO uses a two-and-a-half-second fade');
const goStarted=Date.now();
const ytStopping=app.stop(app.VN_GO_FADE_MS);
await wait(1100);
assert.ok(document.body.contains(host),'Iframe survives throughout the outgoing fade');
await ytStopping;
assert.ok(Date.now()-goStarted>=2500 && Date.now()-goStarted<4000,'GO fade completes in 2.5 seconds, not five');
assert.equal(document.querySelector('[data-vn-soundtrack]'),null,'Iframe is removed only after fade-out');
assert.equal(holds.at(-1),false);
await app.act(async()=>{app.mount('https://youtu.be/HrD-Ue318v0');await wait(20);});
const blockedFrame=document.querySelector('[data-vn-soundtrack] iframe');
window.dispatchEvent(new window.MessageEvent('message',{source:blockedFrame.contentWindow,origin:'https://www.youtube.com',data:JSON.stringify({event:'onAutoplayBlocked'})}));
await wait(20);
assert.equal(holds.at(-1),false,'Blocked YouTube autoplay releases the site music hold');
window.removeEventListener('message',musicListener);
await app.act(async()=>{app.root.unmount();});
console.log('Invisible VN audio: unassigned silence, fade-in/out, autoplay retry and media-error recovery passed');
dom.window.close();
// React's browser scheduler can retain its MessageChannel in this Node fixture.
process.exit(0);
