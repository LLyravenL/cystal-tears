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

/**
 * The same picture, at the size it was uploaded.
 *
 * Three hosts hand out shrunken copies under a name that says so, and every one of them looks like
 * a blur on a card that draws it bigger:
 *   - MyAnimeList writes `…/r/100x140/images/…` for a list thumbnail, and `…/images/…` is the upload;
 *   - MAL's `l` before the extension means "large" (≈425px), and dropping it gives the upload again;
 *   - AniList keeps the same cover at `/cover/small|medium|large/`, so the folder is the size.
 * Anything else is returned untouched.
 */
export function sharpenArt(url) {
  const text = String(url || "").trim();
  if (!text) return "";
  // A query string can carry MAL's cache-buster; it belongs to whichever file we ask for.
  const [path, query = ""] = text.split(/\?([\s\S]*)$/);
  const suffix = query ? `?${query}` : "";

  const resized = path.match(/^(https?:\/\/cdn\.myanimelist\.net)\/r\/\d+x\d+(\/images\/.+)$/i);
  const base = resized ? `${resized[1]}${resized[2]}` : path;

  if (/^https?:\/\/cdn\.myanimelist\.net\/images\//i.test(base)) {
    const large = base.match(/^(.*)l\.(jpe?g|png|webp)$/i);
    if (large) return `${large[1]}.${large[2]}${suffix}`;
  }

  const anilist = base.match(/^(https?:\/\/s4\.anilist\.co\/.+\/cover)\/(small|medium)\/(.+)$/i);
  if (anilist) return `${anilist[1]}/large/${anilist[3]}${suffix}`;

  return resized ? `${base}${suffix}` : text;
}

/** The size below the one an address names, when it names one. Empty when it does not. */
export function smallerArt(url) {
  const text = String(url || "").trim();
  if (!text) return "";
  const [path, query = ""] = text.split(/\?([\s\S]*)$/);
  const suffix = query ? `?${query}` : "";
  // MyAnimeList keeps the "large" beside the upload, under the same name with an `l`.
  if (/^https?:\/\/cdn\.myanimelist\.net\/images\//i.test(path)) {
    if (/l\.(jpe?g|png|webp)$/i.test(path)) return "";
    return `${path.replace(/\.(jpe?g|png|webp)$/i, "l.$1")}${suffix}`;
  }
  // AniList keeps the same file at three sizes; `medium` is the one below `large`.
  const anilist = path.match(/^(https?:\/\/s4\.anilist\.co\/.+\/cover)\/large\/(.+)$/i);
  if (anilist) return `${anilist[1]}/medium/${anilist[2]}${suffix}`;
  return "";
}

/**
 * The addresses for one picture, best first: the sharper size, the one we were given, and the size
 * below it.
 *
 * An address that names a bigger file than exists is a dead end on its own — the card can only walk
 * away from it if it knows where to walk to. Keeping all three costs nothing until a picture fails,
 * and it means a wrong guess about the size is never the reason a poster is missing.
 */
export function artLadder(url) {
  const text = String(url || "").trim();
  if (!text) return [];
  const out = [];
  const sharp = sharpenArt(text);
  for (const candidate of [sharp, text, smallerArt(sharp), smallerArt(text)]) {
    if (candidate && !out.includes(candidate)) out.push(candidate);
  }
  return out;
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
  const out = [];
  for (const value of urls) {
    const url = String(value || "").trim();
    if (!url) continue;
    const hop = artProxy(url);
    // Each picture keeps its place in the list, with its own second address right behind it — or in
    // front of it, in the room, where the device is known to need the near one. Hoisting every hop
    // above every original was wrong: the DJ's picture is already ours and has no hop at all, so it
    // ended up behind the album art it was supposed to stand in front of.
    for (const candidate of hop ? (proxyFirst ? [hop, url] : [url, hop]) : [url]) {
      if (!out.includes(candidate)) out.push(candidate);
    }
  }
  return out;
}
