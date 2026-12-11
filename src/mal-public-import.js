// Username-only MyAnimeList import, using Jikan's public API v4 directly from
// the browser as a fallback when this app's server cannot reach Jikan/MAL.
// Browser XHR is intentional: it also works in older Android WebViews where
// fetch/AbortController support is incomplete.
import { xhrRequest } from "./xhr.js";

const JIKAN_V4 = "https://api.jikan.moe/v4";
const PAGE_SIZE = 100;
const MAX_PAGES = 50;
const MAL_STATUSES = {
  watching: "CURRENT",
  completed: "COMPLETED",
  on_hold: "PAUSED",
  dropped: "DROPPED",
  plan_to_watch: "PLANNING",
};
const SEASONS = ["WINTER", "SPRING", "SUMMER", "FALL"];

function dateParts(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ""));
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? { year, month, day }
    : null;
}

function numberOr(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function mapJikanEntry(item) {
  const anime = item?.node || item?.entry || item?.anime || item || {};
  const list = item?.list_status || item?.list || item || {};
  const rawStatus = String(list.status ?? item?.status ?? "").toLowerCase().replace(/[ -]+/g, "_");
  const status = list.is_rewatching === true || Number(list.is_rewatching) === 1
    ? "REPEATING"
    : MAL_STATUSES[rawStatus];
  const id = Number(anime.mal_id ?? anime.id ?? item?.anime_id);
  if (!status || !Number.isSafeInteger(id) || id < 1) return null;

  const aired = dateParts(anime.start_date || anime.aired?.from?.string || anime.aired?.from);
  const completedAt = dateParts(list.finish_date);
  const seasonText = String(anime.start_season?.season || anime.season || "").toUpperCase();
  const season = SEASONS.includes(seasonText) ? seasonText : aired ? SEASONS[Math.floor((aired.month - 1) / 3)] : null;
  const image = anime.main_picture?.large || anime.images?.webp?.large_image_url || anime.images?.jpg?.large_image_url || anime.images?.jpg?.image_url || "";
  const mean = Number(anime.mean ?? anime.score);
  const mediaType = String(anime.media_type || anime.type || "").toUpperCase().replace(/[ -]+/g, "_");
  const format = ["TV", "MOVIE", "OVA", "ONA", "SPECIAL", "MUSIC"].includes(mediaType) ? mediaType : "Other";
  const animeState = String(anime.status || "").toLowerCase();
  const studios = anime.studios || [];

  return {
    id,
    status,
    score: numberOr(list.score),
    progress: numberOr(list.num_episodes_watched ?? list.num_watched_episodes ?? list.progress),
    repeat: numberOr(list.num_times_rewatched ?? list.repeat),
    updatedAt: Date.parse(list.updated_at || "") || 0,
    completedAt,
    media: {
      id,
      idMal: id,
      title: {
        english: String(anime.title_english || anime.title || anime.name || "Untitled"),
        romaji: String(anime.title || anime.name || "Untitled"),
        native: String(anime.title_japanese || anime.title || anime.name || "Untitled"),
      },
      coverImage: { large: image, medium: image },
      bannerImage: image,
      episodes: numberOr(anime.episodes ?? anime.num_episodes),
      duration: null,
      format,
      season,
      seasonYear: Number(anime.start_season?.year || anime.year) || aired?.year || null,
      averageScore: Number.isFinite(mean) && mean > 0 ? mean * 10 : null,
      genres: Array.isArray(anime.genres) ? anime.genres.map((genre) => genre?.name).filter(Boolean) : [],
      studios: { nodes: Array.isArray(studios) ? studios.map((studio) => ({ name: studio?.name })).filter((studio) => studio.name) : [] },
      status: anime.airing === true || /currently_airing/.test(animeState)
        ? "RELEASING"
        : /not_yet_aired/.test(animeState) ? "NOT_YET_RELEASED" : "FINISHED",
    },
  };
}

async function readJikan(url) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await xhrRequest(url, { timeout: 20000, headers: { Accept: "application/json" } });
      if (response.status === 429 || response.status >= 500) {
        const error = new Error(`Jikan API v4 returned HTTP ${response.status}.`);
        error.status = response.status;
        lastError = error;
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 700));
          continue;
        }
        throw error;
      }
      if (!response.ok) {
        const error = new Error(response.status === 404
          ? "No public MyAnimeList profile or anime list was found for that username."
          : `Jikan API v4 returned HTTP ${response.status}.`);
        error.status = response.status;
        throw error;
      }
      if (!response.data || typeof response.data !== "object") throw new Error("Jikan API v4 returned unreadable data.");
      return response.data;
    } catch (error) {
      lastError = error;
      if (error.status && error.status < 500 && error.status !== 429) throw error;
      if (attempt === 0 && !(error.status >= 500 || error.status === 429)) {
        await new Promise((resolve) => setTimeout(resolve, 700));
        continue;
      }
    }
  }
  throw lastError || new Error("Could not connect to Jikan API v4 from this device.");
}

function profileFrom(payload) {
  const user = payload?.data || {};
  const stats = user.statistics?.anime || {};
  const days = Number(stats.days_watched);
  const episodes = Number(stats.episodes_watched);
  const mean = Number(stats.mean_score);
  return {
    avatar: user.images?.webp?.image_url || user.images?.jpg?.image_url || "",
    minutesWatched: Number.isFinite(days) && days >= 0 ? Math.round(days * 1440) : null,
    episodesWatched: Number.isFinite(episodes) && episodes >= 0 ? episodes : null,
    meanScore: Number.isFinite(mean) && mean >= 0 ? mean : null,
  };
}

/** Import a public MAL username through Jikan v4 from the visitor's own network. */
export async function importPublicMalWithJikan(username, { requestJson = readJikan } = {}) {
  if (typeof username !== "string" || !/^[a-z0-9_-]{1,64}$/i.test(username)) {
    const error = new Error("Enter a valid MyAnimeList username.");
    error.status = 400;
    throw error;
  }

  const encoded = encodeURIComponent(username);
  const entriesById = new Map();
  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = `${JIKAN_V4}/users/${encoded}/animelist?page=${page}&limit=${PAGE_SIZE}`;
    const payload = await requestJson(url);
    if (!Array.isArray(payload?.data)) throw new Error("Jikan API v4 returned an unexpected anime list.");
    for (const row of payload.data) {
      const entry = mapJikanEntry(row);
      if (entry && !entriesById.has(entry.id)) entriesById.set(entry.id, entry);
    }
    if (!payload.pagination?.has_next_page || payload.data.length < PAGE_SIZE) break;
    if (page === MAX_PAGES) throw new Error("This MyAnimeList is too large to import in one request.");
  }

  if (!entriesById.size) {
    // An empty but valid public list is allowed; Jikan's profile can still identify the user.
  }
  let profile = { avatar: "", minutesWatched: null, episodesWatched: null, meanScore: null };
  try {
    profile = profileFrom(await requestJson(`${JIKAN_V4}/users/${encoded}/full`));
  } catch { /* The list is the essential data; profile fields are best-effort. */ }

  const entries = [...entriesById.values()];
  const rated = entries.filter((entry) => entry.score > 0);
  const meanScore = rated.length ? rated.reduce((sum, entry) => sum + entry.score, 0) / rated.length : null;
  return {
    user: {
      id: `mal:${username.toLowerCase()}`,
      provider: "mal",
      name: username,
      avatar: { large: profile.avatar, medium: profile.avatar },
      bannerImage: "",
      siteUrl: `https://myanimelist.net/profile/${encodeURIComponent(username)}`,
      statistics: {
        anime: {
          count: entries.length,
          episodesWatched: profile.episodesWatched ?? entries.reduce((sum, entry) => sum + entry.progress, 0),
          minutesWatched: profile.minutesWatched,
          minutesWatchedEstimated: false,
          meanScore: profile.meanScore ?? meanScore,
        },
      },
    },
    entries,
    listError: "",
  };
}
