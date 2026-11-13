// Public item-to-item endpoint documented by figamin/vncr-site-ichijou:
// lib/vndb-stats-api.ts#getSimilarVNs and app/api/v1/vn.py#get_similar_vns.
// Request one public catalogue ID, never send a visitor's full favourites/profile.
// Return identifiers and ranking signals ONLY; artwork/details must pass our VNDB filters.
const BASE = 'https://vnclub.figamin.net/api/backend/api/v1/vn';
const TTL = 60 * 60 * 1000;
export function installVnclubGateway(app) {
  const cache = new Map();
  const pending = new Map();
  let retryAfter = 0;
  async function load(id) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`${BASE}/${id}/similar?limit=12`, {
        signal: controller.signal, headers: { Accept: 'application/json' },
      });
      if (response.status === 404) return { source: 'vnclub', seedId: id, candidates: [] };
      if (!response.ok) throw new Error('VNClub unavailable');
      const data = await response.json();
      if (!Array.isArray(data.content_similar) || !Array.isArray(data.users_also_read)) throw new Error('Invalid VNClub response');
      const candidates = [];
      for (const [key, type] of [['content_similar', 'content'], ['users_also_read', 'readers']]) {
        for (const [rank, row] of data[key].slice(0, 12).entries()) {
          if (!/^v\d+$/.test(row.vn_id || '') || row.vn_id === id) continue;
          candidates.push({ id: row.vn_id, type, rank });
        }
      }
      const value = { source: 'vnclub', seedId: id, candidates };
      if (cache.size >= 100) cache.delete(cache.keys().next().value);
      cache.set(id, { at: Date.now(), value });
      return value;
    } finally { clearTimeout(timer); }
  }
  app.get('/api/vnclub/similar/:id', async (req, res) => {
    const { id } = req.params;
    if (!/^v\d{1,9}$/.test(id)) return res.status(400).json({ error: 'Invalid VNDB ID' });
    const hit = cache.get(id);
    if (hit && Date.now() - hit.at < TTL) return res.json(hit.value);
    if (Date.now() < retryAfter) return res.status(503).json({ error: 'VNClub temporarily unavailable' });
    try {
      if (!pending.has(id)) pending.set(id, load(id).finally(() => pending.delete(id)));
      const value = await pending.get(id);
      res.set('Cache-Control', 'public, max-age=300').json(value);
    } catch {
      // Avoid waiting on the same outage once for every beloved title.
      retryAfter = Date.now() + 30000;
      res.status(502).json({ error: 'VNClub recommendations unavailable' });
    }
  });
}
