// Exact-MAL-ID AniList episode thumbnails first; TVmaze remains the fallback.
// AniList requests use the server shared budget/cache, never a second direct API client.
import { pickTvmazeShow } from "./tvmaze-poster.mjs";

const USER_AGENT = "CrystalTears/0.4 episode-metadata";

// Transient upstream trouble. The route answers 503 and does not cache it.
function unavailable(source, detail = "") {
  const error = Error(`${source} unavailable${detail ? `: ${detail}` : ""}`);
  error.status = 503;
  error.detail = detail;
  error.publicMessage = "Episode pictures are temporarily unavailable. They will load again shortly.";
  return error;
}

// https only. TVMaze links sometimes use http://.
function https(s) {
  try {
    const u = new URL(s);
    if (u.protocol === "http:") u.protocol = "https:";
    return u.protocol === "https:" ? u.href : "";
  } catch {
    return "";
  }
}

// GET + JSON. 404 is "not found" (null). Other failures throw a 503 error with the HTTP status.
async function getJson(url) {
  const host = new URL(url).hostname;
  let r;
  try {
    r = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(12000),
    });
  } catch (e) {
    throw unavailable(host, `network error (${e.name || "error"})`);
  }
  if (r.status === 404) return null;
  if (!r.ok) {
    await r.body?.cancel();
    throw unavailable(host, `HTTP ${r.status}`);
  }
  return r.json();
}

async function tvmazeEpisodes(names, year) {
  for (const name of names.slice(0, 2)) {
    const results = await getJson("https://api.tvmaze.com/search/shows?q=" + encodeURIComponent(name));
    const show = pickTvmazeShow(results || [], names, year);
    if (!show) continue;
    const episodes = await getJson(`https://api.tvmaze.com/shows/${show.id}/episodes`);
    return { show, episodes: Array.isArray(episodes) ? episodes : [] };
  }
  return null;
}

/**
 * meta: { title, alt, year, episodes } as sent by the episode page.
 * Returns { items: [{ number, title, thumbnail, source, url }], sources, notice, providers }.
 * Items without a picture keep their number, so the page can show a fallback image for them.
 */
async function tvmazeEpisodeArt(malId, meta = {}) {
  const providers = { tvmaze: "no result yet" };
  const names = [...new Set([meta.title, meta.alt].map((s) => String(s || "").trim()).filter(Boolean))].slice(0, 2);
  const year = Number(meta.year) || 0;
  const count = Number(meta.episodes) || 0;

  if (!names.length) {
    providers.tvmaze = "no title to search for";
    return { items: [], sources: [], notice: "No title to search for.", providers };
  }

  let tvmaze;
  try {
    tvmaze = await tvmazeEpisodes(names, year);
  } catch (e) {
    providers.tvmaze = `failed: ${e.detail || e.message}`;
    console.warn(`[episode-art] TVmaze failed for MAL ${malId}: ${e.detail || e.message}`);
    e.providers = providers;
    throw e;
  }
  if (!tvmaze) {
    providers.tvmaze = "no TVmaze match for this title";
    return { items: [], sources: [], notice: "No TVmaze match for this anime.", providers };
  }

  const items = [];
  const seen = new Set();
  for (const e of tvmaze.episodes) {
    if (e.season !== 1 || !Number.isInteger(e.number) || e.number < 1) continue;
    if (count && e.number > count) continue;
    if (seen.has(e.number)) continue;
    seen.add(e.number);
    items.push({
      number: e.number,
      title: e.name || "",
      thumbnail: https((e.image && (e.image.original || e.image.medium)) || ""),
      source: "TVmaze",
      url: https(e.url || ""),
    });
  }
  items.sort((a, b) => a.number - b.number);

  const withImage = items.filter((e) => e.thumbnail).length;
  providers.tvmaze = `ok, ${items.length} episode(s) listed, ${withImage} with pictures`;
  const sources = withImage ? [{ name: "TVmaze · CC BY-SA", url: https(tvmaze.show.url || "") }] : [];
  return {
    items,
    sources,
    notice: withImage ? "" : "No episode pictures on TVmaze for this anime.",
    providers,
  };
}


// Streaming entries are not guaranteed to be ordered or complete. Read explicit
// episode numbers rather than treating the array index as the episode identity.
export function anilistEpisodeItems(media, count = 0) {
  const items = new Map();
  for (const entry of media?.streamingEpisodes || []) {
    const match = String(entry.title || "").match(/^(?:episode|ep\.?)\s*(\d+)\b/i);
    if (!match) continue;
    const number = Number(match[1]);
    const thumbnail = https(entry.thumbnail || "");
    if (number < 1 || (count && number > count) || !thumbnail || items.has(number)) continue;
    items.set(number, { number, title: entry.title, thumbnail, source: "AniList", url: https(entry.url || "") });
  }
  return [...items.values()].sort((a, b) => a.number - b.number);
}

export async function episodeArt(malId, meta = {}, { anilist } = {}) {
  let failed = false;
  if (anilist) {
    try {
      const result = await anilist(
        "query($id:Int!){Media(idMal:$id,type:ANIME){id idMal streamingEpisodes{title thumbnail url}}}",
        { id: Number(malId) },
      );
      const media = result?.Media;
      const items = media?.idMal === Number(malId) ? anilistEpisodeItems(media, Number(meta.episodes) || 0) : [];
      if (items.length) return {
        items,
        sources: [{ name: "AniList", url: `https://anilist.co/anime/${media.id}` }],
        notice: "", providers: { anilist: `ok, ${items.length} episode picture(s)` },
      };
    } catch { failed = true; }
  }
  const fallback = await tvmazeEpisodeArt(malId, meta);
  if (anilist) fallback.providers.anilist = failed ? "temporarily unavailable" : "no numbered episode pictures";
  return fallback;
}
