import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { HOURGLASS_SOUNDTRACK } from '../src/vn-hourglass-soundtrack.js';
import { soundtrackFor, VISUAL_NOVELS } from '../src/visual-novels.js';
import { createVnPlaylistAudio } from '../src/vn-playlist-audio.js';

const dom=new JSDOM('',{url:'https://example.test'});
globalThis.window=dom.window;
globalThis.document=dom.window.document;
const instances=[];
class FakeAudio extends window.EventTarget {
  constructor(src){super();this.src=src;this.volume=1;this.paused=true;this.calls=0;instances.push(this);}
  play(){this.paused=false;this.calls++;return Promise.resolve();}
  pause(){this.paused=true;}
  removeAttribute(name){if(name==='src')this.src='';}
  load(){}
}
globalThis.Audio=FakeAudio;
const album=soundtrackFor(VISUAL_NOVELS.find(n=>n.id==='hourglass-of-summer'));
assert.equal(album,HOURGLASS_SOUNDTRACK,'Hourglass title uses the selected album');
assert.equal(album.length,38);
for(let i=0;i<38;i++) assert.match(album[i],new RegExp(`^https://vgmtreasurechest\\.com/soundtracks/natsuiro-no-sunadokei-ps2-gamerip-2002/[a-z]{8}/${String(i+1).padStart(2,'0')}\\.mp3$`));
const music=createVnPlaylistAudio(album), media=instances[0];
music.volume=.35;
assert.equal(media.volume,.35);
await music.play();
assert.equal(media.src,album[0]);
assert.equal(media.paused,false);
for(let i=1;i<38;i++){
  media.dispatchEvent(new window.Event('ended')); await Promise.resolve();
  assert.equal(media.src,album[i],`track ${i+1} automatically follows the previous one`);
  assert.equal(media.volume,.35,'volume is retained');
}
media.dispatchEvent(new window.Event('ended')); await Promise.resolve();
assert.equal(media.src,album[0],'last track loops to the beginning');
assert.equal(media.calls,39);
music.pause(); media.dispatchEvent(new window.Event('ended'));
assert.equal(media.calls,39,'an ended event after leaving never starts another song');
let errors=0;
music.addEventListener('error',()=>errors++);
media.dispatchEvent(new window.Event('error'));assert.equal(errors,1,'a host failure is reported to the existing audio cleanup');
music.destroy(); media.dispatchEvent(new window.Event('ended'));media.dispatchEvent(new window.Event('error'));
assert.equal(media.paused,true);assert.equal(media.src,'');assert.equal(media.calls,39);assert.equal(errors,1,'listeners are removed on exit');
dom.window.close();
console.log('Hourglass soundtrack: 38 direct tracks, ordered advance, whole-album loop and cleanup passed');
