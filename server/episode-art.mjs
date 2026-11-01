// Episode numbers and thumbnails for the episode page. Public metadata only.
//
// Input is the MAL id the site uses for the anime (anime.id). Sources, in order:
// 1. Simkl (only when SIMKL_CLIENT_ID is set): episode list and images, found from the MAL id.
// 2. TVMaze (no key): animated show matched by the anime's title and premiere year. Fills gaps.
// AniList is not used here. Its shared API budget belongs to login and For You, and
// its Media(id) lookup expects an AniList id, not the MAL id.
import { pickTvmazeShow } from "./tvmaze-poster.mjs";

const TENRAI = "https://api.tenrai.org/v1";
const USER_AGENT = "CrystalTears/0.4 episode-metadata";
const SIMKL_APP = "app-name=crystal-tears&app-version=1.0";

// Transient upstream trouble. The route answers 503 and does not cache it.
function unavailable(source) {
  const error = Error(`${source} unavailable`);
  error.status = 503;
  error.publicMessage = "Episode images are temporarily unavailable. Try again in a moment.";
  return error;
}

// https only. TVMaze and Simkl links sometimes use http://.
function https(s) {
  try {
    const u = new URL(s);
    if (u.protocol === "http:") u.protocol = "https:";
    return u.protocol === "https:" ? u.href : "";
  } catch {
    return "";
  }
}

async function getJson(url) {
  const r = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(12000),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw unavailable(new URL(url).hostname);
  return r.json();
}

// Resolves a MAL id to a Simkl id and page URL. Reads the 301 Location header and does not follow it,
// as Simkl asks. Returns null when Simkl has no match.
async function simklResolve(malId, clientId) {
  const query = `client_id=${encodeURIComponent(clientId)}&${SIMKL_APP}`;
  const r = await fetch(`https://api.simkl.com/redirect?to=simkl&mal=${malId}&type=anime&${query}`, {
    redirect: "manual",
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(12000),
  });
  await r.body?.cancel();
  const location = r.headers.get("location") || "";
  const match = location.match(/simkl\.com\/anime\/(\d+)\//);
  return match ? { id: match[1], page: location, query } : null;
}

async function simklEpisodes(malId, clientId) {
  const found = await simklResolve(malId, clientId);
  if (!found) return null;
  const list = await getJson(`https://api.simkl.com/anime/episodes/${found.id}?${found.query}`);
  if (!Array.isArray(list)) return null;
  return {
    page: found.page,
    episodes: list.filter((e) => e && e.type === "episode" && Number.isInteger(e.episode) && e.img),
  };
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

export async function episodeArt(malId) {
  const info = await getJson(`${TENRAI}/anime/${malId}`);
  const anime = info && info.data;
  if (!anime) return { items: [], sources: [], notice: "No episode metadata found." };

  const names = [...new Set([anime.title_english, anime.title].filter(Boolean))];
  const year = anime.year || (anime.aired && anime.aired.prop && anime.aired.prop.from && anime.aired.prop.from.year) || 0;
  const count = anime.episodes || 0;
  const map = new Map();
  const sources = [];

  // A failing source does not stop the others. If nothing at all was found and a source failed,
  // the answer is 503 so it is not cached.
  let failed = "";
  const clientId = process.env.SIMKL_CLIENT_ID || "";
  if (clientId) {
    const simkl = await simklEpisodes(malId, clientId).catch(() => {
      failed = "Simkl";
      return null;
    });
    if (simkl) {
      let added = 0;
      for (const e of simkl.episodes) {
        if (count && e.episode > count) continue;
        if (map.has(e.episode)) continue;
        map.set(e.episode, {
          number: e.episode,
          title: e.title || "",
          thumbnail: `https://simkl.in/episodes/${e.img}_w.webp`,
          source: "Simkl",
          url: https(simkl.page),
        });
        added++;
      }
      if (added) sources.push({ name: "Simkl", url: https(simkl.page) });
    }
  }

  const needsMore = !count || [...map.values()].length < count;
  if (names.length && needsMore) {
    const tvmaze = await tvmazeEpisodes(names, year).catch(() => {
      failed = failed || "TVmaze";
      return null;
    });
    if (tvmaze) {
      let added = 0;
      for (const e of tvmaze.episodes) {
        if (e.season !== 1 || !Number.isInteger(e.number) || e.number < 1) continue;
        if (count && e.number > count) continue;
        if (map.get(e.number)?.thumbnail) continue;
        const image = https((e.image && (e.image.original || e.image.medium)) || "");
        map.set(e.number, {
          number: e.number,
          title: map.get(e.number)?.title || e.name || "",
          thumbnail: image,
          source: "TVmaze",
          url: https(e.url),
        });
        if (image) added++;
      }
      if (added) sources.push({ name: "TVmaze · CC BY-SA", url: https(tvmaze.show.url) });
    }
  }

  const items = [...map.values()].sort((a, b) => a.number - b.number);
  const withImage = items.filter((e) => e.thumbnail).length;
  if (!withImage && failed) throw unavailable(failed);
  return {
    items,
    sources,
    notice: withImage ? "" : "No episode pictures were found for this anime.",
  };
}
