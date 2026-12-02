import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io } from 'socket.io-client';
import { openSessionStore } from '../server/durable-sessions.mjs';

// A small RESP fixture stands in for Redis. Its state outlives both backend
// processes, while actual provider OAuth responses are mocked separately.
const data = new Map();
const sockets = new Set();
function parse(buffer) {
  const first = buffer.indexOf('\r\n');
  if (first < 0 || buffer[0] !== 42) return null;
  const count = Number(buffer.subarray(1, first).toString());
  let pos = first + 2; const parts = [];
  for (let i = 0; i < count; i++) {
    const end = buffer.indexOf('\r\n', pos);
    if (end < 0 || buffer[pos] !== 36) return null;
    const size = Number(buffer.subarray(pos + 1, end).toString());
    const start = end + 2;
    if (buffer.length < start + size + 2) return null;
    parts.push(buffer.subarray(start, start + size).toString()); pos = start + size + 2;
  }
  return { parts, pos };
}
const integer = n => `:${n}\r\n`;
const bulk = value => value == null ? '$-1\r\n' : `$${Buffer.byteLength(value)}\r\n${value}\r\n`;
function command(parts) {
  const [raw, ...args] = parts; const cmd = raw.toUpperCase();
  if (cmd === 'CLIENT' || cmd === 'PING') return '+OK\r\n';
  const key = args[0]; let item = data.get(key);
  if (item && item.expires <= Date.now()) { data.delete(key); item = null; }
  if (cmd === 'GET') return bulk(item?.value);
  if (cmd === 'SET') {
    const exIndex = args.findIndex(x => x.toUpperCase() === 'EX');
    const seconds = exIndex < 0 ? 86400 : Number(args[exIndex + 1]);
    data.set(key, { value: args[1], expires: Date.now() + seconds * 1000 }); return '+OK\r\n';
  }
  if (cmd === 'EXPIRE') { if (!item) return integer(0); item.expires = Date.now() + Number(args[1]) * 1000; return integer(1); }
  if (cmd === 'PTTL') return integer(item ? Math.max(0, item.expires - Date.now()) : -2);
  if (cmd === 'DEL') { let removed = 0; for (const k of args) removed += data.delete(k) ? 1 : 0; return integer(removed); }
  return `-ERR unknown test command ${cmd}\r\n`;
}
const redis = createServer(socket => {
  sockets.add(socket); socket.on('close', () => sockets.delete(socket));
  let buffer = Buffer.alloc(0);
  socket.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) { const result = parse(buffer); if (!result) break; buffer = buffer.subarray(result.pos); socket.write(command(result.parts)); }
  });
});
await new Promise(resolve => redis.listen(0, '127.0.0.1', resolve));
const url = `redis://127.0.0.1:${redis.address().port}`;
const temp = mkdtempSync(join(tmpdir(), 'ct-durable-'));
let child;
async function backend() {
  const server = createServer(); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port; await new Promise(resolve => server.close(resolve));
  const process = spawn(globalThis.process.execPath, ['--import', './checks/mock-anilist.mjs', 'server/index.mjs'], { env: {
    ...globalThis.process.env, NODE_ENV: 'production', API_PORT: String(port), PORT: String(port), HOST: '127.0.0.1',
    PUBLIC_ORIGIN: 'https://test-site.netlify.app', ANILIST_CLIENT_ID: 'test-client', ANILIST_CLIENT_SECRET: 'test-secret',
    MAL_CLIENT_ID: 'test-mal-client', MAL_CLIENT_SECRET: 'test-mal-secret', SESSION_SECRET: 'test-only-secret',
    SITE_PASSWORD: 'test-only-password', SERVE_FRONTEND: 'false', REDIS_URL: url, SESSION_FILE: join(temp, 'sessions.json'),
  }, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = ''; process.stdout.on('data', d => { logs += d; }); process.stderr.on('data', d => { logs += d; });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error(`Backend did not start: ${logs}`)), 15000);
    process.stdout.on('data', d => { if (d.toString().includes('Crystal Tears API')) { clearTimeout(timeout); resolve(); } });
    process.once('exit', code => { clearTimeout(timeout); reject(Error(`Backend exited ${code}: ${logs}`)); });
  });
  return { process, port };
}
async function stop(server) {
  await new Promise((resolve, reject) => { server.process.once('exit', code => code === 0 ? resolve() : reject(Error(`Backend exited ${code}`))); server.process.kill('SIGTERM'); });
}
let cookie = '';
async function call(port, path, options = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, { redirect: 'manual', ...options, headers: {
    Cookie: cookie, 'Content-Type': 'application/json', 'X-Forwarded-Proto': 'https', ...options.headers,
  } });
  const set = res.headers.getSetCookie().find(value => value.startsWith('ct.sid='));
  if (set) cookie = set.split(';')[0];
  return res;
}
try {
  await assert.rejects(openSessionStore({ url: 'https://invalid.test', log() {} }), /redis:\/\/ or rediss/);
  let destroyed = false;
  await assert.rejects(openSessionStore({ url, log() {}, makeClient: () => ({ on() {}, async connect() { throw Error('secret-bearing connection error'); }, destroy() { destroyed = true; } }) }), /refusing to start with temporary sessions/);
  assert(destroyed, 'an unavailable configured store is closed instead of silently using temporary sessions');
  child = await backend();
  let access = await (await call(child.port, '/api/access')).json();
  assert.equal((await call(child.port, '/api/access/unlock', { method: 'POST', headers: { 'X-CSRF-Token': access.csrf }, body: JSON.stringify({ password: 'test-only-password' }) })).status, 200);
  for (const provider of ['auth', 'mal-auth']) {
    const login = await call(child.port, `/api/${provider}/login?animeId=5114`);
    const state = new URL(login.headers.get('location')).searchParams.get('state');
    assert.equal((await call(child.port, `/api/${provider}/callback?code=test&state=${state}`)).status, 302);
  }
  assert.equal((await (await call(child.port, '/api/auth/me')).json()).user.name, 'Test Viewer');
  assert.equal((await (await call(child.port, '/api/mal-auth/me')).json()).user.name, 'Test MAL Viewer');
  assert(!cookie.includes('test-server-only-token') && !cookie.includes('test-mal-server-only-token'), 'the browser only holds a session identifier');
  const originalCookie = cookie;
  await stop(child); child = null;
  child = await backend();
  assert.equal((await (await call(child.port, '/api/access')).json()).allowed, true);
  let me = await (await call(child.port, '/api/auth/me')).json();
  assert.equal(me.user.name, 'Test Viewer', 'AniList survives backend replacement');
  assert.equal((await (await call(child.port, '/api/mal-auth/me')).json()).user.name, 'Test MAL Viewer', 'MAL survives backend replacement');
  // Simulate a rolling session whose persisted cookie date is old but whose
  // Redis TTL was refreshed by touch; the real-time ticket must still work.
  const activeEntry = [...data.values()].find(row => JSON.parse(row.value).viewer?.name === 'Test Viewer');
  assert(activeEntry);
  const stored = JSON.parse(activeEntry.value); stored.cookie.expires = new Date(Date.now() - 1000).toISOString(); activeEntry.value = JSON.stringify(stored);
  const ticketResponse = await call(child.port, '/api/rooms/ticket', { method: 'POST', headers: { 'X-CSRF-Token': me.csrf }, body: '{}' });
  assert.equal(ticketResponse.status, 200);
  const { ticket } = await ticketResponse.json();
  const socket = io(`http://127.0.0.1:${child.port}`, { auth: { ticket }, transports: ['websocket'], reconnection: false, extraHeaders: { Origin: 'https://test-site.netlify.app' } });
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Socket timed out')), 5000);
      socket.once('connect', () => { clearTimeout(timeout); resolve(); });
      socket.once('connect_error', error => { clearTimeout(timeout); reject(error); });
    });
  } finally { socket.disconnect(); }
  assert.equal((await call(child.port, '/api/auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': me.csrf }, body: '{}' })).status, 200);
  const afterLogout = await (await call(child.port, '/api/auth/me')).json();
  assert.equal(afterLogout.user, null);
  assert.equal((await (await call(child.port, '/api/mal-auth/me')).json()).user.name, 'Test MAL Viewer', 'logging out of one provider preserves the other');
  const currentCookie = cookie; cookie = originalCookie;
  assert.equal((await call(child.port, '/api/auth/me')).status, 401, 'old rotated session cookie cannot restore the logged-out session');
  cookie = currentCookie;
  assert.equal((await call(child.port, '/api/mal-auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': afterLogout.csrf }, body: '{}' })).status, 200);
  assert.equal((await (await call(child.port, '/api/mal-auth/me')).json()).user, null);
  await stop(child); child = null;
  console.log('Durable sessions: Redis protocol fixture, OAuth restore after backend restart, rotation and independent logout passed');
} finally {
  if (child) await stop(child).catch(() => {});
  for (const socket of sockets) socket.destroy();
  await new Promise(resolve => redis.close(resolve));
  rmSync(temp, { recursive: true, force: true });
}
