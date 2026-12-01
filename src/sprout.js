import { mapJikanAnime } from './catalogue.js';
import { titleKey } from './forYou.js';

// Sprout's metadata uses MAL's native fields rather than Jikan's response shape.
// Keep its ranking intact and remove entries the browser already has on its own lists.
export function mapSproutRecommendations(payload, { excludedMal = new Set(), excludedTitles = new Set(), limit = 24 } = {}) {
  if (!Array.isArray(payload?.recommendations) || !payload?.animeData || typeof payload.animeData !== 'object') throw Error('Invalid Sprout response');
  const seen = new Set();
  const cards = [];
  for (const recommendation of payload.recommendations) {
    const id = Number(recommendation?.id);
    const item = payload.animeData[id];
    if (!Number.isSafeInteger(id) || id < 1 || seen.has(id) || excludedMal.has(String(id)) || !item) continue;
    if (Number(item.id) !== id || typeof item.title !== 'string' || !item.title.trim()) continue;
    const names = [item.title, item.alternative_titles?.en, item.alternative_titles?.ja, ...(Array.isArray(item.alternative_titles?.synonyms) ? item.alternative_titles.synonyms : [])];
    if (names.some(name => name && excludedTitles.has(titleKey(name)))) continue;
    const rating = String(item.rating || '').toLowerCase();
    if (rating === 'rx' || rating.startsWith('rx -') || rating === 'hentai') continue;
    const card = mapJikanAnime({
      mal_id: id, title: item.title, title_english: item.alternative_titles?.en,
      title_japanese: item.alternative_titles?.ja, title_synonyms: item.alternative_titles?.synonyms,
      images: { jpg: { large_image_url: item.main_picture?.large || item.main_picture?.medium } },
      synopsis: item.synopsis, episodes: item.num_episodes, type: item.media_type,
      year: Number(String(item.start_date || '').slice(0, 4)) || null,
      genres: Array.isArray(item.genres) ? item.genres.filter(g => typeof g?.name === 'string') : [],
    });
    if (!card) continue;
    seen.add(id);
    const predicted = Number(recommendation.predictedRating);
    if (Number.isFinite(predicted) && predicted >= 1 && predicted <= 10) card.predictedRating = predicted;
    cards.push(card);
    if (cards.length >= limit) break;
  }
  return cards;
}

// A stable seed which changes when profile opinions or browser-local titles change,
// but not for incidental changes such as opening a note or editing progress.
export function sproutListFingerprint(entries, local) {
  const remote = (Array.isArray(entries) ? entries : []).map(row => [row?.media?.idMal || '', row?.media?.id || '', row?.status || '', Number(row?.score) || 0].join(':')).sort();
  const saved = Object.entries(local || {}).map(([key, item]) => [key, item?.idMal || '', item?.idAniList || '', item?.status || '', Number(item?.score ?? item?.importedScore) || 0, item?.manualAdded ? 1 : 0, item?.myListExcluded ? 1 : 0].join(':')).sort();
  const input = JSON.stringify([remote, saved]);
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) { hash ^= input.charCodeAt(i); hash = Math.imul(hash, 0x01000193); }
  return hash >>> 0;
}
