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

/** Sanitize images without discarding a story's metadata for adult-edition art. */
const safeImage = (image) => Boolean(image?.url && Number.isFinite(image.sexual) && image.sexual < 1.5
  && Number.isFinite(image.violence) && image.violence < 2);
function cleanArtwork(vn) {
  return { ...vn, image: safeImage(vn.image) ? vn.image : null,
    screenshots: (vn.screenshots || []).filter(safeImage) };
}

// Story-only requests intentionally omit artwork. The old blanket image check
// erased every recommendation seed, so the browser got a successful but empty response.
const STORY_FIELDS = new Set([
  "id", "title", "alttitle", "titles.title", "tags.id", "tags.name", "tags.rating",
  "tags.category", "tags.spoiler", "developers.id", "developers.name",
  "description", "released", "rating", "votecount", "length", "length_minutes",
]);
const SCREEN_FIELDS = new Set(["id", "screenshots.url", "screenshots.dims", "screenshots.sexual", "screenshots.violence"]);
export function shapeVndbResults(results, fields) {
  const requested = String(fields).split(",").map((field) => field.trim());
  if (requested.some((field) => field.startsWith("screenshots.")) && requested.every((field) => SCREEN_FIELDS.has(field))) {
    return results.filter((vn) => /^v\d+$/.test(vn?.id || "")).map((vn) => ({
      id: vn.id,
      screenshots: (vn.screenshots || []).filter((image) => image?.url
        && Number.isFinite(image.sexual) && image.sexual < 1.5
        && Number.isFinite(image.violence) && image.violence < 2
        && Array.isArray(image.dims) && image.dims[0] > image.dims[1])
        .slice(0, 12).map(({ url, dims, sexual, violence }) => ({ url, dims, sexual, violence })),
    }));
  }
  const storyOnly = requested.length > 0 && requested.every((field) => STORY_FIELDS.has(field));
  if (!storyOnly) return results.filter((vn) => /^v\d+$/.test(vn?.id || "")).map(cleanArtwork);
  return results.filter((vn) => /^v\d+$/.test(vn?.id || "")).map((vn) => {
    const story = {};
    for (const name of ["id", "title", "alttitle", "description", "released", "rating", "votecount", "length", "length_minutes"])
      if (requested.includes(name) && vn[name] !== undefined) story[name] = vn[name];
    if (requested.includes("titles.title")) story.titles = (vn.titles || []).map(({ title }) => ({ title }));
    if (requested.some((field) => field.startsWith("tags."))) story.tags = (vn.tags || [])
      .filter((tag) => tag.category === "cont" && (tag.spoiler ?? 0) < 1)
      .map(({ id, name, rating, category, spoiler }) => ({ id, name, rating, category, spoiler }));
    if (requested.some((field) => field.startsWith("developers."))) story.developers = (vn.developers || [])
      .map(({ id, name }) => ({ id, name }));
    return story;
  });
}

/* ------------------------------------------------------------------ pictures

   Covers and screenshots live on VNDB's own CDN (t.vndb.org / s.vndb.org). Served straight to
   the page they are cross-origin over TLS, and the phones this shelf is built for drop them:
   an Android 6 WebView with an old TLS stack shows a table of blank prints. Handing the browser
   a same-origin address instead - /api/vndb/img?u=... - sidesteps the handshake, the hotlink
   policy and any data-saver rule, and it is the only way those pictures have ever appeared on
   the device that reported it.

   The route is an allow-list: two hosts, https only, images only, capped, cached. */

const IMAGE_HOSTS = new Set(["t.vndb.org", "s.vndb.org"]);
const IMAGE_MAX_BYTES = 8 * 1024 * 1024;
const IMAGE_CACHE_MAX = 90;
const imageCache = new Map();

function allowedImage(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    if (!IMAGE_HOSTS.has(parsed.hostname)) return false;
    if (!/\.(jpg|jpeg|png|webp)$/i.test(parsed.pathname)) return false;
    return parsed.toString();
  } catch {
    return false;
  }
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
        res.status(upstream.status === 400 ? 400 : upstream.status === 429 ? 429 : 502).json({ error: "vndb refused the query" });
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
        data.results = shapeVndbResults(data.results, body.fields);
      }

      remember(key, data);
      res.set("Cache-Control", "private, max-age=120");
      res.json(data);
    } catch (error) {
      log?.(`vndb gateway failed: ${error?.message || error}`);
      res.status(502).json({ error: "vndb unreachable" });
    }
  });

  app.get("/api/vndb/img", async (req, res) => {
    const target = allowedImage(String(req.query.u || ""));
    if (!target) {
      res.status(400).json({ error: "not a vndb picture" });
      return;
    }
    const hit = imageCache.get(target);
    if (hit && Date.now() - hit.at < 7 * 24 * 3600 * 1000) {
      res.set("Content-Type", hit.type);
      res.set("Cache-Control", "public, max-age=604800, immutable");
      res.end(hit.body);
      return;
    }
    try {
      const upstream = await fetch(target, {
        headers: {
          Accept: "image/*",
          "User-Agent": "crystal-tears/0.7 (visual novels shelf)",
        },
      });
      if (!upstream.ok) {
        res.status(404).json({ error: "vndb picture missing" });
        return;
      }
      const type = upstream.headers.get("content-type") || "image/jpeg";
      if (!/^image\//i.test(type)) {
        res.status(415).json({ error: "not a picture" });
        return;
      }
      const body = Buffer.from(await upstream.arrayBuffer());
      if (body.length > IMAGE_MAX_BYTES) {
        res.status(413).json({ error: "picture too large" });
        return;
      }
      if (imageCache.size >= IMAGE_CACHE_MAX) {
        imageCache.delete(imageCache.keys().next().value);
      }
      imageCache.set(target, { at: Date.now(), type, body });
      res.set("Content-Type", type);
      res.set("Cache-Control", "public, max-age=604800, immutable");
      res.end(body);
    } catch (error) {
      log?.(`vndb picture failed: ${error?.message || error}`);
      res.status(502).json({ error: "vndb picture unreachable" });
    }
  });
}
