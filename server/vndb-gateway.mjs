// VNDB, read by the server instead of the browser.
//
// The Kana API is CORS-open, so the page *can* call it directly — and on a modern phone it
// does. Older Android WebViews lose the request (TLS, mixed content, a failed preflight),
// which showed up as a title page with no synopsis and an empty search. So the browser asks
// our own origin instead, and only falls back to api.vndb.org if this route isn't there.
//
// The proxy is a whitelist, not a pipe: only the five request keys the page actually uses
// are forwarded, responses are cached briefly, and anything rated explicit is stripped here
// as well as in the client.

const ENDPOINT = "https://api.vndb.org/kana/vn";
const ALLOWED_KEYS = ["filters", "fields", "sort", "reverse", "results", "page"];
const CACHE_MS = 5 * 60 * 1000;
const CACHE_MAX = 80;

const cache = new Map();

const cacheKey = (body) => JSON.stringify(body);

function remember(key, value) {
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), value });
}

/** Defence in depth: the client filters too, but nothing explicit leaves this route. */
function presentable(vn) {
  if (!vn || !vn.id) return false;
  if (vn.content_rating === 2) return false;
  if ((vn.image?.sexual ?? 0) >= 2) return false;
  if ((vn.image?.violence ?? 0) >= 2) return false;
  return Boolean(vn.image?.url);
}

function cleanScreenshots(vn) {
  if (!Array.isArray(vn.screenshots)) return vn;
  return {
    ...vn,
    screenshots: vn.screenshots.filter(
      (s) => (s?.sexual ?? 0) < 2 && (s?.violence ?? 0) < 2,
    ),
  };
}

export function installVndbGateway(app, { log } = {}) {
  app.post("/api/vndb/vn", async (req, res) => {
    const input = req.body && typeof req.body === "object" ? req.body : {};
    const body = {};
    for (const key of ALLOWED_KEYS) {
      if (input[key] !== undefined) body[key] = input[key];
    }
    if (!body.filters || !Array.isArray(body.filters)) {
      res.status(400).json({ error: "filters are required" });
      return;
    }
    if (!body.fields || typeof body.fields !== "string") {
      res.status(400).json({ error: "fields are required" });
      return;
    }
    body.results = Math.min(Number(body.results) || 10, 25);

    const key = cacheKey(body);
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) {
      res.set("Cache-Control", "private, max-age=120");
      res.json(hit.value);
      return;
    }

    try {
      const upstream = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          // VNDB asks clients to identify themselves.
          "User-Agent": "crystal-tears/0.7 (visual novels shelf)",
        },
        body: JSON.stringify(body),
      });

      const text = await upstream.text();
      if (!upstream.ok) {
        log?.(`vndb ${upstream.status}: ${text.slice(0, 160)}`);
        res.status(upstream.status === 429 ? 429 : 502).json({ error: "vndb refused the query" });
        return;
      }

      let data;
      try {
        data = JSON.parse(text);
      } catch {
        res.status(502).json({ error: "vndb returned something unreadable" });
        return;
      }

      if (Array.isArray(data?.results)) {
        data.results = data.results.filter(presentable).map(cleanScreenshots);
      }

      remember(key, data);
      res.set("Cache-Control", "private, max-age=120");
      res.json(data);
    } catch (error) {
      log?.(`vndb gateway failed: ${error?.message || error}`);
      res.status(502).json({ error: "vndb unreachable" });
    }
  });
}
