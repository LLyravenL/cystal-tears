// src/catalogue.jsx
// Migrated from Jikan to Tenrai (Jikan-compatible REST API)
const TENRAI_BASE = "https://api.tenrai.org/v1";

// XHR-based fetch for the AniList proxy
export function apiFetch(url, options = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(options.method || "GET", url, true);
    if (options.credentials === "include" || options.credentials === "same-origin") xhr.withCredentials = true;
    for (const [key, value] of Object.entries(options.headers || {})) {
      try { xhr.setRequestHeader(key, value); } catch {}
    }
    const wrap = (raw) => ({
      ok: xhr.status >= 200 && xhr.status < 300,
      status: xhr.status,
      statusText: xhr.statusText,
      url: xhr.responseURL || url,
      headers: { get: (name) => xhr.getResponseHeader(name) },
      text: () => Promise.resolve(raw),
      json: () => { try { return Promise.resolve(JSON.parse(raw || "null")); } catch { return Promise.reject(new Error("Invalid JSON")); } },
    });
    xhr.onload = () => resolve(wrap(xhr.responseText));
    xhr.onerror = () => reject(new Error("Network request failed"));
    xhr.send(options.body != null ? options.body : null);
  });
}

// Updated fetcher using Tenrai's base URL
export async function fetchJikan(path) {
  const url = /^https?:\/\//i.test(path) ? path : `${TENRAI_BASE}/${String(path).replace(/^\/+/, "")}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Tenrai API error (${res.status})`);
  return res.json();
}

// 🟢 ADDED: TMDb Banner Fetcher
// Requires a VITE_TMDB_API_KEY in your .env file (or Vercel Environment Variables).
// If missing, it safely returns null and falls back to the anime cover.
export async function fetchTMDbBanner(title) {
  if (!title) return null;
  const apiKey = import.meta.env.VITE_TMDB_API_KEY;
  if (!apiKey) return null;

  try {
    const url = `https://api.themoviedb.org/3/search/multi?api_key=${apiKey}&query=${encodeURIComponent(title)}&language=en-US&page=1`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    // Find the first result with a backdrop image
    const result = data.results?.find(r => r.backdrop_path);
    if (result) {
      return `https://image.tmdb.org/t/p/original${result.backdrop_path}`;
    }
  } catch (e) {
    console.warn("TMDb banner fetch failed:", e);
  }
  return null;
}

// Maps Jikan/Tenrai data to your app's format
export function mapJikanAnime(item) {
  if (!item || !item.mal_id) return null;
  const jpg = item.images?.jpg || {};
  return {
    id: item.mal_id,
    idMal: item.mal_id,
    title: { english: item.title_english || null, romaji: item.title || null },
    coverImage: { large: jpg.large_image_url || jpg.image_url || null, medium: jpg.image_url || null },
    bannerImage: null,
    episodes: item.episodes ?? null,
    format: item.type || null,
    seasonYear: item.year ?? null,
    averageScore: item.score ?? null,
    status: item.status || null,
  };
}

// Maps AniList data to your app's format (Used in App.jsx)
export function mapAniListAnime(media) {
  if (!media) return null;
  return {
    id: media.idMal || media.id,
    idAniList: media.id,
    title: media.title,
    coverImage: media.coverImage,
    bannerImage: media.bannerImage,
    format: media.format,
    episodes: media.episodes,
    duration: media.duration,
    seasonYear: media.seasonYear,
    averageScore: media.averageScore,
    genres: media.genres,
    status: media.status,
    studios: media.studios
  };
}
