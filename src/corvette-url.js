// Corvette uses TMDB TV IDs, not AniList/MAL IDs.
export function corvetteEmbedUrl(tvId, season, episode) {
  return `https://ishowstream.cc/embed/tv/${tvId}/${season}/${episode}?branding=CrystalTears&loading=2&back=true&subtitle=English`;
}
