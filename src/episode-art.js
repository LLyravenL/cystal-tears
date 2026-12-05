import { userTitleBackdropCandidates } from "./title-banners.js";

// The selected title banner takes precedence; keep normal episode art and TMDB as fallbacks.
export function episodeThumbnailSources({ malId, aniListId, animeId, number, thumbnail, fallback, fallbackThumbnail }) {
  const selected = userTitleBackdropCandidates(malId, aniListId);
  return [
    ...selected,
    thumbnail ? `/api/episode-image/${animeId}/${number}?src=${encodeURIComponent(thumbnail)}` : "",
    thumbnail || "",
    fallbackThumbnail ? `/api/episode-image/${animeId}/${number}?src=${encodeURIComponent(fallbackThumbnail)}` : "",
    fallbackThumbnail || "",
    ...(Array.isArray(fallback) ? fallback : [fallback || ""]),
  ].filter((url, index, all) => url && all.indexOf(url) === index);
}

// TMDB show 912, season 0 episodes 4 and 5 are the two 2007 Flights of
// Fancy DVD specials (MAL 2198). These are not the 2005 specials or S2 E1–2.
export function curatedEpisodeArt(malId) {
  if (Number(malId) !== 2198) return null;
  return {
    items: [
      { number: 1, title: "Ah! Everyone Has a Destiny!", thumbnail: "https://image.tmdb.org/t/p/w780/h17bbH39BA8lLbvaOg39AYkmnhG.jpg", source: "TMDB" },
      { number: 2, title: "Ah! The Song of Love That Shakes the Heart!", thumbnail: "https://image.tmdb.org/t/p/w780/iEqyYpACz1bQiOsPQJ8mfpvzH4k.jpg", source: "TMDB" },
    ],
    sources: [{ name: "TMDB", url: "https://www.themoviedb.org/tv/912/season/0" }],
  };
}
