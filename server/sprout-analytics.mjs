import rateLimit from 'express-rate-limit';
import { unflatten } from 'devalue';

// Sprout's stats page sends a SvelteKit devalue payload. Decode it without executing
// remote script and return only the two displayed model analyses, not the full list.
export function extractSproutAnalysis(payload) {
  const nodes = payload?.nodes;
  if (payload?.type !== 'data' || !Array.isArray(nodes)) throw Error('Invalid stats response');
  const node = nodes.findLast(n => n?.type === 'data' && Array.isArray(n.data));
  if (!node) throw Error('No stats data');
  const stats = unflatten(node.data);
  if (stats?.profileRes?.type !== 'ok') throw Error('Profile unavailable');
  const source = stats.profileAnalysis;
  const ratingStats = stats.ratedStats;
  if (!source || !Array.isArray(source.mostImpactfulRatings) || !Array.isArray(source.mostSurprisingItems)) throw Error('Analysis unavailable');
  const n = source.normalizationStats;
  if (![n?.mu, n?.sigma, n?.alpha].every(Number.isFinite) || n.alpha < 0 || n.alpha > 1) throw Error('Invalid normalization');
  const sigma = Math.max(n.sigma, 0.001);
  const a = n.alpha / sigma + (1 - n.alpha) / 2.5;
  const b = n.alpha * n.mu / sigma + (1 - n.alpha) * 5.5 / 2.5;
  const map = row => {
    if (!Number.isSafeInteger(row?.anime_id) || row.anime_id < 1 || !Number.isFinite(row.true_rating) || !Number.isFinite(row.predicted_rating)) return null;
    const predicted = Math.min(10, Math.max(1, (row.predicted_rating + b) / a));
    if (!Number.isFinite(predicted)) return null;
    const title = stats.animeData?.[row.anime_id]?.title;
    return { id: row.anime_id, title: typeof title === 'string' && title.trim() ? title.slice(0, 300) : `Anime #${row.anime_id}`, score: row.true_rating > 0 && row.true_rating <= 10 ? row.true_rating : null, predicted };
  };
  const validCount = value => Number.isSafeInteger(value) && value >= 0 && value <= 100000 ? value : null;
  const rated = validCount(ratingStats?.ratedCount), considered = validCount(ratingStats?.consideredCount);
  return {
    rated: rated !== null && considered !== null && rated <= considered ? { count: rated, total: considered, presenceOnly: ratingStats?.isNonRater === true } : null,
    impactful: source.mostImpactfulRatings.slice(0, 10).map(map).filter(Boolean),
    surprising: source.mostSurprisingItems.slice(0, 10).map(map).filter(row => row && row.score !== null),
  };
}

export function installSproutAnalytics(app, { fetchImpl = fetch } = {}) {
  const limiter = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Please wait before requesting analytics again.' } });
  let inFlight = 0;
  app.post('/api/sprout-analytics', limiter, async (req, res) => {
    const { username, provider } = req.body || {};
    if (typeof username !== 'string' || !/^[\w-]{1,64}$/.test(username) || !['mal', 'anilist'].includes(provider)) return res.status(400).json({ error: 'A valid public profile is required.' });
    if (inFlight >= 4) return res.status(503).json({ error: 'Analytics are busy. Please try again.' });
    inFlight++;
    try {
      const url = `https://anime.ameo.dev/user/${encodeURIComponent(username)}/stats/__data.json?source=${provider}`;
      const response = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(30000), headers: { Accept: 'application/json' } });
      if (!response.ok || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) {
        await response.body?.cancel();
        throw Error('Stats unavailable');
      }
      const reader = response.body?.getReader();
      if (!reader) throw Error('Empty response');
      const chunks = []; let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 4 * 1024 * 1024) { await reader.cancel(); throw Error('Stats too large'); }
        chunks.push(Buffer.from(value));
      }
      return res.json(extractSproutAnalysis(JSON.parse(Buffer.concat(chunks).toString('utf8'))));
    } catch {
      return res.status(503).json({ error: 'For You analytics are unavailable right now.' });
    } finally { inFlight--; }
  });
}
