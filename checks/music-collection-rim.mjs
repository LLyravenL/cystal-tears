import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<audio id="ct-tape"></audio><div id="ct-music-stage"></div>', { url: 'https://example.test/' });
for (const key of ['window', 'document', 'CustomEvent', 'location']) globalThis[key] = dom.window[key];
dom.window.HTMLMediaElement.prototype.pause = function () {};
dom.window.HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
const audio = document.querySelector('audio');
let elapsed = 0, duration = 0;
Object.defineProperty(audio, 'currentTime', { get: () => elapsed, set: value => { elapsed = value; } });
Object.defineProperty(audio, 'duration', { get: () => duration });
globalThis.fetch = async url => ({ ok: true, json: async () => String(url).includes('/tape/meta')
  ? { results: [] } : { items: [{ id: 'fixture0001', seconds: 1800 }, { id: 'fixture0002', seconds: 300 }], hosts: ['https://audio.example'] } });
const random = Math.random;
Math.random = () => 0;
try {
  const { tape, loadTapeList } = await import('../src/youtube.js');
  await loadTapeList();
  await tape.play();
  let frame = document.querySelector('iframe');
  assert.ok(frame, 'a long mix starts in the YouTube iframe');
  const message = (source, origin, info) => window.dispatchEvent(new window.MessageEvent('message', {
    origin, source, data: JSON.stringify({ event: 'infoDelivery', info }),
  }));
  message(frame.contentWindow, 'https://www.youtube.com', { currentTime: 90, duration: 1800, playerState: 1 });
  assert.deepEqual(tape.position(), { elapsed: 90, duration: 1800 }, 'embed position comes from YouTube');
  message(frame.contentWindow, 'https://www.youtube.com', { currentTime: 120 });
  assert.deepEqual(tape.position(), { elapsed: 120, duration: 1800 }, 'partial reports retain duration');
  message(window, 'https://www.youtube.com', { currentTime: 999, duration: 1 });
  message(frame.contentWindow, 'https://untrusted.example', { currentTime: 999, duration: 1 });
  assert.equal(tape.position().elapsed, 120, 'unrelated frames and origins cannot change the clock');
  await tape.preferAudio();
  elapsed = 150; duration = 600;
  assert.deepEqual(tape.position(), { elapsed: 150, duration: 600 }, 'audio transport uses its own clock');
  tape.pause();
  assert.equal(tape.position().elapsed, 150, 'pause retains the audio position');
  tape.next();
  assert.deepEqual(tape.position(), { elapsed: 0, duration: 300 }, 'changing tracks cannot reuse old audio timing');
  await tape.play();
  elapsed = 30; duration = 300;
  assert.deepEqual(tape.position(), { elapsed: 30, duration: 300 }, 'new track uses new audio timing');
  tape.pause();
  const page = readFileSync(new URL('../src/MusicPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /<CollectionRim playing=\{playing\} trackId=\{track\?\.id\} \/>/, 'collection renders its own ring');
  assert.match(page, /const \{ elapsed, duration \} = tape\.position\(\)/, 'ring reads the active transport');
  console.log('PASS: collection rim timing follows iframe and audio, pauses and track changes safely');
} finally {
  Math.random = random;
  dom.window.close();
}
process.exit(0);
