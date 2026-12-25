// The user-supplied Hennessey iframe contract needs no server-side resolver.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const app = read('../src/App.jsx');
const provider = vm.runInNewContext(`(${app.match(/hennessey: (\{[^\n]+)/)[1].replace(/,$/, '')})`);
assert.equal(provider.label, 'Hennessey');
assert.equal(provider.variant, true);
assert.equal(provider.note, undefined, 'underlying service is not labelled in our UI');
for (const audio of ['sub', 'dub']) {
  assert.equal(provider.url(101, 1, audio), `https://anime.playapi.cyou/embed?id=101&ep=1&server=flixcloud&audio=${audio}`);
  assert.equal(provider.url(622, 2, audio), `https://anime.playapi.cyou/embed?id=622&ep=2&server=flixcloud&audio=${audio}`);
  assert.equal(provider.url(1887, 24, audio), `https://anime.playapi.cyou/embed?id=1887&ep=24&server=flixcloud&audio=${audio}`);
}
assert.ok(app.includes('else src = p.url(id, episode, variant);'), 'watch-together uses direct provider URL');
assert.ok(app.includes('else if (!p.aniPM && !p.ferrari) {') && app.includes('src = p.url(playerId, episode, variant);'), 'solo uses direct provider URL');
assert.ok(app.includes('provider === "hennessey") src += `&startAt=${resumeAt}`'), 'solo resumes Hennessey at the saved position');
assert.ok(app.includes('key={`${playerId}-${episode}-${provider}-${variant}`}'), 'solo iframe resets on episode/audio/provider changes');
assert.ok(app.includes('key={`${id}-${episode}-${variant}-${provider}`}'), 'room iframe resets on selection changes');
assert.ok(app.includes('(!special && p.variant) || special?.type === "megaplay"') && app.includes('<select aria-label="Audio language"'), 'standard audio selector is retained');
assert.ok(app.includes('allow="autoplay; fullscreen; picture-in-picture" allowFullScreen'), 'iframe permissions are preserved');
assert.ok(!app.includes('FlixCloudFrame') && !app.includes('p.flixcloud'), 'old lookup component is no longer used');
const server = read('../server/index.mjs');
assert.ok(!server.includes('installFlixcloud'), 'backend no longer registers the failing source lookup');
assert.ok(server.includes('"hennessey"'), 'existing watch-party provider key remains accepted');
console.log('PASS: Hennessey direct embeds, dynamic episodes, Sub/Dub, solo/room playback paths and removed backend dependency');
