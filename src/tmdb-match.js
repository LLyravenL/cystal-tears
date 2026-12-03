// TMDB matching, shared by the app and the share-link function (api/share-anime.js).
// Pure functions, no imports, so they run in the browser and on Vercel.

// Case, spacing and common punctuation differences are harmless; keep non-Latin
// letters so Japanese originals can be matched too. Avoid Unicode-property regexes
// for older Android WebViews.
export function sameName(a, b) {
  const clean = value => {
    let text = String(value || "").toLowerCase();
    if (typeof text.normalize === "function") text = text.normalize("NFKC");
    return text.replace(/[\s!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~・：！？。、「」『』（）［］〜～]+/g, "");
  };
  const x = clean(a), y = clean(b);
  return x !== "" && x === y;
}

/** Only accept an exact title match. A TMDB search can include unrelated anime;
 * being Japanese animation alone is not proof that it is this title. */
export function pickTmdbBannerMatch(results, title) {
  const matches = (results || []).filter(item => item && item.backdrop_path && item.original_language === "ja" &&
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
