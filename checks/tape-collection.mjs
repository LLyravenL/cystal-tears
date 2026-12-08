import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mergeTapeList, tapeIds } from '../server/music.mjs';

const data = JSON.parse(readFileSync(new URL('../data/tape.json', import.meta.url), 'utf8'));
const ids = data.ids;
assert.ok(ids.length >= 400, 'the original collection and new additions are retained');
assert.ok(ids.every(id => /^[\w-]{11}$/.test(id)), 'every entry is a YouTube video ID');
assert.equal(new Set(ids).size, ids.length, 'the stored collection has no duplicate video IDs');
assert.deepEqual(tapeIds({}), ids, 'offline collection loads all stored IDs in order');
for (const id of ['HAgf3DjYmDo', 'kdE7kdmxwTc', '5uKgrClOU_E', 'w-X_4Ytgncs']) {
  assert.ok(ids.includes(id), `collection includes ${id}`);
}
const playlist = [
  { id: 'kdE7kdmxwTc', title: 'Existing playlist metadata' },
  { id: 'kdE7kdmxwTc', title: 'Duplicate' },
  { id: 'abcdefghijk', title: 'Playlist-only track' },
];
const merged = mergeTapeList(playlist, ids);
assert.equal(merged.filter(item => item.id === 'kdE7kdmxwTc').length, 1, 'overlaps occur only once');
assert.equal(merged[0].title, 'Existing playlist metadata', 'existing playlist metadata is preserved');
assert.ok(ids.every(id => merged.some(item => item.id === id)), 'all local entries remain in the playlist union');
assert.equal(merged.length, ids.length + 1, 'unique playlist-only tracks are preserved too');
console.log('PASS: music collection retains additions, deduplicates IDs, and preserves playlist metadata');
