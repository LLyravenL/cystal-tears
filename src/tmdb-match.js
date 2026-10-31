// TMDB banner matching, shared by the app and the share-link function (api/share-anime.js).
// Pure functions, no imports, so they run in the browser and on Vercel.

// Lowercase letters and digits only, so "Perfect Blue" and "perfect-blue" compare equal.
// No Unicode regex classes: older Android WebViews do not support them.
function sameName(a, b) {
  const x = String(a || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const y = String(b || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  return x !== "" && x === y;
}

/**
 * Picks the TMDB backdrop for an anime title from TMDB search results (tv and movie).
 * 1) Japanese animation with a backdrop (the usual match).
 * 2) Otherwise a Japanese title whose name is exactly the anime's name, with a backdrop.
 *    TMDB often lists older films without the Animation genre.
 * Returns the backdrop path, or null.
 */
export function pickTmdbBackdrop(results, title) {
  const withBackdrop = (results || []).filter((item) => item && item.backdrop_path);
  const animation = withBackdrop.find((item) =>
    item.original_language === "ja" &&
    item.genre_ids && item.genre_ids.indexOf(16) !== -1 // 16 is Animation
  );
  if (animation) return animation.backdrop_path;
  const exact = withBackdrop.find((item) =>
    item.original_language === "ja" &&
    [item.title, item.name, item.original_title, item.original_name].some((n) => sameName(n, title))
  );
  return exact ? exact.backdrop_path : null;
}
