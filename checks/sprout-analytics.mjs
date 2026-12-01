import assert from 'node:assert/strict';
import express from 'express';
import { stringify } from 'devalue';
import { extractSproutAnalysis, installSproutAnalytics } from '../server/sprout-analytics.mjs';
import { mapSproutRecommendations, sproutListFingerprint } from '../src/sprout.js';
import { dailyRandom, shelfSeed, shuffled } from '../src/forYou.js';

// SvelteKit's __data.json uses a devalue index array, not ordinary JSON.
const stats = {
  animeData: { 5680: { title: 'K-On!', tags: ['music'] }, 393: { title: 'Escaflowne' } },
  profileRes: { type: 'ok', profile: [{ node: { id: 5680 }, list_status: { score: 10 } }] },
  profileAnalysis: {
    mostImpactfulRatings: [{ anime_id: 5680, true_rating: 10, predicted_rating: 0 }, { anime_id: 393, true_rating: 0, predicted_rating: -1 }],
    mostSurprisingItems: [{ anime_id: 5680, true_rating: 10, predicted_rating: 0 }, { anime_id: 393, true_rating: 5, predicted_rating: -1 }],
    normalizationStats: { mu: 8, sigma: 2, alpha: 1 },
  },
  ratedStats: { ratedCount: 78, consideredCount: 86, isNonRater: false },
};
const data = { type: 'data', nodes: [null, null, { type: 'data', data: JSON.parse(stringify(stats)) }] };
const decoded = extractSproutAnalysis(data);
assert.deepEqual(decoded.rated, { count: 78, total: 86, presenceOnly: false });
assert.deepEqual(decoded.impactful, [{ id: 5680, title: 'K-On!', score: 10, predicted: 8 }, { id: 393, title: 'Escaflowne', score: null, predicted: 6 }]);
assert.equal(decoded.surprising[1].predicted, 6);
assert(!JSON.stringify(decoded).includes('tags'), 'only analysis, not a full profile, is returned');
assert.throws(() => extractSproutAnalysis({ type: 'data', nodes: [] }));
const nullAnalysis = structuredClone(stats); nullAnalysis.profileAnalysis = null;
assert.throws(() => extractSproutAnalysis({ type: 'data', nodes: [{ type: 'data', data: JSON.parse(stringify(nullAnalysis)) }] }));

const profiles = [{ status: 'COMPLETED', score: 10, media: { id: 1, idMal: 5680 } }];
const local = { 101: { idMal: 101, status: 'CURRENT', score: 8, notes: 'first' } };
const fingerprint = sproutListFingerprint(profiles, local);
assert.equal(fingerprint, sproutListFingerprint(profiles, { 101: { ...local[101], notes: 'changed', progress: 6 } }));
assert.notEqual(fingerprint, sproutListFingerprint(profiles, {}));
assert.notEqual(fingerprint, sproutListFingerprint([{ ...profiles[0], score: 9 }], local));
const pool = Array.from({ length: 50 }, (_, i) => i);
const order = (day, fp) => shuffled(pool, dailyRandom(shelfSeed(day, fp)));
assert.deepEqual(order(123, fingerprint), order(123, fingerprint));
assert.notDeepEqual(order(123, fingerprint), order(124, fingerprint));
assert.notDeepEqual(order(123, fingerprint), order(123, sproutListFingerprint(profiles, {})));
assert.equal(mapSproutRecommendations({ recommendations: [{ id: 1, predictedRating: null }], animeData: { 1: { id: 1, title: 'A' } } })[0].predictedRating, undefined);

let captured, broken = false;
const app = express(); app.use(express.json());
installSproutAnalytics(app, { fetchImpl: async (url, options) => {
  captured = { url, options };
  return broken ? new Response('down', { status: 503 }) : new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
} });
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const post = body => fetch(`http://127.0.0.1:${server.address().port}/api/sprout-analytics`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
try {
  for (const provider of ['mal', 'anilist']) {
    const response = await post({ provider, username: 'leloill-vi', note: 'secret' });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), decoded);
    assert.equal(captured.url, `https://anime.ameo.dev/user/leloill-vi/stats/__data.json?source=${provider}`);
    assert.equal(captured.options.redirect, 'error');
    assert(!JSON.stringify(captured.options).includes('secret'));
  }
  assert.equal((await post({ provider: 'mal', username: '../bad' })).status, 400);
  broken = true;
  assert.equal((await post({ provider: 'mal', username: 'ok' })).status, 503);
  console.log('Sprout analytics: devalue payload, true holdout scores, both profiles, failures and daily shuffle passed');
} finally { await new Promise(resolve => server.close(resolve)); }
