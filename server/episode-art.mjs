// Episode numbers and thumbnails for the episode page, from TVMaze (no key). Public metadata only.
//
// The page sends the title, alternative title, year and episode count it already has, so this does
// not call a second catalogue on every open. AniList, Kitsu and Simkl are not used here.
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
export async function episodeArt(malId, meta = {}) {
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
