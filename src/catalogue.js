// src/catalogue.js

const memory = new Map();
const pending = new Map();
let cooldown = 0;

const STORE = "ct-tenrai-catalogue-v3";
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

/**
 * 🟢 XHR-based fetch wrapper to bypass Android 6 strict fetch policies
 */
export function apiFetch(url, options = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(options.method || "GET", url);
    
    if (options.headers) {
      Object.keys(options.headers).forEach(key => {
        xhr.setRequestHeader(key, options.headers[key]);
      });
    }
    
    // Timeout handling
    xhr.timeout = 20000;
    xhr.ontimeout = () => reject(new Error("Network request timed out"));
    xhr.onerror = () => reject(new Error("Network request failed (CORS or connection issue)"));
    
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        // Mimic the fetch Response object
        resolve({
          ok: true,
          status: xhr.status,
          json: () => Promise.resolve(JSON.parse(xhr.responseText)),
          text: () => Promise.resolve(xhr.responseText)
        });
      } else {
        reject(new Error(`HTTP Error: ${xhr.status}`));
      }
    };
    
    xhr.send(options.body || null);
  });
}

export async function fetchJikan(endpoint, options = {}) {
  const key = endpoint;
  const saved = memory.get(key) || (options.persist === false ? null : stored()[key]);
  
  if (saved && Date.now() - saved.at < TTL) return saved.data;
  if (pending.has(key)) return pending.get(key);

  const work = (async () => {
    try {
      if (Date.now() < cooldown) throw Error("Tenrai API is rate-limiting. Please wait a moment.");
      
      // 🟢 Use the XHR wrapper instead of native fetch
      const r = await apiFetch(`/data/${endpoint}`, { 
        headers: { Accept: "application/json" }
      });
      
      if (r.status === 429) { 
        cooldown = Date.now() + 2000; 
        throw Error("Tenrai is rate-limiting requests."); 
      }
      
      const d = await r.json();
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

export async function fetchTMDbBanner(title) {
  const apiKey = import.meta.env.VITE_TMDB_API_KEY;
  if (!apiKey) return null;

  const searchQuery = encodeURIComponent(title);

  try {
    const [tvData, movieData] = await Promise.all([
      apiFetch(`/tmdb/search/tv?api_key=${apiKey}&query=${searchQuery}`).then(r => r.ok ? r.json() : null).catch(() => null),
      apiFetch(`/tmdb/search/movie?api_key=${apiKey}&query=${searchQuery}`).then(r => r.ok ? r.json() : null).catch(() => null)
    ]);

    let allResults = [];
    if (tvData && tvData.results) allResults = allResults.concat(tvData.results);
    if (movieData && movieData.results) allResults = allResults.concat(movieData.results);

    const bestMatch = allResults.find(function(item) {
      return item.backdrop_path && 
             item.original_language === 'ja' && 
             item.genre_ids && 
             item.genre_ids.indexOf(16) !== -1;
    });

    if (!bestMatch) return null;
    return `/img/t/p/w1280${bestMatch.backdrop_path}`;
  } catch (error) {
    return null;
  }
}

// ... (Keep mapJikanAnime and mapAniListAnime exactly the same)
export const mapJikanAnime = (a) => {
  if (!a) return null;
  const isAdultRating = a.rating === 'Rx';
  const hasHentaiGenre = a.genres?.some(g => g.name.toLowerCase() === 'hentai' || g.name.toLowerCase() === 'erotica');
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
    id: id, idMal: id,
    title: { english: titleEnglish, romaji: titleRomaji, native: titleNative },
    coverImage: { large: largeImg, medium: a.images?.jpg?.image_url || fallbackImg },
    bannerImage: bannerImg, 
    description: a.synopsis || "",
    episodes: a.episodes || 0, duration: durationMinutes,
    format: a.type ? a.type.toUpperCase() : "TV",
    seasonYear: a.year || a.aired?.prop?.from?.year || null,
    averageScore: a.score ? Math.round(a.score * 10) : 0,
    popularity: a.members || 0,
    genres: a.genres ? a.genres.map(g => g.name) : [],
    status: a.status === "Currently Airing" ? "RELEASING" : a.status === "Not yet aired" ? "NOT_YET_RELEASED" : "FINISHED",
    studios: { nodes: a.studios ? a.studios.map(s => ({ name: s.name })) : [] },
    coverNativeWidth: 460, bannerNativeWidth: 1900
  };
};

export const mapAniListAnime = (al) => {
  if (!al) return null;
  return {
    id: al.idMal || al.id, idMal: al.idMal, idAniList: al.id,
    title: al.title || { english: "Unknown Title" },
    coverImage: { large: al.coverImage?.extraLarge || al.coverImage?.large || al.coverImage?.medium || "/aero-world.jpg" },
    bannerImage: al.bannerImage || al.coverImage?.extraLarge || "/aero-world.jpg",
    description: al.description || "", episodes: al.episodes || 0, duration: al.duration || 0,
    format: al.format || "TV", seasonYear: al.seasonYear || null, averageScore: al.averageScore || 0,
    genres: al.genres || [], status: al.status || "FINISHED", studios: { nodes: al.studios?.nodes || [] }
  };
};
