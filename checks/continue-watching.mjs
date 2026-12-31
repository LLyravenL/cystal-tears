// Continue Watching follows the synced list status: Completed/Dropped/Paused/Planning
// titles leave the shelf, Watching/Rewatching and unsynced titles stay, and ids are
// matched within their own namespace (a MAL number never matches an AniList number).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { continueWatchingItems, mergeProfileEntries } from '../src/profile-local.js';
import { getAniListId } from '../src/id-mapper.js';

const MAL = 52991, ANI = 154587; // a title whose MAL and AniList numbers differ
assert.equal(getAniListId(MAL), ANI, 'test pair sanity');

const history = [
  { id: MAL, idAniList: ANI, episode: 3 },
  { id: 21, idAniList: 21, episode: 2 },
  { id: 999999, idAniList: 888888, episode: 1 },
];
const aniEntry = (status, ani = ANI, mal = MAL) => ({ status, media: { id: ani, idMal: mal } });

// Every non-watching synced status removes the card; watching/rewatching keep it.
for (const status of ['COMPLETED', 'DROPPED', 'PAUSED', 'PLANNING']) {
  const visible = continueWatchingItems(history, [aniEntry(status)], 'anilist');
  assert.deepEqual(visible.map((i) => i.id), [21, 999999], `${status} leaves Continue Watching`);
}
for (const status of ['CURRENT', 'REPEATING']) {
  const visible = continueWatchingItems(history, [aniEntry(status)], 'anilist');
  assert.equal(visible.length, 3, `${status} stays in Continue Watching`);
}
// No synced entry, or a status-less synced entry, leaves local history alone (guests too).
assert.equal(continueWatchingItems(history, [], 'anilist').length, 3, 'unsynced titles stay');
assert.equal(continueWatchingItems(history, [aniEntry(null)], 'anilist').length, 3, 'status-less entry stays');
// MAL profiles key entries by MAL id: a dropped MAL entry hides the same card.
const malVisible = continueWatchingItems(history, [{ status: 'DROPPED', media: { id: MAL, idMal: MAL } }], 'mal');
assert.deepEqual(malVisible.map((i) => i.id), [21, 999999], 'MAL dropped hides the card');
// Namespace guard: an AniList entry whose id happens to equal the title's MAL number is a
// different title and must not hide this card.
const wrongNamespace = continueWatchingItems(history, [{ status: 'COMPLETED', media: { id: MAL, idMal: null } }], 'anilist');
assert.equal(wrongNamespace.length, 3, 'MAL and AniList numbers are never crossed');
// An explicit local Completed edit wins over a stale Watching profile entry (same merge the
// Profile page shows), so the card leaves as soon as the editor saves.
const merged = mergeProfileEntries(
  [aniEntry('CURRENT')],
  [{ id: MAL, idMal: MAL, idAniList: ANI, status: 'COMPLETED', statusSource: 'local', progress: 12, score: 9 }],
  'anilist',
);
assert.deepEqual(continueWatchingItems(history, merged, 'anilist').map((i) => i.id), [21, 999999], 'local completed edit hides the card');

// The home shelf renders the filtered list, not the raw history.
const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
assert.match(app, /<HistoryShelf items=\{continueWatching\}/, 'shelf uses the status-filtered items');
assert.match(app, /continueWatchingItems\(\s*history,\s*mergeProfileEntries\(account\.entries/, 'filter reads the merged synced entries');

console.log('continue-watching: synced Completed/Dropped/Paused/Planning leave the shelf, Watching/Rewatching and unsynced stay, namespaces respected');
