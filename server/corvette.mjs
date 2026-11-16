// API adapter only: WhoAPI is deployed independently; no scraper code is bundled.
export const CORVETTE_PROVIDERS = ['gotaku', 'anikoto', 'animeparadise', 'aniwaves', 'anizone'];
export function publicMediaUrl(value) {
  if (typeof value !== 'string' || value.length > 8192) return '';
  try {
    const u = new URL(value);
    const h = u.hostname.toLowerCase();
    // Only browser-facing HTTPS names. No credentials, IP literals or local names.
    if (u.protocol !== 'https:' || u.username || u.password || u.port ||
        !h.includes('.') || /^[\d.]+$/.test(h) || h.includes(':') ||
        /(^|\.)(localhost|local|internal|test|invalid)$/.test(h)) return '';
    return u.href;
  } catch { return ''; }
}
export function normalizeStreams(data, variant) {
  return (Array.isArray(data?.servers) ? data.servers : []).slice(0, 40).flatMap(s => {
    const url = publicMediaUrl(s?.url);
    const embed = publicMediaUrl(s?.embed);
    if ((!url && !embed) || (s.type && s.type !== variant) || /\.mpd(?:[?#]|$)/i.test(url)) return [];
    return [{ name: String(s.name || 'Stream').slice(0, 100), url, embed, referer: publicMediaUrl(s.referer),
      subtitles: (Array.isArray(s.subtitles) ? s.subtitles : []).slice(0, 20).flatMap(t => {
        const src = publicMediaUrl(t?.url);
        return src && /\.vtt(?:[?#]|$)/i.test(src) && !/\/(?:preview|thumbnails?)(?:[/.?#]|$)/i.test(src) ? [{ url: src, lang: String(t.lang || 'en').slice(0, 20), label: String(t.label || t.lang || 'Subtitles').slice(0, 80) }] : [];
      }).sort((a, b) => Number(b.lang === 'en') - Number(a.lang === 'en')) }];
  });
}
export function installCorvette(app, { baseUrl = process.env.WHOAPI_BASE_URL, fetchImpl = fetch, mediaProxyUrl = process.env.WHOAPI_MEDIA_PROXY_URL } = {}) {
  app.get('/api/corvette/:provider/:id/:episode', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const { provider, id, episode } = req.params;
    const variant = req.query.type || 'sub';
    if (!CORVETTE_PROVIDERS.includes(provider) || !/^[1-9]\d{0,8}$/.test(id) ||
        !/^[1-9]\d{0,4}$/.test(episode) || !['sub', 'dub'].includes(variant))
      return res.status(400).json({ error: 'Invalid Corvette selection.' });
    if (!baseUrl) return res.status(503).json({ error: 'Corvette is not configured. Set WHOAPI_BASE_URL on the backend to your WhoAPI deployment.' });
    try {
      const base = new URL(baseUrl.endsWith('/') ? baseUrl : baseUrl + '/');
      if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password) throw Error('Invalid configuration');
      const url = new URL(`watch/${provider}/${id}/${episode}`, base);
      url.searchParams.set('type', variant);
      if (typeof req.query.title === 'string') url.searchParams.set('title', req.query.title.slice(0, 200));
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(90000), redirect: 'error', headers: { Accept: 'application/json' } });
      if (response.status === 404) return res.json({ servers: [], message: 'WhoAPI found no streams for this anime/audio on this source. Try anikoto or another source.' });
      if (!response.ok) throw Error('Upstream unavailable');
      const data = await response.json();
      const servers = normalizeStreams(data, variant).map(s => {
        if (!mediaProxyUrl || !s.url) return s;
        // Optional operator-managed WhoAPI Go proxy; never accept a proxy URL from clients.
        const proxy = new URL(mediaProxyUrl);
        if (proxy.protocol !== 'https:' || proxy.username || proxy.password) throw Error('Invalid media proxy configuration');
        proxy.searchParams.set('url', Buffer.from(s.url).toString('base64url'));
        return { ...s, url: proxy.href, proxied: true };
      });
      return res.json({ servers, message: servers.length ? '' : 'No compatible stream for this audio. Try another Corvette source. DASH sources are not supported yet.' });
    } catch {
      return res.status(502).json({ error: 'Corvette could not reach WhoAPI. Retry or choose another source.' });
    }
  });
}
