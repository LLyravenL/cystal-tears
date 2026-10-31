// Share page for one anime: GET /share/anime/:id (rewritten here by vercel.json).
// Link previews (WhatsApp, Telegram, ...) only read the HTML head and do not run scripts, so this
// returns Open Graph tags with the anime's title, synopsis and banner. Browsers are then sent on
// to the app at /?anime=:id, which opens that title (after the site password, if it is asked).
import { pickTmdbBackdrop } from "../src/tmdb-match.js";

const TENRAI = "https://api.tenrai.org/v1";
const TMDB_API = "https://api.themoviedb.org/3";
const TMDB_IMG = "https://image.tmdb.org/t/p/w1280";

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Short plain-text synopsis: MAL's "[Written by MAL Rewrite]" tag removed, whitespace collapsed.
export function cleanSynopsis(text, max = 220) {
  const plain = String(text || "")
    .replace(/\[Written by [^\]]*\]/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= max) return plain;
  return plain.slice(0, max - 1).replace(/\s+\S*$/, "") + "…";
}

/** Full HTML page for a share link. `anime` is {id, title, synopsis, image}. */
export function buildShareHtml({ origin, anime }) {
  const id = Number(anime.id);
  const title = anime.title || "Anime";
  const description = anime.synopsis || `Watch ${title} on Crystal Tears.`;
  const shareUrl = `${origin}/share/anime/${id}`;
  const appPath = `/?anime=${id}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Crystal Tears</title>
<meta name="description" content="${escapeHtml(description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Crystal Tears">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:image" content="${escapeHtml(anime.image)}">
<meta property="og:image:alt" content="${escapeHtml(title)}">
<meta property="og:url" content="${escapeHtml(shareUrl)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(title)}">
<meta name="twitter:description" content="${escapeHtml(description)}">
<meta name="twitter:image" content="${escapeHtml(anime.image)}">
<link rel="canonical" href="${escapeHtml(shareUrl)}">
<meta http-equiv="refresh" content="0; url=${escapeHtml(appPath)}">
</head>
<body>
<p>Opening <a href="${escapeHtml(appPath)}">${escapeHtml(title)}</a> on Crystal Tears…</p>
<script>location.replace(${JSON.stringify(appPath)});</script>
</body>
</html>
`;
}

async function getJson(url, ms = 8000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// TMDB backdrop, found the same way as the title page. Uses the key that is already set for the
// build (VITE_TMDB_API_KEY); TMDB_API_KEY also works if it is set separately.
async function tmdbBackdrop(title) {
  const key = process.env.VITE_TMDB_API_KEY || process.env.TMDB_API_KEY;
  if (!key || !title) return null;
  const q = encodeURIComponent(title);
  const search = (kind) => getJson(`${TMDB_API}/search/${kind}?api_key=${key}&query=${q}`).catch(() => null);
  const [tv, movie] = await Promise.all([search("tv"), search("movie")]);
  const results = [...((tv && tv.results) || []), ...((movie && movie.results) || [])];
  const path = pickTmdbBackdrop(results, title);
  return path ? `${TMDB_IMG}${path}` : null;
}

export default async function handler(req, res) {
  const raw = (req.query && req.query.id) || new URL(req.url, "https://x").searchParams.get("id") || "";
  const id = /^\d+$/.test(String(raw)) ? Number(raw) : 0;
  const host = (req.headers && (req.headers["x-forwarded-host"] || req.headers.host)) || "crystal-tears.vercel.app";
  const origin = `https://${host}`;

  if (!id) {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.status(404).send("Not found");
    return;
  }

  let anime = { id, title: "Anime", synopsis: "", image: `${origin}/aero-world.jpg` };
  try {
    const { data } = await getJson(`${TENRAI}/anime/${id}/full`);
    const title = data.title_english || data.title || anime.title;
    const fallback = (data.images && data.images.jpg && (data.images.jpg.large_image_url || data.images.jpg.image_url))
      || (data.trailer && data.trailer.images && data.trailer.images.maximum_image_url)
      || anime.image;
    const banner = await tmdbBackdrop(title).catch(() => null);
    anime = { id, title, synopsis: cleanSynopsis(data.synopsis), image: banner || fallback };
  } catch {
    // Tenrai unavailable: still send the visitor to the app, with the generic preview.
  }

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  res.status(200).send(buildShareHtml({ origin, anime }));
}
