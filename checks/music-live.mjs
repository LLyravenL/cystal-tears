import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { livePosition, clockText, remainingText } from '../src/music.js';

// Execute the real gateway against a controllable socket and clock, without network access.
const sockets = [], timeouts = [], intervals = [];
class Socket {
  constructor() { this.handlers = {}; this.sent = []; sockets.push(this); }
  addEventListener(name, fn) { this.handlers[name] = fn; }
  send(data) { this.sent.push(JSON.parse(data)); }
  close() { this.handlers.close?.(); }
  message(data) { this.handlers.message({ data: JSON.stringify(data) }); }
}
const timer = (list) => (fn, ms) => { const t = { fn, ms, unref() {} }; list.push(t); return t; };
const clear = (t) => { if (t) t.cleared = true; };
const source = readFileSync(new URL('../server/moe-gateway.mjs', import.meta.url), 'utf8')
  .replace('import WebSocket from "ws";', '').replaceAll('export ', '');
const context = vm.createContext({ WebSocket: Socket, Date, setTimeout: timer(timeouts), clearTimeout: clear,
  setInterval: timer(intervals), clearInterval: clear });
vm.runInContext(source + '\nconnect();', context);
assert.equal(sockets.length, 1);
sockets[0].message({ op: 0, d: { heartbeat: 45000 } });
assert.equal(sockets[0].sent[0].op, 9);
assert.equal(intervals[0].ms, 45000);
intervals[0].fn();
assert.equal(sockets[0].sent.length, 2, 'heartbeats continue without another HELLO');
sockets[0].message({ op: 1, t: 'TRACK_UPDATE', d: { song: { title: 'First' } } });
assert.equal(vm.runInContext('moeState().title', context), 'First');
// LISTEN.moe's gateway names the scheduled end startTime; duration is in seconds.
const end = Date.now() + 120000;
sockets[0].message({ op: 1, t: 'TRACK_UPDATE_REQUEST', d: { startTime: new Date(end).toISOString(), song: { title: 'Timed', duration: 180 } } });
let timing = vm.runInContext('moeState()', context);
assert.equal(timing.startedAt, end - 180000);
assert.equal(timing.endsAt, end);
const fetchedAt = end - 120000;
let position = livePosition({ startedAt: timing.startedAt, endsAt: timing.endsAt, fetchedAt, receivedAt: fetchedAt }, fetchedAt + 10000);
assert.deepEqual(position, { elapsed: 70000, duration: 180000 }, 'ring tracks the broadcast from its real start');
assert.equal(clockText(position.elapsed / 1000), '1:10');
assert.equal(remainingText((position.duration - position.elapsed) / 1000), '-1:50');
sockets[0].message({ op: 1, t: 'QUEUE_UPDATE', d: { queue: [] } });
assert.equal(vm.runInContext('moeState().endsAt', context), end, 'queue updates retain timing');
sockets[0].message({ op: 1, t: 'TRACK_UPDATE', d: { song: { title: 'Unknown', duration: 180 } } });
timing = vm.runInContext('moeState()', context);
assert.equal(timing.startedAt, 0, 'missing timing cannot reuse the previous song');
assert.equal(timing.endsAt, 0);
sockets[0].message({ op: 1, t: 'TRACK_UPDATE', d: { startTime: 'bad date', song: { title: 'Invalid', duration: 180 } } });
assert.equal(vm.runInContext('moeState().endsAt', context), 0, 'invalid timestamps are ignored');
sockets[0].message({ op: 1, t: 'TRACK_UPDATE', d: { startTime: new Date(end).toISOString(), song: { title: 'Invalid duration', duration: -1 } } });
assert.equal(vm.runInContext('moeState().startedAt', context), 0, 'invalid durations are ignored');
const musicServer = readFileSync(new URL('../server/music.mjs', import.meta.url), 'utf8');
assert.ok(musicServer.includes('startedAt: moe.startedAt || 0') && musicServer.includes('endsAt: moe.endsAt || 0'), 'HTTP station response exposes timing');
sockets[0].close();
assert.equal(intervals[0].cleared, true);
const retry = timeouts.findLast(t => t.ms === 10000);
retry.fn();
assert.equal(sockets.length, 2, 'retry actually opens a socket despite started guard');
sockets[1].message({ op: 1, t: 'TRACK_UPDATE', d: { song: { title: 'Second' } } });
assert.equal(vm.runInContext('moeState().title', context), 'Second', 'metadata updates after reconnect');
const page = readFileSync(new URL('../src/MusicPage.jsx', import.meta.url), 'utf8');
assert.ok(page.includes('_=${Date.now()}'), 'old XHR caches cannot freeze now-playing');
assert.ok(page.includes('window.addEventListener("online", wake)'));
assert.ok(page.includes('document.addEventListener("visibilitychange", wake)'));
assert.ok(page.includes('clockText(position.elapsed / 1000)') && page.includes('remainingText((position.duration - position.elapsed) / 1000)'), 'live labels convert milliseconds to seconds');
assert.ok(page.includes('setArt([station.cover])'), 'station art bypasses catalogue lookups');
assert.ok(page.includes('opacity: readyFor === src ? 1 : 0'), 'failed pictures remain invisible');
assert.ok(!page.includes('onListenMoe('), 'only one authoritative metadata source');
console.log('PASS: live gateway heartbeats, reconnect, fresh polling, wake recovery and artwork guards');
