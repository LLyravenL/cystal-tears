// src/art.js
// Where a picture comes from, and what to do when the device cannot reach it.
//
// Old Android WebViews (a Fire tablet, a phone on 6.0) load this site perfectly and then fail on
// direct HTTPS calls to the third-party hosts that hold the pictures — the same failure the
// catalogue already routes around with /tmdb-img and /tenrai-api. So every artwork URL here has a
// second address: the same picture, fetched by our own server and handed over same-origin.
//
// Direct first, proxy second. A browser that can reach the CDN never pays for the hop; one that
// cannot gets the picture anyway, because the <img> that failed simply tries the next address.

/** The hosts this site takes artwork from. Anything else is not proxied, at either end. */
export const ART_HOSTS = [
  "s4.anilist.co",
  "img.anili.st",
  "cdn.myanimelist.net",
  "image.tmdb.org",
  "i.ytimg.com",
  "static.r-a.d.io",
  "r-a.d.io",
  "media.listen.moe",
  "listen.moe",
];

const HOSTS = new Set(ART_HOSTS);

/** Is this a URL we are willing to fetch on someone's behalf? */
export function artHostAllowed(url) {
  try {
    const parsed = new URL(String(url));
    return /^https?:$/.test(parsed.protocol) && HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** The same picture, served by our own origin. Empty when the URL is not one we may fetch. */
export function artProxy(url) {
  const text = String(url || "").trim();
  if (!text || !artHostAllowed(text)) return "";
  return `/api/art?u=${encodeURIComponent(text)}`;
}

/**
 * The addresses to try for one picture, in order: the original, then the proxy.
 *
 * Same-origin paths (`/101-cover.webp`, a data URL, an empty slot) are left alone — they need no
 * help and the proxy would refuse them.
 */
export function artChain(urls = [], proxyFirst = false) {
  const direct = [];
  const proxied = [];
  for (const value of urls) {
    const url = String(value || "").trim();
    if (!url) continue;
    if (!direct.includes(url)) direct.push(url);
    const hop = artProxy(url);
    if (hop && !proxied.includes(hop)) proxied.push(hop);
  }
  // A room that is *known* to draw on a device which cannot reach the CDN asks for the near address
  // first; everywhere else the direct one is quicker and the proxy is only the safety net.
  return proxyFirst ? [...proxied, ...direct] : [...direct, ...proxied];
}
