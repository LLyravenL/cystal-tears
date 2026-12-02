// Exercise both real room transports with a fake clock and a fake YouTube iframe.
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
const dom = new JSDOM('<audio id="ct-radio"></audio><audio id="ct-tape"></audio><div id="ct-music-stage"></div>', {url:'https://example.test/'});
for (const key of ['window','document','CustomEvent','location']) globalThis[key]=dom.window[key];
let pauses = [];
dom.window.HTMLMediaElement.prototype.pause = function() { pauses.push(this.id); };
dom.window.HTMLMediaElement.prototype.play = function() { return Promise.resolve(); };
globalThis.fetch=async url=>({ok:true,json:async()=>String(url).includes('/tape/meta') ? {results:[]} : {items:[{id:'fixture0001',seconds:1800}],hosts:['https://audio.example']}});
const now=Date.now, originalInterval=globalThis.setInterval, originalClear=globalThis.clearInterval;
let clock=10000, tick=null;
Date.now=()=>clock;
globalThis.setInterval=(fn)=>{tick=fn;return 1;};
globalThis.clearInterval=()=>{};
try {
  const {tape,loadTapeList}=await import('../src/youtube.js');
  const {radio}=await import('../src/radio.js');
  const {fadeOutRoom,cancelRoomFade,roomFading}=await import('../src/room-audio.js');
  await loadTapeList();
  tape.volume(70); radio.volume(60);
  await tape.play(); // Long video uses the embedded YouTube player.
  let frame=document.querySelector('#ct-music-stage iframe');
  assert.ok(frame, 'The long collection track is in an iframe');
  const commands=[];
  frame.contentWindow.postMessage=(message,origin)=>commands.push({message:JSON.parse(message),origin});
  const lastVolume=()=>commands.filter(c=>c.message.func==='setVolume').at(-1)?.message.args[0];
  let finished=0;
  fadeOutRoom({onDone:()=>finished++});
  assert.equal(roomFading(),true);
  clock+=2500; tick();
  assert.ok(lastVolume()>0 && lastVolume()<70, 'The YouTube player is quieter halfway through');
  assert.ok(document.querySelector('#ct-tape').volume>0 && document.querySelector('#ct-tape').volume<.7, 'The audio fallback fades too');
  assert.ok(document.querySelector('#ct-radio').volume>0 && document.querySelector('#ct-radio').volume<.6, 'Radio also fades');
  assert.equal(pauses.length,1, 'Neither source is paused by the fade before its end'); // Starting a long frame stands down the tape audio element.
  assert.equal(finished,0);
  const halfway=lastVolume();
  window.dispatchEvent(new window.MessageEvent('message',{origin:'https://www.youtube.com',source:frame.contentWindow,data:JSON.stringify({event:'onReady'})}));
  assert.equal(lastVolume(),halfway,'A late-ready iframe receives the current faded volume');
  assert.equal(commands.at(-1).origin,'https://www.youtube.com');
  window.dispatchEvent(new window.MessageEvent('message',{origin:'https://www.youtube.com',source:window,data:JSON.stringify({event:'onReady'})}));
  assert.equal(lastVolume(),halfway,'Other YouTube frames cannot control the collection');
  clock+=2500; tick();
  assert.equal(lastVolume(),0,'The iframe reaches silence before it is removed');
  assert.equal(finished,1); assert.equal(roomFading(),false);
  assert.ok(pauses.includes('ct-radio') && pauses.filter(id=>id==='ct-tape').length>=2);
  assert.equal(tape.level(),70); assert.equal(radio.level(),60);
  assert.equal(document.querySelector('#ct-music-stage iframe'),null);

  await tape.play(); frame=document.querySelector('#ct-music-stage iframe');
  const restored=[]; frame.contentWindow.postMessage=message=>restored.push(JSON.parse(message));
  fadeOutRoom(); clock+=1000; tick(); cancelRoomFade();
  assert.equal(roomFading(),false);
  assert.equal(tape.level(),70,'Re-entering restores the original level');
  assert.equal(restored.filter(c=>c.func==='setVolume').at(-1).args[0],70);
  assert.equal(tape.playing(),true,'Cancelling the fade does not stop playback');
  await tape.preferAudio();
  assert.equal(tape.mode(),'audio','The collection also supports an audio-element transport');
  const beforeAudioPause=pauses.filter(id=>id==='ct-tape').length;
  fadeOutRoom(); clock+=2500; tick();
  assert.ok(document.querySelector('#ct-tape').volume>0 && document.querySelector('#ct-tape').volume<.7,'Playing audio fades progressively too');
  assert.equal(pauses.filter(id=>id==='ct-tape').length,beforeAudioPause,'Audio playback remains until the end of the fade');
  clock+=2500; tick();
  assert.equal(pauses.filter(id=>id==='ct-tape').length,beforeAudioPause+1);
  console.log('Music room: iframe and audio volume fade, readiness, source isolation, stop and cancellation passed');
} finally {
  Date.now=now; globalThis.setInterval=originalInterval; globalThis.clearInterval=originalClear; dom.window.close();
}
process.exit(0);
