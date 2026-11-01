// Vertical poster for the player background, from TVMaze (animated shows only).
// The app falls back to TMDB when this returns null. Public metadata only.

const normalize = (s) =>
  String(s || "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

// TVMaze image links are sometimes http://. Only https links are returned.
const https = (s) => {
  try {
    const u = new URL(s);
    if (u.protocol === "http:") u.protocol = "https:";
    return u.protocol === "https:" ? u.href : "";
  } catch {
    return "";
  }
};

/**
 * Picks the TVMaze show for the anime. The show must be of type Animation and its name must equal
 * one of the anime's titles (case, spaces and punctuation ignored). If several match, the one with
 * the same premiere year wins. Returns the show object, or null.
 */
export function pickTvmazeShow(results, names, year) {
  const wanted = new Set((names || []).map(normalize).filter(Boolean));
  const shows = (results || [])
    .map((x) => x && x.show)
    .filter((show) => show && show.type === "Animation" && wanted.has(normalize(show.name)));
  if (!shows.length) return null;
  const sameYear = year ? shows.find((show) => Number(String(show.premiered || "").slice(0, 4)) === Number(year)) : null;
  return sameYear || shows[0];
}

/** Returns { url, page } with the TVMaze poster, or null when there is no match or TVMaze fails. */
export async function tvmazePoster(names, year, fetchImpl = fetch) {
  const unique = [...new Set((names || []).filter(Boolean))].slice(0, 2);
  for (const name of unique) {
    try {
      const r = await fetchImpl("https://api.tvmaze.com/search/shows?q=" + encodeURIComponent(name), {
        headers: { "User-Agent": "CrystalTears/0.4 player-poster" },
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) continue;
      const show = pickTvmazeShow(await r.json(), unique, year);
      if (!show) continue;
      const url = https(show.image?.original || show.image?.medium);
      if (url) return { url, page: https(show.url) };
    } catch {
      // A failed search just means no TVMaze poster; the caller falls back to TMDB.
    }
  }
  return null;
}
