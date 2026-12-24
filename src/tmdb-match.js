// TMDB matching, shared by the app and the share-link function (api/share-anime.js).
// Pure functions, no imports, so they run in the browser and on Vercel.

// Case, spacing and common punctuation differences are harmless; keep non-Latin
// letters so Japanese originals can be matched too. Avoid Unicode-property regexes
// for older Android WebViews.
export function sameName(a, b) {
  const clean = value => {
    let text = String(value || "").toLowerCase();
    if (typeof text.normalize === "function") text = text.normalize("NFKC");
    return text.replace(/[\s!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~・：！？。、「」『』（）［］〜～★☆♥♡♪]+/g, "");
  };
  const x = clean(a), y = clean(b);
  return x !== "" && x === y;
}

/** A Japanese live-action film or drama often has the same name as the anime (Lovely★Complex).
 * Genre 16 is TMDB's "Animation"; an entry that lists other genres only is not the anime. */
const isLiveAction = item => Array.isArray(item.genre_ids) && item.genre_ids.length > 0 && item.genre_ids.indexOf(16) === -1;

/** Only accept an exact title match. A TMDB search can include unrelated anime;
 * being Japanese animation alone is not proof that it is this title. */
export function pickTmdbBannerMatch(results, title) {
  const matches = (results || []).filter(item => item && item.backdrop_path && item.original_language === "ja" && !isLiveAction(item) &&
    [item.title, item.name, item.original_title, item.original_name].some(name => sameName(name, title)));
  return matches.find(item => item.genre_ids && item.genre_ids.indexOf(16) !== -1) || matches[0] || null;
}

// Preserve the broader matcher used for player and artwork lookup.
export function pickTmdbMatch(results, title) {
  const withBackdrop = (results || []).filter(item => item && item.backdrop_path);
  return withBackdrop.find(item => item.original_language === "ja" && item.genre_ids && item.genre_ids.indexOf(16) !== -1) ||
    withBackdrop.find(item => item.original_language === "ja" &&
      [item.title, item.name, item.original_title, item.original_name].some(name => sameName(name, title))) || null;
}

/** Backdrop path for the anime title, or null. */
export function pickTmdbBackdrop(results, title) {
  const match = pickTmdbBannerMatch(results, title);
  return match ? match.backdrop_path : null;
}

/** Match title-page backdrops conservatively against the requested anime identity.
 * TMDB returns TV shows and movies together, and different adaptations can have
 * exactly the same name. Reject contradictory formats/years and ambiguous hits. */
export function pickTitleTmdbBackdrop(found, { names = [], format, year } = {}) {
  const requestedNames = names.filter(name => typeof name === "string" && name.trim());
  if (!requestedNames.length) return null;
  const type = String(format || "").toUpperCase();
  const allowed = type === "MOVIE" ? ["movie"] : type === "TV" || type === "TV_SHORT" ? ["tv"] : ["tv", "movie"];
  const requestedYear = Number(year);
  const hasYear = Number.isInteger(requestedYear) && requestedYear >= 1900 && requestedYear <= 2100;
  const unique = new Map();
  for (const kind of allowed) {
    for (const item of found?.[kind] || []) {
      if (!item || !item.backdrop_path || item.original_language !== "ja" || isLiveAction(item)) continue;
      const titles = [item.title, item.name, item.original_title, item.original_name];
      if (!titles.some(candidate => requestedNames.some(name => sameName(candidate, name)))) continue;
      const date = kind === "movie" ? item.release_date : item.first_air_date;
      const match = typeof date === "string" && date.match(/^(\d{4})-/);
      const candidateYear = match ? Number(match[1]) : 0;
      if (hasYear && candidateYear && candidateYear !== requestedYear) continue;
      const key = item.id == null ? `${kind}:${item.backdrop_path}` : `${kind}:${item.id}`;
      const existing = unique.get(key);
      if (!existing || candidateYear || !existing.candidateYear) unique.set(key, { item, candidateYear });
    }
  }
  let matches = [...unique.values()];
  if (hasYear && matches.some(candidate => candidate.candidateYear === requestedYear)) {
    matches = matches.filter(candidate => candidate.candidateYear === requestedYear);
  }
  // A name match is insufficient to pick between two adaptations, even if one
  // happens to rank higher in TMDB's search results.
  return matches.length === 1 ? matches[0].item.backdrop_path : null;
}

/** Find an unambiguous Japanese title and adaptation for a logo lookup.
 * Unlike backdrop matching, an entry does not need a backdrop to have a logo. */
export function pickTitleTmdbLogoMatch(found, { names = [], format, year } = {}) {
  const requestedNames = names.filter(name => typeof name === "string" && name.trim());
  if (!requestedNames.length) return null;
  const type = String(format || "").toUpperCase();
  const allowed = type === "MOVIE" ? ["movie"] : type === "TV" || type === "TV_SHORT" ? ["tv"] : ["tv", "movie"];
  const requestedYear = Number(year);
  const hasYear = Number.isInteger(requestedYear) && requestedYear >= 1900 && requestedYear <= 2100;
  const unique = new Map();
  for (const kind of allowed) {
    for (const item of found?.[kind] || []) {
      const id = Number(item?.id);
      if (!Number.isSafeInteger(id) || id < 1 || item.original_language !== "ja") continue;
      if (Array.isArray(item.genre_ids) && item.genre_ids.length && !item.genre_ids.includes(16)) continue;
      if (![item.title, item.name, item.original_title, item.original_name].some(candidate =>
        requestedNames.some(name => sameName(candidate, name)))) continue;
      const date = kind === "movie" ? item.release_date : item.first_air_date;
      const match = typeof date === "string" && date.match(/^(\d{4})-/);
      const candidateYear = match ? Number(match[1]) : 0;
      if (hasYear && candidateYear && candidateYear !== requestedYear) continue;
      const key = `${kind}:${id}`;
      const previous = unique.get(key);
      if (!previous || candidateYear || !previous.candidateYear) unique.set(key, { kind, id, candidateYear });
    }
  }
  let matches = [...unique.values()];
  if (hasYear && matches.some(candidate => candidate.candidateYear === requestedYear)) {
    matches = matches.filter(candidate => candidate.candidateYear === requestedYear);
  }
  return matches.length === 1 ? { kind: matches[0].kind, id: matches[0].id } : null;
}

/** Select one logo from the verified entry, preferring English and then Japanese.
 * Only accept TMDB image paths, never a URL supplied by the upstream response. */
export function pickTmdbLogoPath(logos) {
  const candidates = (Array.isArray(logos) ? logos : []).filter(logo =>
    typeof logo?.file_path === "string" && /^\/[a-z0-9_-]+\.(?:png|webp|svg)$/i.test(logo.file_path));
  const language = logo => logo.iso_639_1 === "en" ? 0 : logo.iso_639_1 === "ja" ? 1 : logo.iso_639_1 == null ? 2 : 3;
  candidates.sort((a, b) => language(a) - language(b) ||
    (Number(b.vote_average) || 0) - (Number(a.vote_average) || 0) ||
    (Number(b.vote_count) || 0) - (Number(a.vote_count) || 0) ||
    (Number(b.width) || 0) - (Number(a.width) || 0));
  return candidates[0]?.file_path || null;
}
