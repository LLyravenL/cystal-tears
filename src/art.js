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
  "media.kitsu.app",
  "media.kitsu.io",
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

/**
 * The addresses for ONE picture, cheapest first: every direct size it can name, then this site's
 * copies of those sizes.
 *
 * This is the order that matters. `artChain` puts the hop straight behind each address, which is
 * right for a room that draws a picture as a CSS background and cannot walk at all — but wrong for
 * an `<img>`, where it means a picture whose sharpest size does not exist spends a full round trip
 * to our own server failing at a URL before the browser is allowed to try the size it has in its
 * cache. Direct addresses are nearly free to reject (cached 404, refused connection); a copy costs
 * a server round trip. So all of the former, then all of the latter.
 */
export function artPicture(...values) {
  const direct = [];
  for (const value of values) {
    for (const url of artLadder(value)) if (url && !direct.includes(url)) direct.push(url);
  }
  const hops = [];
  for (const url of direct) {
    const hop = artProxy(url);
    if (hop && !hops.includes(hop)) hops.push(hop);
  }
  return direct.concat(hops);
}

// An address that refused once is not worth asking again. The picture that refused is remembered in
// this browser, so the next render — on this page or the next one — starts at an address that
// works instead of re-living the failure. How long that lasts depends on what went wrong: a missing
// file stays missing for a week, a rate limit is forgiven in two minutes, and an unexplained
// failure — a phone that lost its signal for a second — in an hour.
const ART_REFUSED_STORE = "ct-art-refused";
const ART_GONE_MS = 7 * 86400000;
const ART_BUSY_MS = 120000;
const ART_UNCLEAR_MS = 3600000;

const artForgiveness = (kind) =>
  kind === "busy" ? ART_BUSY_MS : kind === "unclear" ? ART_UNCLEAR_MS : ART_GONE_MS;

export function createArtMemory({ storage = null, now = () => Date.now(), limit = 240 } = {}) {
  let state = null;
  const read = () => {
    if (state) return state;
    state = {};
    try {
      const saved = JSON.parse(storage?.getItem(ART_REFUSED_STORE) || "{}") || {};
      for (const url in saved) {
        if (saved[url] && Number(saved[url].at) > 0) state[url] = saved[url];
      }
    } catch {
      state = {};
    }
    return state;
  };
  const write = () => {
    if (!storage) return;
    try {
      const ranked = Object.keys(read())
        .map((url) => [url, read()[url]])
        .sort((a, b) => b[1].at - a[1].at)
        .slice(0, limit);
      const out = {};
      for (const [url, entry] of ranked) out[url] = entry;
      storage.setItem(ART_REFUSED_STORE, JSON.stringify(out));
    } catch {
      // Storage full or blocked: the memory is a shortcut, never a requirement.
    }
  };
  return {
    /** Has this address refused recently? */
    refused(url) {
      const entry = read()[String(url || "")];
      if (!entry) return false;
      return now() - entry.at < artForgiveness(entry.kind);
    },
    /** Record how an address answered. `ok` forgets any earlier refusal. */
    note(url, ok, status = 0) {
      const key = String(url || "");
      if (!key) return;
      const table = read();
      if (ok) {
        if (!table[key]) return;
        delete table[key];
      } else {
        const code = Number(status);
        table[key] = { at: now(), kind: code === 429 ? "busy" : code >= 400 ? "gone" : "unclear" };
      }
      write();
    },
  };
}

const browserStorage = (() => {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
})();

/** What this browser has learned about which picture addresses work. */
export const artMemory = createArtMemory({ storage: browserStorage });

/**
 * `artPicture` without the addresses this browser already knows refuse to answer, so a stale
 * "sharper" guess cannot cost the same round trip on every visit. If every address is remembered
 * as refused the whole list is returned anyway: a remembered failure is a hint, not a verdict.
 */
export function createArtOrder(memory = artMemory) {
  return (...values) => {
    const all = artPicture(...values);
    const fresh = all.filter((url) => !memory.refused(url));
    return fresh.length ? fresh : all;
  };
}

/** The order the site draws pictures in, using what this browser has learned. */
export const artOrder = createArtOrder(artMemory);
