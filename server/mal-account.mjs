// Read-only MyAnimeList username accounts. Prefer MAL's official v2 API when
// the site client ID is configured; fall back to MAL's own public list page.
import { createUpstreamCache } from "./upstream-cache.mjs";

const MAL_ORIGIN = "https://myanimelist.net";
const MAL_API_ORIGIN = "https://api.myanimelist.net/v2";
const PAGE_SIZE = 300;
const API_PAGE_SIZE = 1000;
const MAX_PAGES = 50; // Hard cap pagination; never return a silently truncated account.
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

function parseIsoDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? { year, month, day }
    : null;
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
export function mapMalApiListEntry(row) {
  const node = row?.node;
  const list = row?.list_status || {};
  const id = Number(node?.id);
  if (!Number.isSafeInteger(id) || id < 1) return null;
  const rawStatus = String(list.status || "").toLowerCase();
  const status = list.is_rewatching === true ? "REPEATING" : ({
    watching: "CURRENT",
    completed: "COMPLETED",
    on_hold: "PAUSED",
    dropped: "DROPPED",
    plan_to_watch: "PLANNING",
  })[rawStatus];
  if (!status) return null;

  const picture = node.main_picture?.large || node.main_picture?.medium || "";
  const image = sharpMalImage(picture) || picture;
  const title = String(node.title || "Untitled");
  const aired = parseIsoDate(node.start_date);
  const finished = parseIsoDate(list.finish_date);
  const season = String(node.start_season?.season || "").toUpperCase();
  const mean = Number(node.mean);
  const updatedAt = Date.parse(list.updated_at || "") || 0;
  const format = String(node.media_type || "").toUpperCase();
  const mediaStatus = String(node.status || "").toLowerCase();

  return {
    id,
    status,
    score: finite(list.score),
    progress: finite(list.num_episodes_watched),
    repeat: finite(list.num_times_rewatched),
    updatedAt,
    completedAt: finished,
    media: {
      id,
      idMal: id,
      title: {
        english: node.alternative_titles?.en || title,
        romaji: title,
        native: node.alternative_titles?.ja || title,
      },
      coverImage: { large: image, medium: image },
      bannerImage: image,
      episodes: finite(node.num_episodes),
      duration: Number(node.average_episode_duration) > 0 ? Number(node.average_episode_duration) / 60 : null,
      format: mediaFormat(format),
      season: SEASONS.includes(season) ? season : aired ? SEASONS[Math.floor((aired.month - 1) / 3)] : null,
      seasonYear: Number(node.start_season?.year) || aired?.year || null,
      averageScore: Number.isFinite(mean) && mean > 0 ? mean * 10 : null,
      genres: Array.isArray(node.genres) ? node.genres.map((genre) => genre?.name).filter(Boolean) : [],
      studios: { nodes: Array.isArray(node.studios) ? node.studios.map((studio) => ({ name: studio?.name })).filter((studio) => studio.name) : [] },
      status: mediaStatus === "currently_airing" ? "RELEASING" : mediaStatus === "not_yet_aired" ? "NOT_YET_RELEASED" : "FINISHED",
    },
  };
}

export function estimateMalWatchMinutes(entries) {
  let minutes = 0;
  for (const entry of entries || []) {
    const media = entry?.media || {};
    const duration = Number(media.duration);
    if (!Number.isFinite(duration) || duration <= 0) continue;
    const watched = Math.max(0, Number(entry.progress) || 0);
    const repeats = Math.max(0, Number(entry.repeat) || 0);
    const totalEpisodes = Math.max(0, Number(media.episodes) || 0);
    minutes += (watched + repeats * totalEpisodes) * duration;
  }
  return minutes > 0 ? Math.round(minutes) : null;
}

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

/** Parse user and aggregate anime statistics returned by the official MAL API. */
export function parseMalApiProfile(payload) {
  const stats = payload?.anime_statistics || {};
  const numeric = (value) => {
    if (value == null || value === "") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  };
  const days = numeric(stats.num_days_watched ?? stats.days_watched);
  return {
    avatar: typeof payload?.picture === "string" && /^https:\/\//i.test(payload.picture) ? payload.picture : "",
    episodesWatched: numeric(stats.num_episodes),
    minutesWatched: days === null ? null : Math.round(days * 24 * 60),
    meanScore: numeric(stats.mean_score),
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

export function createMalAccountResolver({ cache = createUpstreamCache(), clientId = process.env.MAL_CLIENT_ID || "" } = {}) {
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

  async function readOfficialMalList(username) {
    const path = `/users/${encodeURIComponent(username)}/animelist`;
    const fields = "list_status,alternative_titles,media_type,num_episodes,average_episode_duration,start_date,start_season,mean,genres,studios,status";
    let next = `${MAL_API_ORIGIN}${path}?fields=${fields}&limit=${API_PAGE_SIZE}`;
    const visited = new Set();
    const rows = [];

    for (let page = 0; page < MAX_PAGES && next; page++) {
      if (visited.has(next)) throw accountError(502, "MyAnimeList returned an invalid list pagination link.");
      visited.add(next);
      const response = await read(next, "application/json", { "X-MAL-CLIENT-ID": clientId }, "mal-api");
      if (response.status === 404) throw accountError(404, `No public MyAnimeList anime list was found for "${username}".`);
      let payload;
      try { payload = JSON.parse(response.body); } catch { throw accountError(502, "MyAnimeList returned an unreadable anime list."); }
      if (!Array.isArray(payload?.data)) throw accountError(502, "MyAnimeList returned an unexpected anime list response.");
      rows.push(...payload.data);

      const suppliedNext = payload.paging?.next;
      if (!suppliedNext) {
        next = "";
        break;
      }
      let parsed;
      try { parsed = new URL(suppliedNext, MAL_API_ORIGIN); } catch { throw accountError(502, "MyAnimeList returned an invalid list pagination link."); }
      if (parsed.origin !== MAL_API_ORIGIN || parsed.pathname !== path) {
        throw accountError(502, "MyAnimeList returned an unsafe list pagination link.");
      }
      next = parsed.href;
      if (page === MAX_PAGES - 1) throw accountError(413, "This MyAnimeList is too large to load safely right now.");
    }

    const byId = new Map();
    for (const row of rows) {
      const entry = mapMalApiListEntry(row);
      if (entry && !byId.has(entry.media.id)) byId.set(entry.media.id, entry);
    }
    return [...byId.values()];
  }

  async function readLegacyMalList(username) {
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
        return [...byId.values()];
      }
    }
    throw accountError(413, "This MyAnimeList is too large to load safely right now. Please try again later.");
  }

  const upstreamCode = (error) => /Upstream answered (\d{3})/i.exec(String(error?.message || ""))?.[1] || "";
  const unavailableMessage = (primary, fallback) => {
    const primaryCode = upstreamCode(primary);
    const fallbackCode = upstreamCode(fallback);
    const codes = [primaryCode && `official MAL API HTTP ${primaryCode}`, fallbackCode && `public MAL list HTTP ${fallbackCode}`].filter(Boolean);
    if (codes.some((code) => /HTTP 429/.test(code))) return "MyAnimeList is rate-limiting the app server. Wait a moment and refresh; the site itself may still be online.";
    if (codes.some((code) => /HTTP 401|HTTP 403/.test(code))) return `MyAnimeList is reachable, but rejected the app server request (${codes.join(", ")}). Check the site's MAL client ID and server access; this is not proof that MyAnimeList is down.`;
    return `The app server could not fetch your MyAnimeList list${codes.length ? ` (${codes.join(", ")})` : ""}. MAL may be online in your browser while its server request is unavailable.`;
  };

  return async function resolveMalAccount(username) {
    if (!validMalUsername(username)) throw accountError(400, "Enter a valid MyAnimeList username.");

    let entries = null;
    let officialError = null;
    if (clientId) {
      try {
        entries = await readOfficialMalList(username);
      } catch (error) {
        officialError = error;
      }
    }
    if (entries === null) {
      try {
        entries = await readLegacyMalList(username);
      } catch (error) {
        if (error.publicMessage && !officialError) throw error;
        throw accountError(502, unavailableMessage(officialError, error));
      }
    }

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

    // If the profile HTML omits private-page counters, query MAL's own public
    // v2 user endpoint with the site's registered client ID. No user token is used.
    if (clientId && (!profile.avatar || profile.minutesWatched === null)) {
      try {
        const response = await read(
          `${MAL_API_ORIGIN}/users/${encodeURIComponent(username)}?fields=picture,anime_statistics`,
          "application/json",
          { "X-MAL-CLIENT-ID": clientId },
          "mal-api",
        );
        const candidate = parseMalApiProfile(JSON.parse(response.body));
        profile = {
          avatar: profile.avatar || candidate.avatar,
          episodesWatched: profile.episodesWatched ?? candidate.episodesWatched,
          minutesWatched: profile.minutesWatched ?? candidate.minutesWatched,
          meanScore: profile.meanScore ?? candidate.meanScore,
        };
      } catch { /* The official API is an optional enhancement; keep the readable list. */ }
    }

    // MAL's public XML endpoint is a final stats fallback for accounts whose
    // HTML profile and official API response omit aggregate counters.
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
    const estimatedMinutes = estimateMalWatchMinutes(entries);
    const minutesWatchedEstimated = profile.minutesWatched === null && estimatedMinutes !== null;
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
            minutesWatched: profile.minutesWatched ?? estimatedMinutes,
            minutesWatchedEstimated,
            meanScore: profile.meanScore ?? fallbackMean,
          },
        },
      },
      entries,
    };
  };
}
