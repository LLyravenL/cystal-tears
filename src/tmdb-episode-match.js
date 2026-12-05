import { sameName } from "./tmdb-match.js";

// TMDB groups separate catalogue entries into seasons. These are verified mappings,
// not offsets inferred from the Stage label (Third Stage is a movie).
const mapped = {
  185: [40424, 1], 186: [40424, 2], 18: [40424, 3],
  15059: [40424, 4], 22507: [40424, 5], 880: [912, 2],
};
export function mappedTmdbSeason(malId) {
  return mapped[Number(malId)] || null;
}

// An unmapped result must be an unambiguous exact-name Japanese animated TV
// series in the correct year. Season/episode count is verified separately.
export function matchEpisodeShow(results, { names = [], year, format } = {}) {
  if (!['TV', 'TV_SHORT'].includes(String(format || '').toUpperCase()) || !Number.isInteger(Number(year)) || Number(year) < 1900) return null;
  const found = new Map();
  for (const item of results || []) {
    if (!item || !Number.isSafeInteger(item.id) || item.id < 1 || item.original_language !== 'ja' || !item.genre_ids?.includes(16)) continue;
    if (String(item.first_air_date || '').slice(0, 4) !== String(year)) continue;
    if (![item.name, item.original_name].some(n => names.some(name => sameName(n, name)))) continue;
    found.set(item.id, item);
  }
  return found.size === 1 ? [...found.values()][0] : null;
}
export function unambiguousSeason(detail, count) {
  if (!Number.isSafeInteger(Number(count)) || Number(count) < 1) return null;
  const seasons = (detail?.seasons || []).filter(s => s.season_number > 0 && s.episode_count > 0);
  return seasons.length === 1 && seasons[0].episode_count === Number(count) ? seasons[0].season_number : null;
}
export function tmdbEpisodeItems(data, season, count = 0) {
  const items = new Map();
  for (const e of data?.episodes || []) {
    const number = e.episode_number;
    if (e.season_number !== season || !Number.isSafeInteger(number) || number < 1 || (count && number > count) || items.has(number)) continue;
    if (!/^\/[a-zA-Z0-9_-]+\.(?:jpg|png|jpeg)$/i.test(e.still_path || '')) continue;
    items.set(number, { number, title: e.name || '', thumbnail: `https://image.tmdb.org/t/p/w780${e.still_path}`, source: 'TMDB' });
  }
  return [...items.values()].sort((a,b) => a.number - b.number);
}
