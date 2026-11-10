import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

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
assert.ok(page.includes('setArt([station.cover])'), 'station art bypasses catalogue lookups');
assert.ok(page.includes('opacity: readyFor === src ? 1 : 0'), 'failed pictures remain invisible');
assert.ok(!page.includes('onListenMoe('), 'only one authoritative metadata source');
console.log('PASS: live gateway heartbeats, reconnect, fresh polling, wake recovery and artwork guards');
