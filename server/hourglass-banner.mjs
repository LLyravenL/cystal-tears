// A fixed, user-selected image only: this is not a general-purpose image proxy.
const SOURCE = 'https://files.catbox.moe/uhsqvs.png';
const MAX_BYTES = 8 * 1024 * 1024;
const TTL_MS = 60 * 60 * 1000;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function installHourglassBanner(app, { fetchImpl = fetch, now = Date.now } = {}) {
  let cached = null;
  let pending = null;
  async function load() {
    if (cached && cached.expires > now()) return cached.body;
    if (pending) return pending;
    pending = (async () => {
      const response = await fetchImpl(SOURCE, {
        redirect: 'error',
        signal: AbortSignal.timeout(9000),
        headers: { Accept: 'image/png' },
      });
      if (!response.ok || !/^image\/png(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) {
        await response.body?.cancel();
        throw Error('Selected banner unavailable');
      }
      const reader = response.body?.getReader();
      if (!reader) throw Error('Empty image');
      const parts = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > MAX_BYTES) {
          await reader.cancel();
          throw Error('Image too large');
        }
        parts.push(Buffer.from(value));
      }
      const body = Buffer.concat(parts);
      if (body.length < PNG_SIGNATURE.length || !body.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) throw Error('Invalid PNG');
      cached = { body, expires: now() + TTL_MS };
      return body;
    })();
    try { return await pending; } finally { pending = null; }
  }
  app.get('/api/hourglass-banner', async (_req, res) => {
    try {
      const body = await load();
      res.set('Content-Type', 'image/png');
      res.set('X-Content-Type-Options', 'nosniff');
      res.set('Cache-Control', 'private, max-age=3600');
      res.send(body);
    } catch {
      res.set('Cache-Control', 'no-store');
      res.status(503).end();
    }
  });
}
