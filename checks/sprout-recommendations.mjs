import assert from 'node:assert/strict';
import express from 'express';
import { installSproutRecommendations } from '../server/sprout-recommendations.mjs';
import { mapSproutRecommendations } from '../src/sprout.js';

const metadata = (id, title, extra = {}) => ({ id, title, main_picture: { medium: `https://cdn.myanimelist.net/images/anime/${id}.jpg` }, genres: [{ name: 'Drama' }], media_type: 'tv', ...extra });
const responseData = {
  recommendations: [{ id: 3, predictedRating: 9.5 }, { id: 2 }, { id: 1 }, { id: 4 }, { id: 5 }, { id: 6 }, { id: 3 }],
  animeData: {
    1: metadata(1, 'Already on profile'),
    2: metadata(2, 'Favourite'),
    3: metadata(3, 'Monster', { alternative_titles: { en: 'Monster', synonyms: [] }, start_date: '2004-04-07', num_episodes: 74 }),
    4: metadata(4, 'Mature', { rating: 'rx' }),
    5: metadata(5, 'Old name', { alternative_titles: { en: 'Saved name', synonyms: [] } }),
    6: metadata(6, 'Other mature', { genres: [{ name: 'Hentai' }] }),
  },
};
const cards = mapSproutRecommendations(responseData, { excludedMal: new Set(['1', '2']), excludedTitles: new Set(['saved name']) });
assert.deepEqual(cards.map(c => c.id), [3], 'preserve ranking, filter duplicates, existing entries and adults');
assert.equal(cards[0].title.english, 'Monster');
assert.equal(cards[0].episodes, 74);
assert.equal(cards[0].seasonYear, 2004);
assert.equal(cards[0].predictedRating, 9.5);
assert.throws(() => mapSproutRecommendations({}), /Invalid/);

let captured, mode = 'ok';
const app = express();
app.use(express.json());
installSproutRecommendations(app, { fetchImpl: async (url, options) => {
  captured = { url, options, body: JSON.parse(options.body) };
  if (mode === 'unavailable') return new Response('failed', { status: 503 });
  if (mode === 'invalid') return new Response('{}', { headers: { 'content-type': 'application/json' } });
  if (mode === 'oversize') return new Response('x'.repeat(2 * 1024 * 1024 + 1), { headers: { 'content-type': 'application/json' } });
  return new Response(JSON.stringify(responseData), { headers: { 'content-type': 'application/json' } });
} });
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const url = `http://127.0.0.1:${server.address().port}/api/sprout-recommendations`;
const post = body => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
try {
  for (const provider of ['mal', 'anilist']) {
    const res = await post({ username: 'leloill-vi', provider, note: 'private note', token: 'secret' });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).recommendations[0].id, 3);
    assert.equal(captured.url, 'https://anime.ameo.dev/recommendation/recommendation');
    assert.equal(captured.options.redirect, 'error');
    assert.deepEqual(captured.body.dataSource, { type: 'username', username: 'leloill-vi' });
    assert.equal(captured.body.profileSource, provider);
    assert.equal(captured.body.modelName, '2026-logq');
    assert.equal(captured.body.filterPlanToWatch, true);
    assert(!JSON.stringify(captured.body).includes('private note'));
    assert(!JSON.stringify(captured.options.headers).includes('secret'));
  }
  assert.equal((await post({ username: '../bad', provider: 'mal' })).status, 400);
  assert.equal((await post({ username: 'ok', provider: 'other' })).status, 400);
  for (mode of ['unavailable', 'invalid', 'oversize']) assert.equal((await post({ username: 'ok', provider: 'mal' })).status, 503);
  console.log('Sprout: both providers, fixed endpoint, privacy, response filtering and failures passed');
} finally { await new Promise(resolve => server.close(resolve)); }
