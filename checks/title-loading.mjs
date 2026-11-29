import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../src/TitlePage.jsx', import.meta.url), 'utf8');
const editor = readFileSync(new URL('../src/ListEditor.jsx', import.meta.url), 'utf8');
const banner = readFileSync(new URL('../src/AnimeTitleBanner.jsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

assert.ok(page.includes('buildTitleBannerQuery'), 'the title page loads AniList title banners');
assert.ok(page.includes('mapTitleBannerMedia'), 'the ribbon receives AniList title-banner data');
assert.ok(page.includes('fetchTMDbBannerCached'), 'the title page restores the cached TMDB backdrop lookup');
assert.match(page, /fetchTMDbBannerCached\(name\)/, 'TMDB lookup starts as the title opens');
const backdropStart = page.indexOf('const bannerSources = useMemo');
const backdropEnd = page.indexOf('const bannerUrl = useBackdrop', backdropStart);
const backdropSources = page.slice(backdropStart, backdropEnd);
assert.match(backdropSources, /artOrder\(tmdbBanner, titleBannerData\?\.current\?\.bannerImage\)/, 'TMDB is preferred, AniList landscape art is the backup');
assert.doesNotMatch(backdropSources, /cover|poster|d\.bannerImage/i, 'no cover or poster is used as banner art');
assert.match(page, /const bannerUrl = useBackdrop\(bannerSources\)/);
assert.match(page, /bannerImage=\{tmdbBanner \|\| titleBannerData\?\.current\?\.bannerImage \|\| ""\}/, 'the editor header also receives the TMDB banner');
assert.match(banner, /IMAGE_TIMEOUT_MS\s*=\s*4000/);
assert.match(banner, /picture\.onerror\s*=\s*refuse/);
assert.match(banner, /window\.setTimeout\(refuse, IMAGE_TIMEOUT_MS\)/, 'a stalled CDN falls through to the same-origin artwork proxy');
assert.ok(!page.includes('Promise.allSettled'), 'characters do not wait for other sections');
assert.ok(page.indexOf('/characters`') < page.indexOf('/relations`'));
assert.match(page, /setCharactersLoading\(false\)/);
assert.match(page, /if \(cancel\) return;/);

assert.ok(!page.includes('List sync'), 'there is no separate List sync action');
assert.match(page, /className="title-watch-group"[\s\S]*?className="title-watch-edit"/);
assert.match(page, /onClick=\{\(\) => setSyncOpen\(true\)\}/, 'the pencil opens the shared editor');
assert.ok(!editor.includes('title-sync-provider-switch'), 'providers are not split into tabs or sections');
assert.match(editor, /return state\.user \? `Sync \$\{providerShort\(provider\)\}` : `Login \$\{providerShort\(provider\)\}`/, 'both disconnected providers offer inline login actions');
assert.match(editor, /const providerShort = \(provider\) => provider === "mal" \? "MAL" : "AniList"/);
assert.match(editor, /onSubmit=\{saveLocally\}/, 'Save is a local-first action');
assert.match(editor, /useState\(hasLocalTracking\(localEntry\)\)/, 'a saved favorite without tracking fields still needs a local Save');
assert.match(editor, /disabled=\{!localEntryExists \|\| Boolean\(busyProvider\)\}/, 'remove works for any local list entry');
for (const field of ['Progress', 'Score / 10', 'Rewatches', 'Note']) assert.ok(editor.includes(field), `the editor keeps the ${field} field`);
for (const status of ['CURRENT', 'PAUSED', 'COMPLETED', 'PLANNING', 'DROPPED', 'REPEATING']) assert.ok(editor.includes(`"${status}"`), `the editor keeps ${status}`);
assert.match(editor, /syncToProvider\(provider\)/, 'provider sync is a separate explicit action');
assert.match(app, /function saveLocalListEntry\(anime, entryForm\)/, 'local status, progress, score, rewatches, and notes are persisted in My List');
assert.match(app, /onSaveLocal=\{saveLocalListEntry\}/, 'the title editor uses the local list callback');

console.log('title UI: cached TMDB banner, title-art fallback, local-first tracking and independent provider login/sync passed');
