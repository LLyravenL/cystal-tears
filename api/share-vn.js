// Link unfurlers do not execute the React app. Serve public preview metadata for
// curated walkthroughs, then send people to the existing deep link after access.
import { sharedVn } from '../src/vn-share.js';
import { escapeHtml } from './share-anime.js';

export function buildVnShareHtml({ origin, novel }) {
  const id = novel.id; // The handler accepts only ids from the curated catalogue.
  const title = novel.title;
  const description = `Watch ${title} on Crystal Tears.`;
  const shareUrl = `${origin}/share/vn/${id}`;
  const image = `${origin}/vn/share/${id}.jpg`;
  const appPath = `/?vn=${encodeURIComponent(id)}`;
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
<meta property="og:image" content="${escapeHtml(image)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${escapeHtml(title)}">
<meta property="og:url" content="${escapeHtml(shareUrl)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(title)}">
<meta name="twitter:description" content="${escapeHtml(description)}">
<meta name="twitter:image" content="${escapeHtml(image)}">
<link rel="canonical" href="${escapeHtml(shareUrl)}">
<meta http-equiv="refresh" content="0; url=${escapeHtml(appPath)}">
</head>
<body>
<p>Opening <a href="${escapeHtml(appPath)}">${escapeHtml(title)}</a> on Crystal Tears…</p>
<script>location.replace(${JSON.stringify(appPath)});</script>
</body>
</html>\n`;
}

function requestOrigin(req) {
  const host = String(req.headers?.['x-forwarded-host'] || req.headers?.host || 'crystal-tears.vercel.app').split(',')[0].trim();
  const safeHost = /^[a-z0-9.:-]+$/i.test(host) ? host : 'crystal-tears.vercel.app';
  const forwarded = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  const protocol = forwarded === 'http' || forwarded === 'https' ? forwarded : 'https';
  return `${protocol}://${safeHost}`;
}

// Express supplies the configured front-end origin; Vercel uses its forwarded host.
export function sendVnShare(req, res, origin = requestOrigin(req)) {
  const novel = sharedVn(req.params?.id || req.query?.id || '');
  if (!novel) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(404).send('Not found');
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  return res.status(200).send(buildVnShareHtml({ origin, novel }));
}
export default function handler(req, res) { return sendVnShare(req, res); }
