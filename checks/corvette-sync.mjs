import assert from 'node:assert/strict';
import { attachCorvetteSync } from '../src/corvette-sync.js';
import { canPublishPlayback } from '../server/corvette-playback.mjs';
class Video extends EventTarget {
  readyState = 1; currentTime = 0; duration = 1500; paused = true; ended = false;
  play() { this.paused = false; this.dispatchEvent(new Event('play')); return Promise.resolve(); }
  pause() { this.paused = true; this.dispatchEvent(new Event('pause')); }
}
const identity = { animeId: 21, episode: 1, variant: 'sub' };
const selection = { type: 'anime', provider: 'corvette', ...identity };
assert.equal(canPublishPlayback(selection, identity), true);
for (const mismatch of [{ episode: 2 }, { animeId: 22 }, { variant: 'dub' }]) assert.equal(canPublishPlayback(selection, { ...identity, ...mismatch }), false);
assert.equal(canPublishPlayback({ ...selection, provider: 'bugatti' }, identity), false);
assert.equal(canPublishPlayback({ type: 'youtube' }, {}), true);
let clock = 100, state = { playing: false, time: 0, updatedAt: 1, serverTime: 1 }, publications = 0;
const host = new Video(), guest = new Video();
const hostSync = attachCorvetteSync(host, { isHost: true, getPlayback: () => state, identity, now: () => clock, publish: data => { publications++; state = { ...data, updatedAt: clock, serverTime: clock }; } });
const guestSync = attachCorvetteSync(guest, { isHost: false, getPlayback: () => state, identity, now: () => clock, publish: () => assert.fail('Guest published') });
try {
  host.currentTime = 123; await host.play(); guestSync.apply();
  assert.equal(guest.currentTime, 123); assert.equal(guest.paused, false);
  host.currentTime = 210; host.pause(); guestSync.apply();
  assert.equal(guest.currentTime, 210); assert.equal(guest.paused, true);
  host.currentTime = 400; host.dispatchEvent(new Event('seeked')); guestSync.apply();
  assert.equal(guest.currentTime, 400);
  await host.play(); guestSync.apply(); clock += 5000; guestSync.apply();
  assert.equal(guest.currentTime, 405, 'playing target advances using local monotonic time');
  assert.ok(publications >= 4);
  let blocked = false;
  guest.paused = true; guest.play = () => Promise.reject(Error('autoplay blocked'));
  const blockedSync = attachCorvetteSync(guest, { isHost: false, getPlayback: () => state, identity, publish() {}, now: () => clock, onBlocked: () => { blocked = true; } });
  await Promise.resolve(); assert.equal(blocked, true); blockedSync.destroy();
} finally { hostSync.destroy(); guestSync.destroy(); }
console.log('PASS: controlled video host play/pause/seek, guest drift correction, no guest publication, autoplay handling and selection guards (not live cross-device certification)');
