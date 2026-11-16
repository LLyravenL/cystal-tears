import assert from 'node:assert/strict';
import { resolveCorvette } from '../src/corvette-resolve.js';
import { normalizeStreams } from '../server/corvette.mjs';
const options = { provider: 'gotaku', id: 154587, episode: 1, variant: 'sub', title: "Frieren: Beyond Journey's End" };
let calls = [], notices = 0;
const result = await resolveCorvette({ ...options, onFallback: () => notices++, request: async url => {
  calls.push(url);
  return { servers: url.includes('/gotaku/') ? [] : [{ url: 'https://cdn.example/master.m3u8' }] };
} });
assert.equal(result.source, 'anikoto'); assert.equal(result.fallback, true);
assert.equal(calls.length, 2); assert.equal(notices, 1);
assert.ok(calls[1].includes('/anikoto/154587/1?type=sub&title='));
assert.equal(new URL(calls[1], 'https://site.example').searchParams.get('title'), options.title);
for (const provider of ['gotaku', 'anikoto']) {
  calls = [];
  const data = await resolveCorvette({ ...options, provider, request: async url => { calls.push(url); return { servers: [{ url: 'https://cdn.example/master.m3u8' }] }; } });
  assert.equal(calls.length, 1); assert.equal(data.source, provider);
}
calls = [];
await resolveCorvette({ ...options, provider: 'aniwaves', request: async url => { calls.push(url); return { servers: [] }; } });
assert.equal(calls.length, 1, 'manual alternate sources are respected');
const empty = await resolveCorvette({ ...options, request: async () => ({ servers: [] }) });
assert.match(empty.message, /Gotaku and AniKoto/);
await assert.rejects(resolveCorvette({ ...options, request: async () => { throw Error('SITE_LOCKED'); } }), /SITE_LOCKED/);
const streams = normalizeStreams({ servers: [{ url: 'https://cdn.example/master.m3u8', type: 'sub', subtitles: [
  { url: 'https://cdn.example/subtitles/ara.vtt', lang: 'ar' },
  { url: 'https://cdn.example/preview/thumbnails.vtt', lang: 'und', label: 'English' },
  { url: 'https://cdn.example/subtitles/eng.vtt', lang: 'en' },
] }] }, 'sub');
assert.equal(streams[0].subtitles.length, 2);
assert.equal(streams[0].subtitles[0].lang, 'en');
console.log('PASS: Gotaku empty-result fallback, source preference, failure handling, title forwarding and real captions only');
