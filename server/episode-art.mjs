// Episode numbers and thumbnails for the episode page. Public metadata only.
//
// Input is the MAL id the site uses for the anime (anime.id). Sources, in order:
// 1. Kitsu (no key): the MAL id maps to a Kitsu anime, whose episodes carry thumbnails.
// 2. TVMaze (no key): animated show matched by the anime's title and premiere year. Fills gaps.
// AniList is not used here. Its shared API budget belongs to login and For You, and its
// Media(id) lookup expects an AniList id, not the MAL id.
import { pickTvmazeShow } from "./tvmaze-poster.mjs";

const TENRAI = "https://api.tenrai.org/v1";
const KITSU = "https://kitsu.io/api/edge";
const USER_AGENT = "CrystalTears/0.4 episode-metadata";
const KITSU_HEADERS = { Accept: "application/vnd.api+json" };
const KITSU_PAGE = 20; // Kitsu's largest page size
const MAX_KITSU_PAGES = 10;

// Transient upstream trouble. The route answers 503 and does not cache it.
function unavailable(source, detail = "") {
  const error = Error(`${source} unavailable${detail ? `: ${detail}` : ""}`);
  error.status = 503;
  error.detail = detail;
  error.publicMessage = "Episode images are temporarily unavailable. Try again in a moment.";
  return error;
}

// https only. TVMaze and Kitsu links sometimes use http://.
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
async function getJson(url, headers = {}) {
  const host = new URL(url).hostname;
  let r;
  try {
    r = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...headers },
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

// Kitsu: MAL anime id -> Kitsu anime id (mappings endpoint), then its episodes with thumbnails.
// Returns null when Kitsu has no mapping for this MAL id.
async function kitsuEpisodes(malId, count) {
  const mappings = await getJson(
    `${KITSU}/mappings?filter[externalSite]=myanimelist/anime&filter[externalId]=${encodeURIComponent(malId)}`,
    KITSU_HEADERS,
  );
  const mapping = ((mappings && mappings.data) || []).find(
    (m) => m.relationships && m.relationships.item && m.relationships.item.data && m.relationships.item.data.type === "anime",
  );
  if (!mapping) return null;
  const kitsuId = mapping.relationships.item.data.id;

  const rows = [];
  const pages = Math.min(MAX_KITSU_PAGES, Math.max(1, Math.ceil((count || KITSU_PAGE) / KITSU_PAGE)));
  for (let page = 0; page < pages; page++) {
    const list = await getJson(
      `${KITSU}/episodes?filter[anime_id]=${kitsuId}&sort=number&page[limit]=${KITSU_PAGE}&page[offset]=${page * KITSU_PAGE}`,
      KITSU_HEADERS,
    );
    const data = (list && list.data) || [];
    rows.push(...data);
    if (data.length < KITSU_PAGE) break;
  }
  return {
    page: `https://kitsu.io/anime/${kitsuId}`,
    episodes: rows
      .map((row) => ({
        number: row.attributes && row.attributes.number,
        title: (row.attributes && row.attributes.canonicalTitle) || "",
        image: row.attributes && row.attributes.thumbnail ? https(row.attributes.thumbnail.original || "") : "",
      }))
      .filter((e) => Number.isInteger(e.number) && e.number >= 1),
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
  // Per-source state, shown on /api/episodes/:id so a broken source can be seen without the logs.
  const providers = { kitsu: "no result yet", tvmaze: "no result yet" };

  const info = await getJson(`${TENRAI}/anime/${malId}`).catch((e) => {
    e.providers = providers;
    throw e;
  });
  const anime = info && info.data;
  if (!anime) return { items: [], sources: [], notice: "No episode metadata found.", providers };

  const names = [...new Set([anime.title_english, anime.title].filter(Boolean))];
  const year = anime.year || (anime.aired && anime.aired.prop && anime.aired.prop.from && anime.aired.prop.from.year) || 0;
  const count = anime.episodes || 0;
  const map = new Map();
  const sources = [];

  // A failing source does not stop the other. If nothing at all was found and a source failed,
  // the answer is 503, so it is not cached.
  let failure = null;

  const kitsu = await kitsuEpisodes(malId, count).catch((e) => {
    failure = e;
    providers.kitsu = `failed: ${e.detail || e.message}`;
    console.warn(`[episode-art] Kitsu failed for MAL ${malId}: ${e.detail || e.message}`);
    return undefined;
  });
  if (kitsu === null) providers.kitsu = "no Kitsu match for this MAL id";
  if (kitsu) {
    let added = 0;
    for (const e of kitsu.episodes) {
      if (count && e.number > count) continue;
      if (map.has(e.number)) continue;
      map.set(e.number, {
        number: e.number,
        title: e.title,
        thumbnail: e.image,
        source: "Kitsu",
        url: https(kitsu.page),
      });
      if (e.image) added++;
    }
    providers.kitsu = `ok, ${kitsu.episodes.length} episode(s), ${added} with images`;
    if (added) sources.push({ name: "Kitsu", url: https(kitsu.page) });
  }

  const needsMore = !count || [...map.values()].filter((e) => e.thumbnail).length < count;
  if (!needsMore) providers.tvmaze = "not needed, every episode already has an image";
  else if (!names.length) providers.tvmaze = "no title to search for";
  else {
    const tvmaze = await tvmazeEpisodes(names, year).catch((e) => {
      failure = failure || e;
      providers.tvmaze = `failed: ${e.detail || e.message}`;
      console.warn(`[episode-art] TVmaze failed for MAL ${malId}: ${e.detail || e.message}`);
      return undefined;
    });
    if (tvmaze === null) providers.tvmaze = "no TVmaze match for this title";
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
      providers.tvmaze = `ok, ${tvmaze.episodes.length} episode(s) listed, ${added} with images`;
      if (added) sources.push({ name: "TVmaze · CC BY-SA", url: https(tvmaze.show.url) });
    }
  }

  const items = [...map.values()].sort((a, b) => a.number - b.number);
  const withImage = items.filter((e) => e.thumbnail).length;
  if (!withImage && failure) {
    failure.providers = providers;
    throw failure;
  }
  return {
    items,
    sources,
    notice: withImage ? "" : "No episode pictures were found for this anime.",
    providers,
  };
}
