// src/catalogue.js
import { xhrJson } from "./xhr.js";
import { apiJson } from "./network.js";
import { filterExcludedTitles } from "./excluded-titles.js";
import { exceedsAgeRating, allowedAgeBands, ageRatingFromMal } from "./age-rating.js";
import { pickTmdbBackdrop, pickTmdbMatch, pickTitleTmdbBackdrop, pickTitleTmdbLogoMatch, pickTmdbLogoPath } from "./tmdb-match.js";
import { mappedTmdbSeason, matchEpisodeShow, unambiguousSeason, tmdbEpisodeItems } from "./tmdb-episode-match.js";
import { ferrariEmbedUrl, bugattiEmbedUrl, tmdbEpisodePosition } from "./ferrari-url.js";

const memory = new Map();
const pending = new Map();
let cooldown = 0;

const STORE = "ct-tenrai-catalogue-v3";

// Same-origin catalogue proxies. Old Android WebViews failed on direct HTTPS calls to
// these third-party hosts (while the site itself loaded), so every build goes through
// the same origin: Vite in dev, vercel.json / netlify-build.mjs / server/index.mjs in production.
const TENRAI_BASE = "/tenrai-api";
const TMDB_API = "/tmdb-api";
const TMDB_IMG = "/tmdb-img";
const TTL = 60 * 60 * 1000; // 1 hour
const STALE = 7 * 86400000; // 7 days

function stored() {
  try { return JSON.parse(localStorage.getItem(STORE) || "{}"); } catch { return {}; }
}

function write(key, item) {
  try {
    const all = stored();
    all[key] = item;
    const limited = Object.fromEntries(Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 18));
    localStorage.setItem(STORE, JSON.stringify(limited));
  } catch {}
}

function announce(message) {
  window.dispatchEvent(new CustomEvent("ct-catalogue-notice", { detail: message }));
}

export async function fetchJikan(endpoint, options = {}) {
  const key = endpoint;
  const saved = memory.get(key) || (options.persist === false ? null : stored()[key]);
  
  if (saved && Date.now() - saved.at < TTL) return saved.data;
  if (pending.has(key)) return pending.get(key);

  const work = (async () => {
    try {
      if (Date.now() < cooldown) throw Error("Tenrai API is rate-limiting. Please wait a moment.");

      // Same-origin proxy (Vite in dev, Netlify/Vercel/Express in production), so older
      // Android WebViews never open their own HTTPS connection to api.tenrai.org.
      // Requests use the XMLHttpRequest wrapper (src/xhr.js).
      let d;
      try {
        d = await xhrJson(`${TENRAI_BASE}/${endpoint}`, {
          headers: { Accept: "application/json" },
          timeout: 20000,
        });
      } catch (err) {
        if (err.status === 429) {
          cooldown = Date.now() + 2000;
          throw Error("Tenrai is rate-limiting requests.");
        }
        if (err.status) throw Error(`Tenrai API error: ${err.status}`);
        throw err;
      }

      const item = { data: d, at: Date.now() };
      memory.set(key, item);
      
      if (options.persist !== false) write(key, item);
      return d;
    } catch (e) {
      if (saved && Date.now() - saved.at < STALE) {
        announce("Tenrai is unavailable right now. Showing previously loaded info.");
        return saved.data;
      }
      throw e;
    }
  })();

  pending.set(key, work);
  try { return await work; } finally { pending.delete(key); }
}

// Persist successful TMDB searches across visits; banners and posters share the result.
const TMDB_STORE = "ct-tmdb-search-v1";
const TMDB_TTL = 86400000;
function readTMDbSearch(key) {
  try {
    const entry = JSON.parse(localStorage.getItem(TMDB_STORE) || "{}")[key];
    return entry && Date.now() - entry.at < TMDB_TTL ? entry.data : null;
  } catch { return null; }
}
function saveTMDbSearch(key, data) {
  try {
    const entries = JSON.parse(localStorage.getItem(TMDB_STORE) || "{}");
    entries[key] = { at: Date.now(), data };
    localStorage.setItem(TMDB_STORE, JSON.stringify(Object.fromEntries(
      Object.entries(entries).sort((a, b) => b[1].at - a[1].at).slice(0, 40)
    )));
  } catch { /* storage may be disabled or full */ }
}
const tmdbSearchMemory = new Map();
const tmdbSearchPending = new Map();

function searchTMDb(title) {
  const apiKey = import.meta.env.VITE_TMDB_API_KEY;
  if (!apiKey || !title) return Promise.resolve({ tv: [], movie: [] });
  const key = String(title).trim().toLowerCase();
  if (tmdbSearchMemory.has(key)) return Promise.resolve(tmdbSearchMemory.get(key));
  const saved = readTMDbSearch(key);
  if (saved) return Promise.resolve(saved);
  if (tmdbSearchPending.has(key)) return tmdbSearchPending.get(key);
  const query = encodeURIComponent(title);
  // Both searches run in parallel; a failed search simply contributes no results.
  const work = Promise.all([
    xhrJson(`${TMDB_API}/search/tv?api_key=${apiKey}&query=${query}`, { timeout: 15000 }).catch(() => null),
    xhrJson(`${TMDB_API}/search/movie?api_key=${apiKey}&query=${query}`, { timeout: 15000 }).catch(() => null),
  ]).then(([tvData, movieData]) => {
    const found = {
      tv: Array.isArray(tvData?.results) ? tvData.results : [],
      movie: Array.isArray(movieData?.results) ? movieData.results : [],
      complete: Array.isArray(tvData?.results) && Array.isArray(movieData?.results),
    };
    if (found.complete) {
      tmdbSearchMemory.set(key, found);
      saveTMDbSearch(key, found);
    }
    return found;
  }).catch(() => ({ tv: [], movie: [], complete: false }))
    .finally(() => tmdbSearchPending.delete(key));
  tmdbSearchPending.set(key, work);
  return work;
}

/**
 * Fetches a wide backdrop image from TMDB using the anime title.
 * Uses the XMLHttpRequest wrapper and the same-origin TMDB proxy (see TMDB_API / TMDB_IMG).
 */
export async function fetchTMDbBanner(title) {
  try {
    const found = await searchTMDb(title);
    const backdrop = pickTmdbBackdrop(found.tv.concat(found.movie), title);
    if (!backdrop) return null;
    return `${TMDB_IMG}/t/p/w1280${backdrop}`;
  } catch (error) {
    return null;
  }
}

/** Starts the title searches early so they are ready when the banner needs them. Results are kept
 * by searchTMDb, so the later pick reuses them instead of asking again. */
export function warmTMDbTitleSearch(names = []) {
  const terms = [...new Set(names.filter(name => typeof name === "string" && name.trim()))];
  for (const name of terms) searchTMDb(name).catch(() => {});
}

/** Title pages require the correct adaptation, not merely a similarly named hit.
 * Search all known names together; the existing search cache deduplicates calls. */
export async function fetchTMDbTitleBanner({ names = [], format, year } = {}) {
  const terms = [...new Set(names.filter(name => typeof name === "string" && name.trim()))];
  if (!terms.length) return null;
  const responses = await Promise.all(terms.map(name => searchTMDb(name).catch(() => ({ tv: [], movie: [] }))));
  const found = { tv: responses.flatMap(result => result.tv), movie: responses.flatMap(result => result.movie) };
  const backdrop = pickTitleTmdbBackdrop(found, { names: terms, format, year });
  // Straight from TMDB's image CDN, which is close to the reader. Our copy (/api/art) is the
  // fallback behind it, ranked in artPicture; routing every backdrop through the server cost a
  // second hop and an uncached download on each visit.
  return backdrop ? `https://image.tmdb.org/t/p/w1280${backdrop}` : null;
}

// Logos are optional. Reuse the existing same-origin TMDB search, reject ambiguous
// adaptations and keep successful results bounded across visits. Failed/empty lookups
// are retried after a short cooldown rather than being mistaken for a permanent absence.
const TMDB_LOGO_STORE = "ct-tmdb-logos-v1";
const tmdbLogoMemory = new Map();
const tmdbLogoPending = new Map();
const TMDB_LOGO_TTL = 7 * 86400000;
const TMDB_LOGO_RETRY = 5 * 60000;
function rememberTMDbLogo(key, entry) {
  tmdbLogoMemory.delete(key);
  tmdbLogoMemory.set(key, entry);
  while (tmdbLogoMemory.size > 100) tmdbLogoMemory.delete(tmdbLogoMemory.keys().next().value);
}

export async function fetchTMDbTitleLogo({ names = [], format, year } = {}) {
  const apiKey = import.meta.env.VITE_TMDB_API_KEY;
  const terms = [...new Set(names.filter(name => typeof name === "string" && name.trim()).map(name => name.trim()))];
  if (!apiKey || !terms.length) return null;
  const key = JSON.stringify([terms, String(format || "").toUpperCase(), Number(year) || 0]);
  const memo = tmdbLogoMemory.get(key);
  if (memo && Date.now() - memo.at < (memo.url ? TMDB_LOGO_TTL : TMDB_LOGO_RETRY)) return memo.url;
  try {
    const saved = JSON.parse(localStorage.getItem(TMDB_LOGO_STORE) || "{}")[key];
    if (saved && Date.now() - saved.at < TMDB_LOGO_TTL && typeof saved.url === "string" && /^\/tmdb-img\/t\/p\/w500\/[a-z0-9_-]+\.(?:png|webp|svg)$/i.test(saved.url)) {
      rememberTMDbLogo(key, saved);
      return saved.url;
    }
  } catch { /* storage is optional */ }
  if (tmdbLogoPending.has(key)) return tmdbLogoPending.get(key);
  const work = (async () => {
    try {
      const results = await Promise.all(terms.map(name => searchTMDb(name)));
      // Old persisted searches were saved only when both calls succeeded; new ones
      // explicitly report incomplete upstream responses, which cannot prove uniqueness.
      if (results.some(result => result.complete === false)) return null;
      const found = { tv: results.flatMap(result => result.tv), movie: results.flatMap(result => result.movie) };
      const match = pickTitleTmdbLogoMatch(found, { names: terms, format, year });
      if (!match) return null;
      const images = await xhrJson(`${TMDB_API}/${match.kind}/${match.id}/images?api_key=${encodeURIComponent(apiKey)}`, { timeout: 15000 });
      const path = pickTmdbLogoPath(images?.logos);
      return path ? `${TMDB_IMG}/t/p/w500${path}` : null;
    } catch { return null; }
  })().then(url => {
    const entry = { at: Date.now(), url };
    rememberTMDbLogo(key, entry);
    // Do not persist missing results or transient failures.
    if (url) try {
      const saved = JSON.parse(localStorage.getItem(TMDB_LOGO_STORE) || "{}");
      saved[key] = entry;
      localStorage.setItem(TMDB_LOGO_STORE, JSON.stringify(Object.fromEntries(
        Object.entries(saved).sort((a, b) => b[1].at - a[1].at).slice(0, 100)
      )));
    } catch { /* storage is optional */ }
    return url;
  }).finally(() => tmdbLogoPending.delete(key));
  tmdbLogoPending.set(key, work);
  return work;
}

/** Vertical TMDB poster for the anime title (used behind the player when TVMaze has no match). */
export async function fetchTMDbPoster(title) {
  try {
    const found = await searchTMDb(title);
    const match = pickTmdbMatch(found.tv.concat(found.movie), title);
    if (!match || !match.poster_path) return null;
    return `${TMDB_IMG}/t/p/w780${match.poster_path}`;
  } catch (error) {
    return null;
  }
}

// Wide art for the sound room: the same show's backdrops, several of them, so the player can sit on
// a slow slideshow instead of one frozen image. Cached per title for the session.
const tmdbArtMemory = new Map();
const tmdbArtPending = new Map();

export async function fetchTMDbArtwork(title, limit = 5) {
  const key = String(title || "").trim().toLowerCase();
  if (!key) return [];
  if (tmdbArtMemory.has(key)) return tmdbArtMemory.get(key);
  if (tmdbArtPending.has(key)) return tmdbArtPending.get(key);
  const work = (async () => {
    const apiKey = import.meta.env.VITE_TMDB_API_KEY;
    if (!apiKey) return [];
    try {
      const found = await searchTMDb(title);
      const tv = pickTmdbMatch(found.tv, title);
      const movie = tv ? null : pickTmdbMatch(found.movie, title);
      const best = tv || movie;
      const urls = [];
      if (best) {
        const kind = tv ? "tv" : "movie";
        const images = await xhrJson(`${TMDB_API}/${kind}/${best.id}/images?api_key=${apiKey}`, { timeout: 15000 }).catch(() => null);
        for (const shot of (images?.backdrops || []).slice(0, limit)) {
          if (shot?.file_path) urls.push(`${TMDB_IMG}/t/p/w1280${shot.file_path}`);
        }
        if (best.backdrop_path) urls.push(`${TMDB_IMG}/t/p/w1280${best.backdrop_path}`);
        if (best.poster_path) urls.push(`${TMDB_IMG}/t/p/w780${best.poster_path}`);
      }
      // Other search hits are still the same show's art often enough to be worth the variety.
      for (const hit of [...found.tv, ...found.movie].slice(0, 4)) {
        if (hit?.backdrop_path) urls.push(`${TMDB_IMG}/t/p/w1280${hit.backdrop_path}`);
      }
      return [...new Set(urls)].slice(0, limit);
    } catch (error) {
      return [];
    }
  })().then((art) => {
    tmdbArtMemory.set(key, art);
    return art;
  }).finally(() => tmdbArtPending.delete(key));
  tmdbArtPending.set(key, work);
  return work;
}

const tmdbSeasonsMemory = new Map();

async function resolveTmdbShowPosition(title, number) {
  const apiKey = import.meta.env.VITE_TMDB_API_KEY;
  if (!apiKey) return null;
  const found = await searchTMDb(title);
  const show = pickTmdbMatch(found.tv, title);
  if (!show) return null;
  let seasons = tmdbSeasonsMemory.get(show.id);
  if (!seasons) {
    try {
      const detail = await xhrJson(`${TMDB_API}/tv/${show.id}?api_key=${apiKey}`, { timeout: 15000 });
      seasons = (detail && detail.seasons) || [];
    } catch (error) {
      seasons = [];
    }
    tmdbSeasonsMemory.set(show.id, seasons);
  }
  return { show, position: tmdbEpisodePosition(seasons, number) };
}

/**
 * Ferrari embed URL for an anime episode, or null when TMDB has no TV match for the title.
 * Only TV shows are used (the embed is keyed by TV id); movies never match.
 */
export async function fetchFerrariUrl(title, number) {
  const resolved = await resolveTmdbShowPosition(title, number);
  if (!resolved) return null;
  const { show, position } = resolved;
  // The watermark needs an absolute https address, so it is only requested on the secure site.
  const logo = typeof window !== "undefined" && window.location.protocol === "https:" ? `${window.location.origin}/icons/icon-192.png` : "";
  return ferrariEmbedUrl(show.id, position.season, position.episode, { title, logo });
}

/**
 * Bugatti embed URL (iShowStream) for an anime episode, or null when TMDB has no TV match.
 */
export async function fetchBugattiUrl(title, number, startAt = 0) {
  const resolved = await resolveTmdbShowPosition(title, number);
  if (!resolved) return null;
  const { show, position } = resolved;
  return bugattiEmbedUrl(show.id, position.season, position.episode, startAt);
}

// Per-session cache for fetchTMDbBannerCached (Continue Watching cards).
const tmdbBannerMemory = new Map();
const tmdbBannerPending = new Map();

/** Same as fetchTMDbBanner, but each title is looked up once per session. Resolves to null when nothing matches. */
export function fetchTMDbBannerCached(title) {
  const key = String(title || "").trim().toLowerCase();
  if (!key) return Promise.resolve(null);
  if (tmdbBannerMemory.has(key)) return Promise.resolve(tmdbBannerMemory.get(key));
  if (tmdbBannerPending.has(key)) return tmdbBannerPending.get(key);
  const work = fetchTMDbBanner(title).then((url) => {
    tmdbBannerMemory.set(key, url);
    return url;
  }).finally(() => tmdbBannerPending.delete(key));
  tmdbBannerPending.set(key, work);
  return work;
}

/**
 * Maps Jikan/Tenrai data to the app's internal structure.
 * ALLOWS ECCHI. BLOCKS HENTAI (Rx).
 */
export const mapJikanAnime = (a) => {
  if (!a) return null;

  // Check for Hentai / Adult content only
  const isAdultRating = typeof a.rating === 'string' && a.rating.startsWith('Rx'); 
  const hasHentaiGenre = a.genres?.some(g => 
    g.name.toLowerCase() === 'hentai' || 
    g.name.toLowerCase() === 'erotica'
  );
  
  if (isAdultRating || hasHentaiGenre) return null;

  const id = a.mal_id;
  const titleEnglish = a.title_english || a.title || a.title_japanese || "Unknown Title";
  const titleRomaji = a.title || a.title_english || "Unknown Title";
  const titleNative = a.title_japanese || a.title || "Unknown Title";
  const fallbackImg = "/aero-world.jpg";
  const largeImg = a.images?.jpg?.large_image_url || a.images?.jpg?.image_url || fallbackImg;
  const bannerImg = a.trailer?.images?.maximum_image_url || largeImg;

  let durationMinutes = 0;
  if (a.duration) {
    const match = a.duration.match(/(\d+)\s*(hr|min)/);
    if (match) {
      durationMinutes = parseInt(match[1], 10);
      if (match[2] === 'hr') durationMinutes *= 60;
    }
  }

  return {
    id: id,
    idMal: id,
    title: { english: titleEnglish, romaji: titleRomaji, native: titleNative },
    synonyms: [...new Set([...(a.title_synonyms || []), ...(a.titles || []).map(t => t.title)].filter(v => typeof v === "string" && v.trim()))],
    // `sharp` is tried first by every card, `large` is the fallback the moment it is missing.
    coverImage: { sharp: sharpMalCover(largeImg), large: largeImg, medium: a.images?.jpg?.image_url || fallbackImg },
    bannerImage: bannerImg, 
    description: a.synopsis || "",
    episodes: a.episodes || 0, 
    duration: durationMinutes,
    format: a.type ? a.type.toUpperCase() : "TV",
    seasonYear: a.year || a.aired?.prop?.from?.year || null,
    averageScore: a.score ? Math.round(a.score * 10) : 0,
    rating: a.rating || null,
    popularity: a.members || 0,
    genres: a.genres ? a.genres.map(g => g.name) : [],
    status: 
      a.status === "Currently Airing" ? "RELEASING" : 
      a.status === "Not yet aired" ? "NOT_YET_RELEASED" : 
      "FINISHED",
    studios: { nodes: a.studios ? a.studios.map(s => ({ name: s.name })) : [] },
    coverNativeWidth: 460, 
    bannerNativeWidth: 1900
  };
};

/**
 * The sharpest version of a MyAnimeList picture.
 *
 * Jikan hands out MAL's "large" file, which is about 425×600 — fine on a phone, soft on a card that
 * is drawn bigger than that on a desktop. MAL keeps the upload itself one step up, at the same path
 * with the `l` before the extension removed, so `…/142072l.jpg` becomes `…/142072.jpg`. If that file
 * is not there the <img> falls back to the large one, which is exactly where this started.
 */
export const sharpMalCover = (url) => {
  const text = String(url || "");
  const match = text.match(/^(https?:\/\/cdn\.myanimelist\.net\/.+)l\.(jpe?g|png|webp)$/i);
  return match ? `${match[1]}.${match[2]}` : "";
};

/**
 * Maps AniList data to our internal app format.
 */
export const mapAniListAnime = (al) => {
  if (!al) return null;
  return {
    id: al.idMal || al.id,
    idMal: al.idMal,
    idAniList: al.id,
    title: al.title || { english: "Unknown Title" },
    synonyms: Array.isArray(al.synonyms) ? al.synonyms : [],
    coverImage: {
      // extraLarge is up to 1000px; every For You query asks for it now, so a card is never
      // upscaled from the 460px thumbnail it used to get.
      sharp: al.coverImage?.extraLarge || "",
      large: al.coverImage?.extraLarge || al.coverImage?.large || al.coverImage?.medium || "/aero-world.jpg",
    },
    bannerImage: al.bannerImage || al.coverImage?.extraLarge || "/aero-world.jpg",
    description: al.description || "",
    episodes: al.episodes || 0,
    duration: al.duration || 0,
    format: al.format || "TV",
    seasonYear: al.seasonYear || null,
    averageScore: al.averageScore || 0,
    genres: al.genres || [],
    tags: al.tags || [],
    status: al.status || "FINISHED",
    countryOfOrigin: al.countryOfOrigin || null,
    isAdult: al.isAdult === true,
    studios: { nodes: al.studios?.nodes || [] }
  };
};
// Remove donghua and adult titles from a MAL-sourced list (home shelves, search, schedule,
// recommendations). Jikan rows carry no country, so each MAL id is cross-checked against
// AniList in batches of 50; rows already carrying the facts are settled locally. If AniList
// is unreachable the list is returned unfiltered rather than emptied.
export async function excludeDonghuaAndHentai(items, getMalId, maxRatingCode = null) {
  return filterExcludedTitles(items, async (ids) => {
    const rows = [];
    for (let i = 0; i < ids.length; i += 50) {
      const answer = await apiJson("/api/anilist", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Anilist-Lane": "background" },
        body: JSON.stringify({
          query: "query ($ids: [Int]) { Page(page: 1, perPage: 50) { media(idMal_in: $ids, type: ANIME) { idMal countryOfOrigin isAdult } } }",
          variables: { ids: ids.slice(i, i + 50) },
        }),
        timeout: 30000,
      });
      rows.push(...(answer?.data?.Page?.media || []));
    }
    return rows;
  }, getMalId, maxRatingCode ? (item) => exceedsAgeRating(item?.rating, maxRatingCode) : null);
}

// Episode stills use the same browser-configured key and proxy as title artwork.
// Fail closed on ambiguous adaptations and multipart/unknown season numbering.
// Home shelves by age band, for when parental controls are on: instead of the usual shelves
// merely thinning out, the front page gains rows of titles at the allowed ratings — fetched
// from Jikan by rating so they arrive full. G and PG share the first row (a G-only shelf is
// thin); each later band gets its own row up to the chosen maximum. The donghua/adult
// cross-check and the rating guard still apply, through the same exclusion as every shelf.
const AGE_SHELF_DEFS = [
  { key: "age-family", codes: ["G", "PG"], title: "All ages & children", subtitle: "Sweet, gentle stories for everyone" },
  { key: "age-teens", codes: ["PG-13"], title: "Teens 13+", subtitle: "Made for teens and up" },
  { key: "age-17", codes: ["R"], title: "Ages 17+", subtitle: "Violence & profanity" },
  { key: "age-17-plus", codes: ["R+"], title: "17+ · mild nudity", subtitle: "For grown-up viewers" },
];

export async function fetchAgeBandShelves(maxCode) {
  const bands = allowedAgeBands(maxCode);
  if (!bands.length) return [];
  const lists = await Promise.allSettled(bands.map((band) =>
    fetchJikan(`anime?rating=${band.jikan}&order_by=members&sort=desc&limit=18`)));
  const seen = new Set();
  const pool = [];
  for (const res of lists) {
    if (res.status !== "fulfilled") continue;
    for (const item of (res.value?.data || []).map(mapJikanAnime).filter(Boolean)) {
      if (seen.has(item.idMal)) continue;
      seen.add(item.idMal);
      pool.push(item);
    }
  }
  const kept = new Set(await excludeDonghuaAndHentai(pool, undefined, maxCode));
  return AGE_SHELF_DEFS
    .map((def) => ({
      ...def,
      items: pool
        .filter((item) => kept.has(item) && def.codes.includes(ageRatingFromMal(item.rating)?.code))
        .sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
        .slice(0, 18),
    }))
    .filter((shelf) => shelf.items.length > 0);
}

export async function fetchTMDbEpisodeArt({ malId, names = [], year, episodes, format } = {}) {
  const apiKey = import.meta.env.VITE_TMDB_API_KEY;
  if (!apiKey) return null;
  let position = mappedTmdbSeason(malId);
  try {
    if (!position) {
      const terms = [...new Set(names.filter(n => typeof n === 'string' && n.trim()))].slice(0, 3);
      if (!terms.length) return null;
      const results = await Promise.all(terms.map(n => searchTMDb(n)));
      const show = matchEpisodeShow(results.flatMap(r => r.tv), { names: terms, year, format });
      if (!show) return null;
      const detail = await xhrJson(`${TMDB_API}/tv/${show.id}?api_key=${apiKey}`, { timeout: 15000 });
      const season = unambiguousSeason(detail, episodes);
      if (season == null) return null;
      position = [show.id, season];
    }
    const [id, season] = position;
    const data = await xhrJson(`${TMDB_API}/tv/${id}/season/${season}?api_key=${apiKey}`, { timeout: 15000 });
    const items = tmdbEpisodeItems(data, season, Number(episodes) || 0);
    return items.length ? { items, sources: [{ name: 'TMDB', url: `https://www.themoviedb.org/tv/${id}/season/${season}` }] } : null;
  } catch { return null; }
}
