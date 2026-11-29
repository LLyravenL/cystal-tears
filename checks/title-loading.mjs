import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../src/TitlePage.jsx', import.meta.url), 'utf8');
const editor = readFileSync(new URL('../src/ListEditor.jsx', import.meta.url), 'utf8');
const banner = readFileSync(new URL('../src/AnimeTitleBanner.jsx', import.meta.url), 'utf8');

assert.ok(page.includes('buildTitleBannerQuery'), 'the title page loads AniList banner data');
assert.ok(page.includes('mapTitleBannerMedia'), 'only AniList title-banner data feeds the shelf');
assert.ok(!page.includes('fetchTMDbBannerCached'), 'title banners do not use TMDB artwork');
assert.ok(!page.includes('tmdbBanner'), 'the page backdrop is not populated from TMDB');
const backdropStart = page.indexOf('const bannerSources = useMemo');
const backdropEnd = page.indexOf('const bannerUrl = useBackdrop', backdropStart);
const backdropSources = page.slice(backdropStart, backdropEnd);
assert.match(backdropSources, /titleBannerData\?\.current\?\.bannerImage/);
assert.doesNotMatch(backdropSources, /tmdb|cover|poster|d\.bannerImage/i, 'no poster or non-title banner fallback');
assert.match(page, /const bannerUrl = useBackdrop\(bannerSources\)/);
assert.match(banner, /IMAGE_TIMEOUT_MS\s*=\s*4000/);
assert.match(banner, /picture\.onerror\s*=\s*refuse/);
assert.match(banner, /window\.setTimeout\(refuse, IMAGE_TIMEOUT_MS\)/, 'a stalled CDN address falls through to the same-origin copy');
assert.ok(!page.includes('Promise.allSettled'), 'characters do not wait for other sections');
assert.ok(page.indexOf('/characters`') < page.indexOf('/relations`'));
assert.match(page, /setCharactersLoading\(false\)/);
assert.match(page, /if \(cancel\) return;/);

assert.ok(!page.includes('List sync'), 'there is no separate List sync action');
assert.match(page, /className="title-watch-group"[\s\S]*?className="title-watch-edit"/);
assert.match(page, /onClick=\{\(\) => setSyncOpen\(true\)\}/, 'the pencil opens the shared editor');
assert.ok(!editor.includes('title-sync-provider-switch'), 'providers are not split into tabs');
assert.ok(editor.includes('Login MAL'), 'the shared editor offers Login MAL when disconnected');
assert.match(editor, /beginLogin\(otherProvider\)/, 'the inline Login MAL action starts MAL OAuth');

console.log('title loading and sync UI: visible AniList banners, no poster/TMDB fallback, shared MAL login and Watch button edit passed');
