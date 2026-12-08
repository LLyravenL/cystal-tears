import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { installMusic, tapeIds } from '../server/music.mjs';

// The initial response must not wait for the remote playlist cache or any network call.
const routes = new Map();
installMusic({ get: (path, handler) => routes.set(path, handler) }, {
  cached: () => { throw new Error('fast path must not fetch the playlist'); },
  asyncRoute: fn => fn,
});
let initial;
await routes.get('/api/music/tape')({ query: { initial: '1' } }, { json: body => { initial = body; return body; } });
assert.equal(initial.count, tapeIds().length);
assert.equal(initial.items[0].id, tapeIds()[0]);
assert.ok(initial.hosts.length, 'the fast list includes audio hosts');

const dom = new JSDOM('<audio id="ct-tape"></audio><div id="ct-music-stage"></div>', { url: 'https://example.test/' });
for (const key of ['window', 'document', 'CustomEvent', 'location']) globalThis[key] = dom.window[key];
let plays = 0;
dom.window.HTMLMediaElement.prototype.pause = function () {};
dom.window.HTMLMediaElement.prototype.play = function () { plays++; return Promise.resolve(); };
const response = body => ({ ok: true, json: async () => body });
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
let finishFull;
const full = new Promise(resolve => { finishFull = resolve; });
globalThis.fetch = async url => {
  if (String(url).includes('/meta')) return response({ results: [] });
  if (String(url).includes('?initial=1')) return response({ items: [{ id: 'fixture0001' }, { id: 'fixture0002' }], hosts: ['https://audio.example'] });
  return full;
};
const random = Math.random;
Math.random = () => 0;
try {
  const { tape, loadTapeList } = await import('../src/youtube.js?startup');
  await loadTapeList();
  assert.equal(tape.count(), 2, 'local list is ready while the full playlist is still pending');
  await tape.prepare();
  const audio = document.getElementById('ct-tape');
  const prepared = audio.getAttribute('src');
  assert.ok(prepared.includes('fixture0001'), 'selected audio is preloaded before play');
  assert.equal(audio.preload, 'metadata');
  assert.equal(plays, 0, 'preloading never starts sound');
  await tape.play();
  await tick();
  assert.equal(plays, 1, 'play starts without waiting for the full playlist');
  assert.equal(audio.getAttribute('src'), prepared, 'the prepared source is not reloaded on play');
  finishFull(response({ items: [{ id: 'fixture0001', title: 'Track title', seconds: 240 }, { id: 'fixture0003', title: 'Playlist-only' }], hosts: ['https://other.example'] }));
  await tick();
  assert.equal(tape.count(), 3, 'playlist-only tracks are added when the remote list arrives');
  assert.equal(tape.current().id, 'fixture0001', 'background update does not interrupt the selected track');
  assert.equal(tape.current().title, 'Track title', 'metadata is merged');
  assert.equal(new Set(tape.items().map(x => x.id)).size, 3, 'playlist overlap is not duplicated');
  tape.pause();

  // If someone changes source while the initial list is pending, the old play must not start later.
  let finishInitial;
  const pending = new Promise(resolve => { finishInitial = resolve; });
  globalThis.fetch = async url => String(url).includes('/meta') ? response({ results: [] }) : pending;
  const other = await import('../src/youtube.js?startup-cancel');
  const before = plays;
  const pendingPlay = other.tape.play();
  other.tape.pause();
  finishInitial(response({ items: [{ id: 'fixture0001' }], hosts: ['https://audio.example'] }));
  assert.equal(await pendingPlay, false);
  assert.equal(plays, before, 'cancelled play does not start after changing source');

  // A known long mix prewarms its frame and sends play to that same frame.
  globalThis.fetch = async url => String(url).includes('/meta') ? response({ results: [] })
    : String(url).includes('?initial=1') ? response({ items: [{ id: 'fixture0004', seconds: 1800 }], hosts: ['https://audio.example'] })
      : new Promise(() => {});
  const long = await import('../src/youtube.js?startup-long');
  await long.loadTapeList();
  await long.tape.prepare();
  const frame = document.querySelector('#ct-music-stage iframe');
  assert.ok(frame, 'long mix frame is booted silently');
  const commands = [];
  frame.contentWindow.postMessage = value => commands.push(JSON.parse(value));
  await long.tape.play();
  assert.equal(document.querySelector('#ct-music-stage iframe'), frame, 'prewarmed long mix is reused');
  assert.ok(commands.some(command => command.func === 'playVideo'), 'play is sent to the ready frame');
  long.tape.pause();
  console.log('PASS: immediate local collection, idle preload, asynchronous playlist merge, cancellation and long-mix startup');
} finally {
  Math.random = random;
  dom.window.close();
}
process.exit(0);
