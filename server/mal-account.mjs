// Read-only MyAnimeList username accounts. MAL's public list page uses this JSON
// endpoint itself; no password, OAuth token, or official API client id is needed.
import { createUpstreamCache } from "./upstream-cache.mjs";

const MAL_ORIGIN = "https://myanimelist.net";
const JIKAN_ORIGIN = "https://api.jikan.moe/v4";
const PAGE_SIZE = 300;
const MAX_PAGES = 50; // 15,000 entries; never return a silently truncated account.
const STATUS = { 1: "CURRENT", 2: "COMPLETED", 3: "PAUSED", 4: "DROPPED", 6: "PLANNING" };
const MAL_PROFILE_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept-Language": "en-US,en;q=0.9",
};
const SEASONS = ["WINTER", "SPRING", "SUMMER", "FALL"];

const accountError = (status, message) => Object.assign(new Error(message), { status, publicMessage: message });
const finite = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;

export function validMalUsername(value) {
  return typeof value === "string" && /^[a-z0-9_-]{1,64}$/i.test(value);
}

// MAL prints dates as MM-DD-YY on the public list. Its anime catalogue predates
// 1950 only in exceptional cases; the usual two-digit-year pivot is sufficient.
export function parseMalDate(value) {
  const match = /^(\d{2})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  if (!match) return null;
  const month = Number(match[1]), day = Number(match[2]), shortYear = Number(match[3]);
  const year = shortYear >= 50 ? 1900 + shortYear : 2000 + shortYear;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return { year, month, day };
}

function mediaFormat(value) {
  const format = String(value || "").toUpperCase().replace(/[\s-]+/g, "_");
  return ["TV", "MOVIE", "OVA", "ONA", "SPECIAL", "MUSIC"].includes(format) ? format : "Other";
}

/**
 * MAL's list rows point at a thumbnail, not the picture: `…/r/100x140/images/…` is the title resized
 * down for a table, and `…l.jpg` is its "large". Both are unfolded to the upload, because a 100px
 * file stretched across a card is the blur that follows an import around.
 */
export function sharpMalImage(raw) {
  const text = typeof raw === "string" && raw.startsWith("https://") ? raw : "";
  if (!text) return "";
  const [path, query = ""] = text.split(/\?([\s\S]*)$/);
  const suffix = query ? `?${query}` : "";
  let base = path;
  const resized = base.match(/^(https?:\/\/cdn\.myanimelist\.net)\/r\/\d+x\d+(\/images\/.+)$/i);
  if (resized) base = `${resized[1]}${resized[2]}`;
  const large = base.match(/^(.*)l\.(jpe?g|png|webp)$/i);
  if (large) base = `${large[1]}.${large[2]}`;
  return `${base}${suffix}`;
}

/** Convert MAL's public list row to the same entry/media shape as AniList. */
export function mapMalAccountEntry(row) {
  const id = Number(row?.anime_id);
  if (!Number.isSafeInteger(id) || id < 1) return null;
  const rewatching = row.is_rewatching === true || Number(row.is_rewatching) === 1;
  const status = rewatching ? "REPEATING" : STATUS[Number(row.status)];
  if (!status) return null;

  const aired = parseMalDate(row.anime_start_date_string);
  const finished = parseMalDate(row.finish_date_string);
  const explicitYear = Number(row.anime_season?.year) || null;
  const explicitSeason = String(row.anime_season?.season || "").toUpperCase();
  const season = SEASONS.includes(explicitSeason) ? explicitSeason : aired ? SEASONS[Math.floor((aired.month - 1) / 3)] : null;
  const romaji = String(row.anime_title || "Untitled");
  const english = String(row.anime_title_eng || romaji);
  const image = sharpMalImage(row.anime_image_path);
  const average = Number(row.anime_score_val);

  return {
    id,
    status,
    score: finite(row.score),
    progress: finite(row.num_watched_episodes),
    repeat: 0, // MAL exposes a rewatching flag here, not a per-title rewatch count.
    updatedAt: finite(row.updated_at),
    completedAt: finished ? { year: finished.year, month: finished.month, day: finished.day } : null,
    media: {
      id,
      idMal: id,
      title: { english, romaji, native: romaji },
      coverImage: { large: image, medium: image },
      bannerImage: image,
      episodes: finite(row.anime_num_episodes),
      duration: null, // Not present in list rows; hours stay honest instead of guessing.
      format: mediaFormat(row.anime_media_type_string),
      season,
      seasonYear: explicitYear || aired?.year || null,
      averageScore: Number.isFinite(average) && average > 0 ? average * 10 : null,
      genres: Array.isArray(row.genres) ? row.genres.map((g) => g?.name).filter(Boolean) : [],
      studios: { nodes: Array.isArray(row.anime_studios) ? row.anime_studios.map((s) => ({ name: s?.name })).filter((s) => s.name) : [] },
      status: Number(row.anime_airing_status) === 1 ? "RELEASING" : Number(row.anime_airing_status) === 3 ? "NOT_YET_RELEASED" : "FINISHED",
    },
  };
}

function htmlText(value) {
  return String(value || "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#0?39;/g, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function profileNumber(text, label, decimal = false) {
  const pattern = decimal ? "([\\d,]+(?:\\.\\d+)?)" : "([\\d,]+)";
  const match = new RegExp(`\\b${label}\\s*:?\\s*${pattern}`, "i").exec(text);
  if (!match) return null;
  const value = Number(match[1].replaceAll(",", ""));
  return Number.isFinite(value) ? value : null;
}

/** Read the public MAL statistics mirror returned by Jikan. */
export function parseJikanUserProfile(payload) {
  const data = payload?.data || payload || {};
  const anime = data.statistics?.anime || {};
  const numeric = (value) => {
    if (value == null || value === "") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  };
  const days = numeric(anime.days_watched);
  const episodes = numeric(anime.episodes_watched);
  const meanScore = numeric(anime.mean_score);
  return {
    avatar: data.images?.webp?.image_url || data.images?.jpg?.image_url || "",
    episodesWatched: episodes,
    minutesWatched: days === null ? null : Math.round(days * 24 * 60),
    meanScore,
  };
}

/** Read the aggregate counters returned by MAL's legacy public XML endpoint. */
export function parseMalAppInfo(xml) {
  const source = String(xml || "");
  const value = (name) => {
    const match = new RegExp(`<${name}[^>]*>\\s*([^<]+)\\s*</${name}>`, "i").exec(source);
    if (!match) return null;
    const number = Number(match[1].replaceAll(",", "").trim());
    return Number.isFinite(number) ? number : null;
  };
  const days = value("user_days_spent_watching");
  return {
    episodesWatched: value("user_episodes"),
    minutesWatched: days === null ? null : Math.round(days * 24 * 60),
    meanScore: value("user_mean_score"),
  };
}

/** Parse profile-page metadata; list-derived fallbacks remain available if MAL omits it. */
export function parseMalProfile(html) {
  const source = String(html || "").replaceAll("\\/", "/").replace(/\\u0026/gi, "&");
  // MAL has used both the older shared-userimages path and the profile-specific
  // images/userimages path. Avatars can be on src or lazy-loaded from data-src.
  const avatarMatch = /(?:https?:)?\/\/cdn\.myanimelist\.net\/(?:s\/common\/userimages|images\/userimages)\/[^"'\s<>]+/i.exec(source);
  const avatar = avatarMatch?.[0] || "";
  const avatarUrl = avatar
    ? (avatar.startsWith("//") ? `https:${avatar}` : avatar.replace(/^http:/i, "https:")).replace(/&amp;/gi, "&")
    : "";
  const text = htmlText(source);
  const animeStart = text.search(/\bAnime Stats\b/i);
  const animeText = animeStart >= 0 ? text.slice(animeStart, animeStart + 6000) : text;
  // Recent profile markup labels this value “Days Watched”; older pages say
  // simply “Days”. Read either form and convert MAL's day fraction to minutes.
  const days = profileNumber(animeText, "Days(?:\\s+Watched)?", true);
  return {
    avatar: avatarUrl,
    episodesWatched: profileNumber(animeText, "Episodes(?:\\s+Watched)?"),
    minutesWatched: days === null ? null : Math.round(days * 24 * 60),
    meanScore: profileNumber(animeText, "Mean Score", true),
  };
}

export function createMalAccountResolver({ cache = createUpstreamCache() } = {}) {
  async function read(url, accept, extraHeaders = {}, upstream = "mal-public") {
    const result = await cache.get({
      upstream,
      url,
      ttl: 120,
      staleTtl: 3600,
      limiterOptions: { concurrency: 1, minIntervalMs: 500 },
      headers: { Accept: accept, "User-Agent": "CrystalTears/1.0 (public MyAnimeList profile reader)", ...extraHeaders },
    });
    return { status: result.status, body: Buffer.from(result.body).toString("utf8") };
  }

  async function readListPage(username, offset) {
    const url = `${MAL_ORIGIN}/animelist/${encodeURIComponent(username)}/load.json?offset=${offset}&status=7`;
    const response = await read(url, "application/json");
    if (response.status === 404) throw accountError(404, `No public MyAnimeList anime list was found for "${username}".`);
    let payload;
    try { payload = JSON.parse(response.body); } catch { throw accountError(502, "MyAnimeList returned an unreadable anime list. Please try again."); }
    if (!Array.isArray(payload)) {
      const errors = Array.isArray(payload?.errors) ? payload.errors : [];
      const missing = errors.some((item) => /invalid request/i.test(item?.message || ""));
      if (missing) throw accountError(404, `No public MyAnimeList anime list was found for "${username}". Check the username and list privacy.`);
      throw accountError(502, "MyAnimeList returned an unexpected anime list. Please try again.");
    }
    return payload;
  }

  return async function resolveMalAccount(username) {
    if (!validMalUsername(username)) throw accountError(400, "Enter a valid MyAnimeList username.");
    const rows = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      const batch = await readListPage(username, page * PAGE_SIZE);
      rows.push(...batch);
      if (batch.length < PAGE_SIZE) {
        const byId = new Map();
        for (const row of rows) {
          const entry = mapMalAccountEntry(row);
          if (entry && !byId.has(entry.media.id)) byId.set(entry.media.id, entry);
        }
        const entries = [...byId.values()];

        // The profile supplies avatar and aggregate watch time. If it is down but
        // the list worked, keep the account usable with list-derived values.
        let profile = { avatar: "", episodesWatched: null, minutesWatched: null, meanScore: null };
        try {
          const response = await read(
            `${MAL_ORIGIN}/profile/${encodeURIComponent(username)}`,
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            MAL_PROFILE_HEADERS,
          );
          if (response.status === 404 || /<title>\s*404 Not Found/i.test(response.body)) {
            if (!entries.length) throw accountError(404, `No MyAnimeList profile named "${username}".`);
          } else {
            profile = parseMalProfile(response.body);
          }
        } catch (error) {
          if (!entries.length) throw error;
        }

        // Jikan mirrors public MAL profile metadata and is less fragile than MAL's
        // profile HTML. Use it when MAL omits either of the two requested fields.
        if (!profile.avatar || profile.minutesWatched === null) {
          try {
            const response = await read(
              `${JIKAN_ORIGIN}/users/${encodeURIComponent(username)}/full`,
              "application/json",
              { "User-Agent": "CrystalTears/0.8 (anime watch site; +https://github.com/LLyravenL/cystal-tears)" },
              "jikan-public",
            );
            const candidate = parseJikanUserProfile(JSON.parse(response.body));
            profile = {
              avatar: profile.avatar || candidate.avatar,
              episodesWatched: profile.episodesWatched ?? candidate.episodesWatched,
              minutesWatched: profile.minutesWatched ?? candidate.minutesWatched,
              meanScore: profile.meanScore ?? candidate.meanScore,
            };
          } catch { /* Jikan is an optional mirror; keep the MAL profile if it worked. */ }
        }

        // MAL's public XML endpoint is a final stats fallback for accounts whose
        // HTML profile and Jikan mirror omit aggregate counters.
        if (profile.minutesWatched === null) {
          try {
            const xml = await read(
              `${MAL_ORIGIN}/malappinfo.php?u=${encodeURIComponent(username)}&type=anime`,
              "application/xml,text/xml;q=0.9,*/*;q=0.8",
              MAL_PROFILE_HEADERS,
            );
            const stats = parseMalAppInfo(xml.body);
            profile = {
              ...profile,
              episodesWatched: profile.episodesWatched ?? stats.episodesWatched,
              minutesWatched: stats.minutesWatched,
              meanScore: profile.meanScore ?? stats.meanScore,
            };
          } catch { /* Public XML stats are an optional fallback. */ }
        }

        const rated = entries.filter((entry) => entry.score > 0);
        const fallbackMean = rated.length ? rated.reduce((sum, entry) => sum + entry.score, 0) / rated.length : null;
        const image = profile.avatar;
        return {
          user: {
            id: `mal:${username.toLowerCase()}`,
            provider: "mal",
            name: username,
            avatar: { large: image, medium: image },
            bannerImage: "",
            siteUrl: `${MAL_ORIGIN}/profile/${encodeURIComponent(username)}`,
            statistics: {
              anime: {
                count: entries.length,
                episodesWatched: profile.episodesWatched ?? entries.reduce((sum, entry) => sum + entry.progress, 0),
                minutesWatched: profile.minutesWatched,
                meanScore: profile.meanScore ?? fallbackMean,
              },
            },
          },
          entries,
        };
      }
    }
    throw accountError(413, "This MyAnimeList is too large to load safely right now. Please try again later.");
  };
}
