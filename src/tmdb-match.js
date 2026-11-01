// TMDB matching, shared by the app and the share-link function (api/share-anime.js).
// Pure functions, no imports, so they run in the browser and on Vercel.

// Lowercase letters and digits only, so "Perfect Blue" and "perfect-blue" compare equal.
// No Unicode regex classes: older Android WebViews do not support them.
export function sameName(a, b) {
  const x = String(a || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const y = String(b || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  return x !== "" && x === y;
}

/**
 * Picks the TMDB result for an anime title from TMDB search results (tv and/or movie).
 * Only results with a backdrop are considered.
 * 1) Japanese animation (the usual match).
 * 2) Otherwise a Japanese title whose name is exactly the anime's name.
 *    TMDB often lists older films without the Animation genre.
 * Returns the TMDB result object, or null.
 */
export function pickTmdbMatch(results, title) {
  const withBackdrop = (results || []).filter((item) => item && item.backdrop_path);
  const animation = withBackdrop.find((item) =>
    item.original_language === "ja" &&
    item.genre_ids && item.genre_ids.indexOf(16) !== -1 // 16 is Animation
  );
  if (animation) return animation;
  const exact = withBackdrop.find((item) =>
    item.original_language === "ja" &&
    [item.title, item.name, item.original_title, item.original_name].some((n) => sameName(n, title))
  );
  return exact || null;
}

/** Backdrop path for the anime title, or null. */
export function pickTmdbBackdrop(results, title) {
  const match = pickTmdbMatch(results, title);
  return match ? match.backdrop_path : null;
}
