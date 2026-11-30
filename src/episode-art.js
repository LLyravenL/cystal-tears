import { userTitleBackdropCandidates } from "./title-banners.js";

// The selected title banner takes precedence; keep normal episode art and TMDB as fallbacks.
export function episodeThumbnailSources({ malId, aniListId, animeId, number, thumbnail, fallback }) {
  const selected = userTitleBackdropCandidates(malId, aniListId);
  return [
    ...selected,
    thumbnail ? `/api/episode-image/${animeId}/${number}?src=${encodeURIComponent(thumbnail)}` : "",
    thumbnail || "",
    fallback || "",
  ].filter((url, index, all) => url && all.indexOf(url) === index);
}
