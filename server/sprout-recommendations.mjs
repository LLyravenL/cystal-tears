import rateLimit from 'express-rate-limit';

// Fixed-purpose gateway to Sprout's recommendation endpoint. Never forwards credentials,
// cookies, arbitrary URLs or notes; only a public profile username and source are sent.
const SPROUT_URL = 'https://anime.ameo.dev/recommendation/recommendation';
const MAX_BYTES = 2 * 1024 * 1024;

export function installSproutRecommendations(app, { fetchImpl = fetch } = {}) {
  const limiter = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Please wait before requesting recommendations again.' } });
  let inFlight = 0;
  app.post('/api/sprout-recommendations', limiter, async (req, res) => {
    const { username, provider } = req.body || {};
    if (typeof username !== 'string' || !/^[\w-]{1,64}$/.test(username) || !['mal', 'anilist'].includes(provider)) {
      return res.status(400).json({ error: 'A valid public MAL or AniList username is required.' });
    }
    if (inFlight >= 4) return res.status(503).json({ error: 'Sprout recommendations are busy. Please try again shortly.' });
    inFlight++;
    try {
      const upstream = await fetchImpl(SPROUT_URL, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          availableAnimeMetadataIDs: [], dataSource: { type: 'username', username },
          excludedRankingAnimeIDs: [], excludedGenreIDs: [], modelName: '2026-logq',
          includeContributors: false, includeExtraSeasons: false, includeONAsOVAsSpecials: false,
          includeMovies: false, includeMusic: false, profileSource: provider, filterPlanToWatch: true,
          logitWeight: 0.6, nicheBoostFactor: 0.35, popularityAttenuationFactor: 0.0008,
        }),
      });
      if (!upstream.ok || !/^application\/json(?:\s*;|$)/i.test(upstream.headers.get('content-type') || '')) {
        await upstream.body?.cancel();
        throw Error('Sprout unavailable');
      }
      const reader = upstream.body?.getReader();
      if (!reader) throw Error('Empty response');
      let size = 0; const parts = [];
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > MAX_BYTES) { await reader.cancel(); throw Error('Response too large'); }
        parts.push(Buffer.from(value));
      }
      const data = JSON.parse(Buffer.concat(parts).toString('utf8'));
      if (!Array.isArray(data?.recommendations) || !data.animeData || typeof data.animeData !== 'object') throw Error('Invalid response');
      return res.json({ recommendations: data.recommendations, animeData: data.animeData });
    } catch {
      return res.status(503).json({ error: 'Sprout recommendations are unavailable right now.' });
    } finally {
      inFlight--;
    }
  });
}
