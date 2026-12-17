import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const app = read('../src/App.jsx');
const provider = app.match(/astonmartin: \{[^\n]+/)[0];
assert.ok(provider.includes('variant: true'));
assert.ok(provider.includes('referrerPolicy: "origin"'), 'AniGato receives the requested origin referrer policy');
assert.ok(provider.includes('progress: "anigato"'), 'Aston Martin enables trusted AniGato progress events');
const url = provider.match(/url: (\(id, ep, v\) => `[^`]+`)/)[1];
const embed = vm.runInNewContext(url);
assert.equal(embed(622, 1, 'dub'), 'https://anigato.lol/embed/anime/622/1?audio=dub&watermark=CrystalTears');
assert.equal(embed(622, 1, 'sub'), 'https://anigato.lol/embed/anime/622/1?audio=sub&watermark=CrystalTears');
assert.equal(embed(622, 2, 'invalid'), 'https://anigato.lol/embed/anime/622/2?audio=sub&watermark=CrystalTears', 'unknown audio values fall back to sub');
assert.ok(!app.includes('megavid.buzz'), 'the retired Aston Martin endpoint is removed');
assert.ok(app.includes('referrerPolicy={p.referrerPolicy || "strict-origin-when-cross-origin"}'), 'provider referrer policies reach watch and room iframes');
const hennessey = vm.runInNewContext(`(${app.match(/hennessey: (\{[^\n]+)/)[1].replace(/,$/, '')})`);
assert.equal(hennessey.variant, true, 'Hennessey offers the standard Sub/Dub selector');
assert.equal(hennessey.note, undefined, 'provider names are not exposed in the UI');
assert.equal(hennessey.url(101, 1, 'sub'), 'https://anime.playapi.cyou/embed?id=101&ep=1&server=flixcloud&audio=sub');
assert.equal(hennessey.url(101, 1, 'dub'), 'https://anime.playapi.cyou/embed?id=101&ep=1&server=flixcloud&audio=dub');
assert.ok(!app.includes('aniflow-api-production-c0b0.up.railway.app'), 'expired Railway endpoint is removed');

// Watch now keeps navigation and the single return control in a separate bar above the player.
assert.ok(app.includes('is-watching'));
assert.ok(app.includes('function WatchTaskbar('), 'landscape and portrait share one taskbar component');
assert.ok(app.includes('className={`watch-player-header${portrait ? " watch-player-header-portrait" : ""}`}'));
assert.ok(app.includes('className="watch-header-identity"'));
assert.ok(app.includes('aria-label="Back to title page"'));
assert.ok(app.includes('className="watch-title-current"'));
assert.ok(app.includes('className={`watch-player-title-group${playerLogoReady ? " has-logo" : ""}`}'), 'portrait moves the anime logo into the player title and hides duplicate text after load');
assert.ok(!app.includes('watch-taskbar-menu'), 'the player taskbar has no three-line sidebar button');
assert.ok(app.includes('className="watch-header-art"'), 'the taskbar renders the decorative artwork pair');
assert.ok(!app.includes('className="watch-nav-search"'), 'the watch taskbar has no search');
const css = read('../src/watch-redesign.css');
assert.ok(css.includes('.watch-header-art span:first-child'), 'the taskbar has a soft double-exposure artwork layer');
assert.ok(css.includes('.watch-header-art span:last-child'), 'the taskbar has a crisp faded artwork layer');
assert.ok(css.includes('.watch-player-header {'), 'the taskbar is styled separately from the player');
assert.ok(css.includes('.watch-player-header-portrait { min-height: 64px;'), 'the mobile taskbar is reduced to a compact single row');
assert.ok(css.includes('.watch-nav-account { position: relative;'), 'the profile icon receives an extra glass layer');
assert.ok(css.includes('.app-frame.is-watching > .sidebar { display: none'));
assert.ok(css.includes('grid-template-areas: "player episodes" "info info"'));
assert.ok(css.includes('grid-template-areas: "player" "episodes" "info"'));
assert.ok(read('../src/watch-performance.css').includes('.workspace .simple-title .title-toolbar .title-back-button { display: none; }'), 'the separate title-page portrait rule remains');

// Run the actual catalogue implementation with storage retained across fresh page contexts.
const source = read('../src/catalogue.js').replace(/^import .*;$/gm, '')
  .replaceAll('import.meta.env.VITE_TMDB_API_KEY', '"test-key"')
  .replace(/export /g, '');
const storage = new Map();
const localStorage = { getItem: (key) => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) };
let requests = 0;
const load = (fail = false) => {
  const context = vm.createContext({ localStorage, console, Date,
    xhrJson: async () => { requests++; if (fail) throw new Error('offline'); return { results: [{ id: 1, name: 'Another' }], data: { mal_id: 622 } }; },
  });
  vm.runInContext(source, context);
  return (code) => vm.runInContext(code, context);
};
let run = load();
await run('searchTMDb("Another")');
assert.equal(requests, 2);
run = load();
await run('searchTMDb("Another")');
assert.equal(requests, 2, 'TMDB results survive page reloads');
await run('fetchJikan("anime/622/full")');
assert.equal(requests, 3);
run = load();
await run('fetchJikan("anime/622/full")');
assert.equal(requests, 3, 'Tenrai persistent caching remains active');
run = load(true);
await run('searchTMDb("Missing")');
run = load();
await run('searchTMDb("Missing")');
assert.equal(requests, 7, 'failed TMDB searches do not become persistent empty answers');
const sw = read('../public/sw.js');
assert.ok(sw.includes('keys.length - 60'), 'image cache is bounded');
assert.ok(sw.includes('!res.ok ||'), 'failed image responses are not cached');
console.log('PASS: Sub/Dub embed URLs, title-page portrait rule, shared artwork watch shell, persistent TMDB/Tenrai and bounded artwork cache');
