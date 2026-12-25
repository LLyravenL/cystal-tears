// Ferrari server helpers. Pure functions, no imports.
// The embed is keyed by TMDB id, season and episode. Anime episodes are numbered absolutely
// (1, 2, 3 …), so they are converted to TMDB season/episode numbers using the TMDB season list.

// Site accent (--accent in App.css) without the leading '#'.
export const FERRARI_COLOR = "00a8ce";

const FERRARI_ORIGIN = "https://embed.vidrift.net";

// options.title: shown on the loading card. options.logo: an https image URL for the corner watermark;
// without it no watermark is requested. The brand name is ours.
export function ferrariEmbedUrl(tvId, season, episode, options = {}) {
  const query = [
    ["title", options.title],
    ["brand", "CrystalTears"],
    ["brandColor", options.color || FERRARI_COLOR],
    ...(options.logo ? [["brandLogo", options.logo], ["watermark", "1"]] : []),
  ]
    .filter(([, value]) => value)
    .map(([key, value]) => key + "=" + encodeURIComponent(value))
    .join("&");
  return FERRARI_ORIGIN + "/embed/tv/" + tvId + "/" + season + "/" + episode + "?" + query;
}

// VidStuck's `progress` parameter is a start position in seconds: the embed opens there instead of
// at the beginning, which is how Bugatti resumes an episode where it was left off.
export function bugattiEmbedUrl(tvId, season, episode, startAt = 0) {
  const base = "https://vidstuck.cc/embed/tv/" + tvId + "/" + season + "/" + episode + "?branding=CrystalTears&loading=2&back=true";
  return startAt > 0 ? base + "&progress=" + Math.floor(startAt) : base;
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
