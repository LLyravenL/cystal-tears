import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act, useState } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { findProfileEntry, mergeProfileEntries } from '../src/profile-local.js';
import { readFileSync } from 'node:fs';

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.Image = dom.window.Image;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let remote = null;
let sent = null;
let sessions = { anilist: null, mal: null };
let failAnilistEntry = false;
let pendingMal = null;
const response = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
globalThis.fetch = async (url, opts = {}) => {
  const path = String(url);
  if (path === '/api/auth/me') return response({ user: sessions.anilist, csrf: 'token', configured: true });
  if (path === '/api/mal-auth/me') return response({ user: sessions.mal, csrf: 'token', configured: true });
  if (path.startsWith('/api/list-entry/') && failAnilistEntry) return response({ error: 'No OAuth list entry.' }, 503);
  if (path.startsWith('/api/mal/list-entry/')) {
    if (opts.method === 'PUT') { sent = JSON.parse(opts.body); return response({ entry: { ...remote, ...sent.changes } }); }
    if (pendingMal) return pendingMal;
    return response({ entry: remote, episodes: 12 });
  }
  return response({ entry: null, episodes: 12 });
};
window.fetch = globalThis.fetch;
const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
let root;
try {
  const { default: ListEditor } = await vite.ssrLoadModule('/src/ListEditor.jsx');
  const anime = { id: 101, idMal: 101, idAniList: 150, title: { english: 'Air' }, episodes: 12 };
  const profileRow = (status, provider = 'anilist') => ({ status, progress: 7, score: 8, repeat: 2, media: { id: provider === 'mal' ? 101 : 150, idMal: 101 } });
  const account = (provider, rows, loading = false) => ({ auth: { user: { provider, id: 9 }, loading: false }, entries: rows, listLoading: loading });
  root = createRoot(document.querySelector('#root'));
  const render = async (props) => act(async () => root.render(React.createElement(ListEditor, { key: props.testKey, anime, aniListId: 150, malId: 101, onClose() {}, ...props })));
  const value = (label) => document.querySelector(`[aria-label="${label}"]`).value;
  const change = async (label, newValue, proto) => act(async () => {
    const el = document.querySelector(`[aria-label="${label}"]`);
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, newValue);
    el.dispatchEvent(new window.Event('input', { bubbles: true }));
    el.dispatchEvent(new window.Event('change', { bubbles: true }));
  });

  await render({ testKey: 'title-logo', titleLogo: '/art/air-logo.webp' });
  assert.equal(document.querySelector('.title-sync-heading > small')?.textContent, 'MY LIST', 'show the badge fallback while the wordmark is loading');
  await act(async () => document.querySelector('.title-sync-logo').dispatchEvent(new window.Event('load')));
  assert(document.querySelector('.title-sync-logo').classList.contains('is-loaded'));
  assert.equal(document.querySelector('.title-sync-heading > small'), null, 'replace the badge text after the title logo loads');
  assert.equal(document.querySelector('#title-sync-heading').textContent, 'Air', 'keep the dialog title accessible when showing a logo');
  await render({ testKey: 'no-title-logo' });
  assert.equal(document.querySelector('.title-sync-heading > small')?.textContent, 'MY LIST', 'keep the My List label when no title logo exists');
  assert.equal(document.querySelector('.title-sync-name')?.textContent, 'Air', 'show the title as normal text when no logo is available');

  for (const status of ['COMPLETED', 'PLANNING', 'DROPPED', 'PAUSED', 'CURRENT', 'REPEATING']) {
    await render({ testKey: status, account: account('anilist', [profileRow(status)]), historyEntry: { episode: 10, updatedAt: 50 } });
    assert.equal(value('List status'), status, `read-only profile status ${status} is retained over watch history`);
    assert.equal(value('Watched episodes'), '7');
    assert.equal(value('Score out of 10'), '8', 'rating is imported from the profile');
    assert.equal(value('Rewatch count'), '2', 'AniList public profile provides its rewatch count');
  }
  await render({ testKey: 'mal', account: account('mal', [profileRow('COMPLETED', 'mal')]) });
  assert.equal(value('List status'), 'COMPLETED', 'MAL username profile works without an OAuth session');
  assert.equal(value('Score out of 10'), '8', 'MAL profile score is imported');
  assert.equal(value('Rewatch count'), '0', 'MAL public row does not supply the real rewatch count');
  assert.match(document.querySelector('.title-sync-field:has([aria-label="Rewatch count"])').textContent, /login/, 'explain MAL public profile limitation');
  await render({ testKey: 'other', account: account('anilist', [{ ...profileRow('COMPLETED'), media: { id: 101, idMal: 999 } }]) });
  assert.equal(value('List status'), 'PLANNING', 'different titles do not share status');
  assert.equal(findProfileEntry([{ media: { id: 101, idMal: 101 } }], 'mal', 999, 101), null, 'MAL IDs never match AniList IDs');

  sessions.anilist = { id: 9 };
  failAnilistEntry = true;
  await render({ testKey: 'connected-profile-no-oauth-entry', account: { ...account('anilist', []), listUpdated: Date.now() } });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  assert.equal(document.querySelector('.title-sync-feedback.error'), null, 'a connected profile with a successful profile-list read is not misreported because its separate OAuth entry is unavailable');
  failAnilistEntry = false;
  sessions.anilist = null;

  // A locally saved form from the old editor could contain Planning even though the
  // imported profile has a different status. Test every provider/status with real IDs.
  for (const provider of ['mal', 'anilist']) {
    for (const status of ['COMPLETED', 'CURRENT', 'PAUSED', 'DROPPED', 'REPEATING', 'PLANNING']) {
      const row = profileRow(status, provider);
      const localEntry = { idMal: 101, idAniList: 150, status: 'PLANNING', progress: 0, score: 0, repeat: 0, notes: 'keep my note' };
      await render({ testKey: `legacy-${provider}-${status}`, account: account(provider, [row]), localEntry });
      assert.equal(value('List status'), status, `${provider}: legacy Planning yields to profile ${status}`);
      assert.equal(value('Watched episodes'), '7', 'default progress yields to profile');
      assert.equal(value('Score out of 10'), '8');
      assert.equal(value('List note'), 'keep my note');
      assert.equal(mergeProfileEntries([row], [localEntry], provider)[0].status, status, 'Profile and editor show the same status');
    }
  }
  assert.equal(findProfileEntry([{ media: { id: 150, idMal: 999 } }], 'anilist', 101, 150), null, 'conflicting known MAL ID does not match a different title');
  assert.equal(findProfileEntry([{ media: { id: 150, idMal: null } }], 'anilist', 101, 150)?.media.id, 150, 'matching AniList ID works when the profile has no MAL ID');
  let savedStatus;
  const old = { idMal: 101, idAniList: 150, status: 'PLANNING', progress: 0, notes: 'note' };
  await render({ testKey: 'status-save', account: account('mal', [profileRow('COMPLETED', 'mal')]), localEntry: old, onSaveLocal: (_anime, form, meta) => { savedStatus = { ...form, ...meta }; } });
  await act(async () => document.querySelector('.title-sync-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  assert.equal(savedStatus.status, 'COMPLETED');
  assert.equal(savedStatus.statusSource, 'profile');
  assert.equal(savedStatus.progressSource, 'profile');
  assert.equal(savedStatus.notes, 'note');
  await render({ testKey: 'status-refreshed', account: account('mal', [profileRow('DROPPED', 'mal')]), localEntry: savedStatus, onSaveLocal: (_anime, form, meta) => { savedStatus = { ...form, ...meta }; } });
  assert.equal(value('List status'), 'DROPPED', 'profile-sourced status follows a later profile update');
  await change('List status', 'PLANNING', window.HTMLSelectElement.prototype);
  await act(async () => document.querySelector('.title-sync-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  assert.equal(savedStatus.statusSource, 'local');
  await render({ testKey: 'status-explicit', account: account('mal', [profileRow('DROPPED', 'mal')]), localEntry: savedStatus });
  assert.equal(value('List status'), 'PLANNING', 'a deliberate local change remains editable and saved');
  const lateLocal = { ...old };
  await render({ testKey: 'status-late', account: account('anilist', [], true), localEntry: lateLocal });
  await change('List note', 'typing during profile load', window.HTMLTextAreaElement.prototype);
  await render({ testKey: 'status-late', account: account('anilist', [profileRow('COMPLETED')]), localEntry: lateLocal });
  assert.equal(value('List status'), 'COMPLETED');
  assert.equal(value('List note'), 'typing during profile load');
  await render({ testKey: 'status-touched-late', account: account('anilist', [], true), localEntry: lateLocal });
  await change('List status', 'PAUSED', window.HTMLSelectElement.prototype);
  await render({ testKey: 'status-touched-late', account: account('anilist', [profileRow('COMPLETED')]), localEntry: lateLocal });
  assert.equal(value('List status'), 'PAUSED', 'late profile data never overwrites a status being edited');

  await render({ testKey: 'local', localEntry: { status: 'DROPPED', statusSource: 'local', progress: 2, score: 3, repeat: 0, notes: 'local' }, account: account('anilist', [profileRow('COMPLETED')]) });
  assert.equal(value('List status'), 'DROPPED', 'the locally overlaid Profile value remains authoritative');
  assert.equal(value('List note'), 'local');
  await render({ testKey: 'old-zero', localEntry: { status: 'COMPLETED', score: 0, notes: 'kept' }, account: account('anilist', [profileRow('COMPLETED')]) });
  assert.equal(value('Score out of 10'), '8', 'a stale local default does not hide the profile rating');
  assert.equal(value('List note'), 'kept', 'local notes remain intact');
  const localZero = { idMal: 101, status: 'COMPLETED', score: 0 };
  assert.equal(mergeProfileEntries([profileRow('COMPLETED')], [localZero], 'anilist')[0].score, 8, 'Profile displays the same imported rating');
  assert.equal(mergeProfileEntries([profileRow('COMPLETED')], [{ ...localZero, scoreSource: 'local' }], 'anilist')[0].score, 0, 'an explicit local zero is respected');
  let explicitSaved;
  await render({ testKey: 'set-zero', localEntry: localZero, account: account('anilist', [profileRow('COMPLETED')]), onSaveLocal: (_anime, form, meta) => { explicitSaved = { ...form, ...meta }; } });
  await change('Score out of 10', '0', window.HTMLInputElement.prototype);
  assert(!document.querySelector('.title-sync-save-button').disabled, 'an explicit zero can be saved even if the old local default was zero');
  await act(async () => document.querySelector('.title-sync-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  assert.equal(explicitSaved.scoreSource, 'local');
  assert.equal(explicitSaved.score, 0);
  await render({ testKey: 'explicit-zero', localEntry: { ...localZero, scoreSource: 'local' }, account: account('anilist', [profileRow('COMPLETED')]) });
  assert.equal(value('Score out of 10'), '0');
  await render({ testKey: 'profile-score-refresh', localEntry: { ...localZero, score: 8, scoreSource: 'profile' }, account: account('anilist', [{ ...profileRow('COMPLETED'), score: 9.5 }]) });
  assert.equal(value('Score out of 10'), '9.5', 'a profile-sourced score follows later profile changes');
  await render({ testKey: 'local-score', localEntry: { ...localZero, score: 6 }, account: account('anilist', [profileRow('COMPLETED')]) });
  assert.equal(value('Score out of 10'), '6', 'an existing local score is preserved');
  await render({ testKey: 'old-repeat-zero', localEntry: { ...localZero, repeat: 0, notes: 'my note' }, account: account('anilist', [profileRow('COMPLETED')]) });
  assert.equal(value('Rewatch count'), '2', 'old default zero does not mask profile rewatches');
  assert.equal(value('List note'), 'my note');
  assert.equal(mergeProfileEntries([profileRow('COMPLETED')], [{ ...localZero, repeat: 0 }], 'anilist')[0].repeat, 2, 'Profile shows the same count');
  assert.equal(mergeProfileEntries([profileRow('COMPLETED', 'mal')], [{ ...localZero, repeat: 3 }], 'mal')[0].repeat, 3, 'MAL public placeholder does not overwrite a real local count');
  await render({ testKey: 'repeat-local', localEntry: { ...localZero, repeat: 3 }, account: account('anilist', [profileRow('COMPLETED')]) });
  assert.equal(value('Rewatch count'), '3', 'an existing local count stays intact');
  await render({ testKey: 'repeat-profile-refresh', localEntry: { ...localZero, repeat: 2, repeatSource: 'profile' }, account: account('anilist', [{ ...profileRow('COMPLETED'), repeat: 5 }]) });
  assert.equal(value('Rewatch count'), '5', 'profile-sourced counts follow profile changes');
  let explicitRepeat;
  await render({ testKey: 'set-repeat-zero', localEntry: { ...localZero, repeat: 0 }, account: account('anilist', [profileRow('COMPLETED')]), onSaveLocal: (_anime, form, meta) => { explicitRepeat = { ...form, ...meta }; } });
  await change('Rewatch count', '0', window.HTMLInputElement.prototype);
  assert(!document.querySelector('.title-sync-save-button').disabled, 'an intentional zero can be saved despite the old zero');
  await act(async () => document.querySelector('.title-sync-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  assert.equal(explicitRepeat.repeatSource, 'local');
  await render({ testKey: 'explicit-repeat-zero', localEntry: { ...localZero, repeat: 0, repeatSource: 'local' }, account: account('anilist', [profileRow('COMPLETED')]) });
  assert.equal(value('Rewatch count'), '0', 'an explicit local zero stays zero');
  await render({ testKey: 'repeat-late', account: account('anilist', [], true) });
  await change('Rewatch count', '3', window.HTMLInputElement.prototype);
  await render({ testKey: 'repeat-late', account: account('anilist', [profileRow('COMPLETED')]) });
  assert.equal(value('Rewatch count'), '3', 'late profile responses never overwrite a count being edited');
  await render({ testKey: 'note-focus' });
  await act(async () => document.querySelector('[aria-label="List note"]').focus());
  assert(document.querySelector('.title-sync-dialog').classList.contains('is-editing-note'));
  await change('List note', 'A longer note', window.HTMLTextAreaElement.prototype);
  await act(async () => document.querySelector('.title-sync-note-done').click());
  assert(!document.querySelector('.title-sync-dialog').classList.contains('is-editing-note'));
  assert.equal(value('List note'), 'A longer note');
  const noteStyles = readFileSync(new URL('../src/title-sync.css', import.meta.url), 'utf8');
  assert.match(noteStyles, /is-editing-note \.title-sync-field-notes textarea \{[^}]*height: 96px;[^}]*font-size: 16px/s, 'mobile note editing is tall and legible');
  assert.match(noteStyles, /is-editing-note \.title-sync-content \{[^}]*overflow: auto/s, 'very short viewports can scroll to the controls');
  await render({ testKey: 'planned-local', localEntry: { status: 'PLANNING', progress: 0 }, historyEntry: { episode: 3, updatedAt: 10 } });
  assert.equal(value('List status'), 'PLANNING', 'history does not replace a saved planned status');

  await render({ testKey: 'late', account: account('anilist', [], true) });
  assert(document.querySelector('.title-sync-save-button').disabled, 'do not save the default while the profile is loading');
  await change('List note', 'typed while loading', window.HTMLTextAreaElement.prototype);
  await render({ testKey: 'late', account: account('anilist', [profileRow('COMPLETED')]) });
  assert.equal(value('List status'), 'COMPLETED', 'late profile fills untouched fields');
  assert.equal(value('List note'), 'typed while loading', 'late profile does not overwrite edits');

  sessions.mal = { id: 5, siteUrl: 'https://myanimelist.net/profile/test' };
  remote = { status: 'COMPLETED', progress: 7, score: 8, repeat: 4, notes: 'remote private note', updatedAt: 22 };
  const linkedMal = { ...account('mal', [profileRow('COMPLETED', 'mal')]), auth: { user: { provider: 'mal', siteUrl: 'https://myanimelist.net/profile/test' }, loading: false } };
  await render({ testKey: 'oauth-matching-mal', account: linkedMal });
  assert.equal(value('Rewatch count'), '4', 'the matching MAL OAuth session provides the actual count');
  await render({ testKey: 'oauth-matching-mal-local', account: linkedMal, localEntry: { ...localZero, repeat: 0 } });
  assert.equal(value('Rewatch count'), '4', 'an old local zero also hydrates from matching MAL OAuth');
  await render({ testKey: 'oauth-mismatched-mal', account: { ...linkedMal, auth: { user: { provider: 'mal', siteUrl: 'https://myanimelist.net/profile/someone-else' }, loading: false } }, localEntry: { ...localZero, repeat: 0 } });
  assert.equal(value('Rewatch count'), '0', 'never copy rewatches from a different MAL account');
  await render({ testKey: 'oauth-local-zero', initialSyncProvider: 'mal', localEntry: { status: 'COMPLETED', score: 0, notes: 'local' } });
  assert.equal(value('Score out of 10'), '8', 'OAuth entry also fills an old local zero without a public profile');
  assert.equal(value('Rewatch count'), '4', 'OAuth entry fills an old local rewatch zero');
  assert.equal(value('List note'), 'local');
  let saved;
  function Fixture() {
    const [entry, setEntry] = useState(null);
    return React.createElement(ListEditor, { anime, aniListId: 150, malId: 101, account: account('mal', [profileRow('COMPLETED', 'mal')]), localEntry: entry, onClose() {}, onSaveLocal: (_anime, form, meta) => { saved = { ...form, ...meta }; setEntry(saved); } });
  }
  await act(async () => root.render(React.createElement(Fixture, { key: 'partial' })));
  await act(async () => document.querySelector('.title-sync-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  assert(saved.unknownFields.includes('notes') && saved.unknownFields.includes('repeat'), 'unknown public fields survive local save');
  await act(async () => document.querySelector('.title-sync-provider-button.mal').click());
  assert.equal(sent, null, 'no write when only private fields differ');
  assert.equal(saved.notes, 'remote private note');
  assert.equal(saved.repeat, 4);
  assert.deepEqual(saved.unknownFields, []);
  await change('List status', 'DROPPED', window.HTMLSelectElement.prototype);
  await act(async () => document.querySelector('.title-sync-provider-button.mal').click());
  assert.deepEqual(sent.changes, { status: 'DROPPED' }, 'sync sends edits without clearing unknown private fields');

  sent = null;
  await act(async () => root.render(React.createElement(Fixture, { key: 'partial-edit' })));
  await act(async () => document.querySelector('.title-sync-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  await change('List status', 'DROPPED', window.HTMLSelectElement.prototype);
  await act(async () => document.querySelector('.title-sync-provider-button.mal').click());
  assert.deepEqual(sent.changes, { status: 'DROPPED' }, 'partial public rows cannot clear private provider fields even when another field changes');
  assert.equal(saved.notes, 'remote private note');
  assert.equal(saved.repeat, 4);

  // The count can be edited before a slow matching MAL response arrives.
  let resolveRepeat;
  pendingMal = new Promise((resolve) => { resolveRepeat = resolve; });
  await render({ testKey: 'mal-repeat-race', account: linkedMal, localEntry: { ...localZero, repeat: 0 } });
  await change('Rewatch count', '5', window.HTMLInputElement.prototype);
  await act(async () => { resolveRepeat(response({ entry: remote, episodes: 12 })); await pendingMal; });
  assert.equal(value('Rewatch count'), '5', 'a late OAuth response must not replace a user edit');

  // A slow OAuth response must not replace typing, and fills only untouched fields.
  let resolveRemote;
  pendingMal = new Promise((resolve) => { resolveRemote = resolve; });
  await render({ testKey: 'race', initialSyncProvider: 'mal' });
  await change('List note', 'typing', window.HTMLTextAreaElement.prototype);
  await act(async () => { resolveRemote(response({ entry: remote, episodes: 12 })); await pendingMal; });
  assert.equal(value('List status'), 'COMPLETED');
  assert.equal(value('List note'), 'typing');
  console.log('Profile editor: profile status, source isolation, late loads, local precedence and safe syncing passed');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close();
  dom.window.close();
}
