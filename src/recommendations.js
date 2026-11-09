// src/recommendations.js
// Maps Tenrai/Jikan-v4 anime recommendations (GET /v1/anime/{id}/recommendations)
// into the card shape used by the title page. Pure functions only, so they can be
// tested without a browser.

const FALLBACK_IMAGE = "/aero-world.jpg";

/** MAL's own upload, one step sharper than the "large" file Jikan hands out. Empty if unavailable. */
const sharpCover = (url) => {
  const match = String(url || "").match(/^(https?:\/\/cdn\.myanimelist\.net\/.+)l\.(jpe?g|png|webp)$/i);
  return match ? `${match[1]}.${match[2]}` : "";
};

/**
 * @param {any} payload  Parsed response body: { data: [{ entry: {...}, votes }] }
 * @param {number} [limit=12]
 * @returns {Array<object>} Unique, title-ready entries (never null).
 */
export function mapTenraiRecommendations(payload, limit = 12) {
  const list = payload && Array.isArray(payload.data) ? payload.data : [];
  const seen = Object.create(null);
  const out = [];

  for (let i = 0; i < list.length && out.length < limit; i++) {
    const entry = list[i] && list[i].entry;
    const votes = list[i] && list[i].votes;
    if (!entry || !entry.mal_id || seen[entry.mal_id]) continue;
    seen[entry.mal_id] = true;

    const jpg = (entry.images && entry.images.jpg) || {};
    const title = entry.title || "Unknown Title";
    const cover = jpg.large_image_url || jpg.image_url || FALLBACK_IMAGE;

    out.push({
      id: entry.mal_id,
      idMal: entry.mal_id,
      title: { english: title, romaji: title, native: title },
      coverImage: { sharp: sharpCover(cover), large: cover, medium: jpg.image_url || cover },
      bannerImage: null,
      description: "",
      episodes: 0,
      duration: 0,
      format: null,
      seasonYear: null,
      averageScore: 0,
      genres: [],
      status: "FINISHED",
      studios: { nodes: [] },
      votes: typeof votes === "number" ? votes : 0,
    });
  }

  return out;
}
