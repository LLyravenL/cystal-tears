import { fetchJikan, mapJikanAnime, excludeDonghuaAndHentai } from './catalogue.js';
import { allowedAgeBands } from './age-rating.js';

export const GENRES = ['Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Horror', 'Mahou Shoujo', 'Mecha', 'Music', 'Mystery', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller'];
export const DEMOGRAPHICS = ['Shounen', 'Seinen', 'Shoujo', 'Josei', 'Kids'];

// 🟢 FIXED: Removed 'ecchi', 'nudity', and 'fanservice' from the blocked tags list
export const safeTag = t => t && typeof t.name === 'string' && !t.isAdult && !/sexual/i.test(t.category || '') && !/hentai|incest|erotic|sexual|sex work|fetish|age gap|teacher.*student|primarily.*child/i.test(t.name);

export const buildDiscover = () => ({ query: "", variables: {} });

const GENRE_MAP = {
  'Action': 1, 'Adventure': 2, 'Comedy': 4, 'Drama': 8, 'Fantasy': 10, 'Horror': 14,
  'Mahou Shoujo': 66, 'Mecha': 18, 'Music': 19, 'Mystery': 7, 'Psychological': 40,
  'Romance': 22, 'Sci-Fi': 24, 'Slice of Life': 36, 'Sports': 30, 'Supernatural': 37, 'Thriller': 41,
  'Shounen': 27, 'Seinen': 42, 'Shoujo': 25, 'Josei': 43, 'Kids': 15, 'Ecchi': 9
};

export const blank = { 
  search: '', format: '', status: '', yearFrom: '', yearTo: '', season: '', 
  sort: 'POPULARITY_DESC', genres: [], include: [], exclude: [], demographic: '', 
  score: '', studio: null 
};

const mapFormat = (format) => format ? format.toLowerCase() : undefined;
const mapStatus = (status) => {
  if (status === 'RELEASING') return 'airing';
  if (status === 'FINISHED') return 'complete';
  if (status === 'NOT_YET_RELEASED') return 'upcoming';
  return undefined;
};

export async function studioIds(studioName) {
  const data = await fetchJikan(`producers?q=${encodeURIComponent(studioName)}&limit=1`);
  if (!data.data || data.data.length === 0) throw Error('Studio not found.');
  return data.data[0].mal_id;
}

// Tags come from AniList's list, but Jikan can only filter by its own genres and themes. A tag works
// only when Jikan has a genre or theme with the same name, so the picker shows just those.
let jikanTagIds = null;
export async function tagIdsByName() {
  if (!jikanTagIds) {
    const data = await fetchJikan('genres/anime');
    const map = new Map();
    for (const g of data.data || []) {
      if (g && typeof g.name === 'string' && Number.isInteger(g.mal_id)) map.set(g.name.toLowerCase(), g.mal_id);
    }
    jikanTagIds = map;
  }
  return jikanTagIds;
}

export async function discover(filters, page = 1, maxRatingCode = null) {
  const params = new URLSearchParams();
  params.append('page', page);
  params.append('limit', 24);
  // No sfw flag: it also hides R+ (mild nudity) titles such as Perfect Blue. Adult safety stays in place:
  // Hentai is excluded below (genre 12) and mapJikanAnime drops Rx-rated and Hentai/Erotica titles.

  if (filters.search) params.append('q', filters.search.trim());
  if (filters.format) params.append('type', mapFormat(filters.format));
  if (filters.status) params.append('status', mapStatus(filters.status));
  if (filters.season) params.append('season', filters.season.toLowerCase());
  
  const y1 = Number(filters.yearFrom) || null;
  const y2 = Number(filters.yearTo) || null;
  if (y1 && y2 && y1 > y2) throw Error('The start year must not exceed the end year.');
  if (y1) params.append('start_date', `${y1}-01-01`);
  if (y2) params.append('end_date', `${y2}-12-31`);

  if (filters.score !== '') {
    const score = Number(filters.score);
    if (!Number.isFinite(score) || score < 0 || score > 10) throw Error('Choose a score from 0 to 10.');
    params.append('min_score', score);
  }

  if (filters.sort === 'POPULARITY_DESC') {
    params.append('order_by', 'members');
    params.append('sort', 'desc');
  } else if (filters.sort === 'SCORE_DESC') {
    params.append('order_by', 'score');
    params.append('sort', 'desc');
  } else if (filters.sort === 'TRENDING_DESC') {
    params.append('order_by', 'scored_by'); 
    params.append('sort', 'desc');
  }

  const tagIds = (filters.include.length || filters.exclude.length) ? await tagIdsByName() : null;
  const idOfTag = (name) => tagIds?.get(String(name).toLowerCase());
  const includeGenres = [...filters.genres, ...filters.include, ...(filters.demographic ? [filters.demographic] : [])];
  const genreIds = includeGenres.map(g => GENRE_MAP[g] ?? idOfTag(g)).filter(Boolean);
  if (genreIds.length > 0) params.append('genres', genreIds.join(','));

  const excludeIds = filters.exclude.map(g => GENRE_MAP[g] ?? idOfTag(g)).filter(Boolean);
  
  // 🟢 FIXED: Only exclude Hentai (12). We now ALLOW Ecchi (9).
  excludeIds.push(12); 
  if (excludeIds.length > 0) params.append('genres_exclude', [...new Set(excludeIds)].join(','));

  if (filters.studio) {
    const sId = await studioIds(filters.studio.name || filters.studio);
    params.append('producers', sId);
  }

  const bands = allowedAgeBands(maxRatingCode);
  let media;
  let pageInfo;
  if (bands.length) {
    // Parental controls: ask Jikan for each allowed rating instead of filtering a mixed
    // list down (which left pages half-empty), then merge in the order the user picked.
    const settled = await Promise.allSettled(bands.map(async (band) => {
      const bandParams = new URLSearchParams(params);
      bandParams.append('rating', band.jikan);
      return fetchJikan(`anime?${bandParams.toString()}`);
    }));
    const responses = settled.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    if (!responses.length) throw settled[0]?.reason || new Error('Could not load titles.');
    const seen = new Set();
    const merged = [];
    for (const response of responses) {
      for (const item of (response?.data || []).map(mapJikanAnime).filter(Boolean)) {
        if (seen.has(item.idMal)) continue;
        seen.add(item.idMal);
        merged.push(item);
      }
    }
    merged.sort(filters.sort === 'SCORE_DESC'
      ? (a, b) => (b.averageScore || 0) - (a.averageScore || 0)
      : (a, b) => (b.popularity || 0) - (a.popularity || 0));
    media = (await excludeDonghuaAndHentai(merged, undefined, maxRatingCode)).slice(0, 24);
    pageInfo = {
      currentPage: page,
      hasNextPage: responses.some((r) => r?.pagination?.has_next_page),
      total: responses.reduce((sum, r) => sum + (r?.pagination?.items?.total || 0), 0),
    };
  } else {
    const response = await fetchJikan(`anime?${params.toString()}`);
    media = await excludeDonghuaAndHentai(response.data.map(mapJikanAnime).filter(Boolean), undefined, maxRatingCode);
    pageInfo = {
      currentPage: response.pagination?.current_page || page,
      hasNextPage: response.pagination?.has_next_page || false,
      total: response.pagination?.items?.total || 0,
    };
  }

  return { pageInfo, media };
}