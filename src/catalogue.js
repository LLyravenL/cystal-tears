// src/catalogue.js

const memory = new Map();
const pending = new Map();

const STORE = "ct-anilist-catalogue-v4";
const TTL = 60 * 60 * 1000; // 1 hour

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
    
    xhr.timeout = 25000;
    xhr.ontimeout = () => reject(new Error("Network request timed out"));
    xhr.onerror = () => reject(new Error("Network request failed (CORS or connection issue)"));
    
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve({
          ok: true,
          status: xhr.status,
          json: () => Promise.resolve(JSON.parse(xhr.responseText)),
          text: () => Promise.resolve(xhr.responseText)
        });
      } else {
        let errMsg = `HTTP Error: ${xhr.status}`;
        try {
          const parsed = JSON.parse(xhr.responseText);
          if (parsed.error) errMsg = parsed.error;
        } catch (e) {}
        reject(new Error(errMsg));
      }
    };
    
    xhr.send(options.body || null);
  });
}

/**
 * 🟢 Main AniList fetcher using the Render proxy
 */
export async function fetchAniList(query, variables = {}, options = {}) {
  const key = JSON.stringify({ query, variables });
  const saved = memory.get(key) || (options.persist === false ? null : stored()[key]);
  
  if (saved && Date.now() - saved.at < TTL) return saved.data;
  if (pending.has(key)) return pending.get(key);

  const work = (async () => {
    try {
      const r = await apiFetch('https://cystal-tears-1.onrender.com/api/anilist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables })
      });
      
      const json = await r.json();
      if (json.errors) throw new Error(json.errors[0].message);
      
      const item = { data: json.data, at: Date.now() };
      memory.set(key, item);
      
      if (options.persist !== false) write(key, item);
      return json.data;
    } catch (e) {
      if (saved && Date.now() - saved.at < TTL * 24) {
        return saved.data;
      }
      throw e;
    }
  })();

  pending.set(key, work);
  try { return await work; } finally { pending.delete(key); }
}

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
