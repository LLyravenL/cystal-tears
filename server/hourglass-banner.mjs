// A fixed, user-selected image only: this is not a general-purpose image proxy.
const SOURCE = 'https://files.catbox.moe/uhsqvs.png';
const MAX_BYTES = 8 * 1024 * 1024;
const TTL_MS = 60 * 60 * 1000;
// A large picture fetched cold can take several seconds; a 5 s cutoff failed it every time.
const FETCH_TIMEOUT_MS = 20000;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function installSelectedBanner(app, { fetchImpl = fetch, now = Date.now } = {}, { source, route, type, signature }) {
  let cached = null;
  let pending = null;
  async function load() {
    if (cached && cached.expires > now()) return cached.body;
    if (pending) return pending;
    pending = (async () => {
      const response = await fetchImpl(source, {
        redirect: 'error',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { Accept: type },
      });
      if (!response.ok || (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() !== type) {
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
      if (body.length < signature.length || !body.subarray(0, signature.length).equals(signature)) throw Error('Invalid PNG');
      cached = { body, expires: now() + TTL_MS };
      return body;
    })();
    try { return await pending; } finally { pending = null; }
  }
  // Fetch the picture at start-up rather than on the first visitor's page: that visitor would
  // otherwise wait for the whole cold download. A failed warm-up is simply retried on request.
  load().catch(() => {});
  app.get(route, async (_req, res) => {
    try {
      const body = await load();
      res.set('Content-Type', type);
      res.set('X-Content-Type-Options', 'nosniff');
      res.set('Cache-Control', 'private, max-age=3600');
      res.send(body);
    } catch {
      res.set('Cache-Control', 'no-store');
      res.status(503).end();
    }
  });
}

export function installHourglassBanner(app, options = {}) {
  installSelectedBanner(app, options, { source: SOURCE, route: '/api/hourglass-banner', type: 'image/png', signature: PNG_SIGNATURE });
}

export function installFutariBanner(app, options = {}) {
  installSelectedBanner(app, options, { source: 'https://files.catbox.moe/592rlb.jpg', route: '/api/futari-banner', type: 'image/jpeg', signature: Buffer.from([0xff, 0xd8, 0xff]) });
}
