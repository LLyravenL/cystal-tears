// src/catalogue.js
import { xhrJson } from "./xhr.js";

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

// Lowercase letters and digits only, so "Perfect Blue" and "perfect-blue" compare equal.
// No Unicode regex classes: older Android WebViews do not support them.
function sameName(a, b) {
  const x = String(a || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const y = String(b || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  return x !== "" && x === y;
}

/**
 * Picks the TMDB backdrop for an anime title from TMDB search results (tv and movie).
 * 1) Japanese animation with a backdrop (the usual match).
 * 2) Otherwise a Japanese title whose name is exactly the anime's name, with a backdrop.
 *    TMDB often lists older films without the Animation genre.
 * Returns the backdrop path, or null.
 */
export function pickTmdbBackdrop(results, title) {
  const withBackdrop = (results || []).filter((item) => item && item.backdrop_path);
  const animation = withBackdrop.find((item) =>
    item.original_language === "ja" &&
    item.genre_ids && item.genre_ids.indexOf(16) !== -1 // 16 is Animation
  );
  if (animation) return animation.backdrop_path;
  const exact = withBackdrop.find((item) =>
    item.original_language === "ja" &&
    [item.title, item.name, item.original_title, item.original_name].some((n) => sameName(n, title))
  );
  return exact ? exact.backdrop_path : null;
}

/**
 * Fetches a wide backdrop image from TMDB using the anime title.
 * Uses the XMLHttpRequest wrapper and the same-origin TMDB proxy (see TMDB_API / TMDB_IMG).
 */
export async function fetchTMDbBanner(title) {
  const apiKey = import.meta.env.VITE_TMDB_API_KEY;
  if (!apiKey) return null;

  const searchQuery = encodeURIComponent(title);
  
  const apiUrl = TMDB_API;
  const imgUrl = TMDB_IMG;

  try {
    // Both searches run in parallel; a failed search simply contributes no results.
    const [tvData, movieData] = await Promise.all([
      xhrJson(`${apiUrl}/search/tv?api_key=${apiKey}&query=${searchQuery}`, { timeout: 15000 }).catch(() => null),
      xhrJson(`${apiUrl}/search/movie?api_key=${apiKey}&query=${searchQuery}`, { timeout: 15000 }).catch(() => null)
    ]);

    let allResults = [];
    if (tvData && tvData.results) allResults = allResults.concat(tvData.results);
    if (movieData && movieData.results) allResults = allResults.concat(movieData.results);

    const backdrop = pickTmdbBackdrop(allResults, title);
    if (!backdrop) return null;
    return `${imgUrl}/t/p/w1280${backdrop}`;
  } catch (error) {
    return null;
  }
}

/**
 * Maps Jikan/Tenrai data to the app's internal structure.
 * ALLOWS ECCHI. BLOCKS HENTAI (Rx).
 */
export const mapJikanAnime = (a) => {
  if (!a) return null;

  // Check for Hentai / Adult content only
  const isAdultRating = a.rating === 'Rx'; 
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
    coverImage: { large: largeImg, medium: a.images?.jpg?.image_url || fallbackImg },
    bannerImage: bannerImg, 
    description: a.synopsis || "",
    episodes: a.episodes || 0, 
    duration: durationMinutes,
    format: a.type ? a.type.toUpperCase() : "TV",
    seasonYear: a.year || a.aired?.prop?.from?.year || null,
    averageScore: a.score ? Math.round(a.score * 10) : 0,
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
 * Maps AniList data to our internal app format.
 */
export const mapAniListAnime = (al) => {
  if (!al) return null;
  return {
    id: al.idMal || al.id,
    idMal: al.idMal,
    idAniList: al.id,
    title: al.title || { english: "Unknown Title" },
    coverImage: { 
      large: al.coverImage?.extraLarge || al.coverImage?.large || al.coverImage?.medium || "/aero-world.jpg" 
    },
    bannerImage: al.bannerImage || al.coverImage?.extraLarge || "/aero-world.jpg",
    description: al.description || "",
    episodes: al.episodes || 0,
    duration: al.duration || 0,
    format: al.format || "TV",
    seasonYear: al.seasonYear || null,
    averageScore: al.averageScore || 0,
    genres: al.genres || [],
    status: al.status || "FINISHED",
    studios: { nodes: al.studios?.nodes || [] }
  };
};