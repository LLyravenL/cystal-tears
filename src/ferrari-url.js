// Ferrari server (viduki.net) helpers. Pure functions, no imports.
// The embed is keyed by TMDB id, season and episode. Anime episodes are numbered absolutely
// (1, 2, 3 …), so they are converted to TMDB season/episode numbers using the TMDB season list.

// Site accent (--accent in App.css) without the leading '#'.
export const FERRARI_COLOR = "00a8ce";

export function ferrariEmbedUrl(tvId, season, episode, color) {
  return "https://viduki.net/1/tv/" + tvId + "/" + season + "/" + episode + "?color=" + (color || FERRARI_COLOR);
}

export function bugattiEmbedUrl(tvId, season, episode) {
  return (
    "https://ishowstream.cc/embed/tv/" +
    tvId +
    "/" +
    season +
    "/" +
    episode +
    "?branding=CrystalTears&loading=3&server=alpha&back=true&subtitle=English"
  );
}

// seasons: the "seasons" array from TMDB /tv/{id} ({ season_number, episode_count }).
// Specials (season 0) and empty seasons are skipped. If the number is past the last season,
// season 1 with the same number is used.
export function tmdbEpisodePosition(seasons, number) {
  const list = (seasons || [])
    .filter((s) => s && s.season_number > 0 && s.episode_count > 0)
    .sort((a, b) => a.season_number - b.season_number);
  let before = 0;
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (number <= before + s.episode_count) return { season: s.season_number, episode: number - before };
    before += s.episode_count;
  }
  return { season: 1, episode: number };
}
