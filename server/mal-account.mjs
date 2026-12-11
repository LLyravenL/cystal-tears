// Read-only MyAnimeList username accounts. MAL's public list page uses this JSON
// endpoint itself; no password, OAuth token, or official API client id is needed.
import { createUpstreamCache } from "./upstream-cache.mjs";

const MAL_ORIGIN = "https://myanimelist.net";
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
  const image = typeof row.anime_image_path === "string" && row.anime_image_path.startsWith("https://") ? row.anime_image_path : "";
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

function malAvatarUrl(raw) {
  const candidate = String(raw || "")
    .replace(/&amp;/gi, "&")
    .replace(/&#0*38;/gi, "&")
    .replace(/\\u002f/gi, "/")
    .replace(/\\+\//g, "/")
    .trim();
  const normalized = candidate.startsWith("//") ? `https:${candidate}` : candidate;
  try {
    const url = new URL(normalized);
    const host = url.hostname.toLowerCase();
    if (host !== "cdn.myanimelist.net" && host !== "myanimelist.cdn-dena.com") return "";
    if (!url.pathname.toLowerCase().includes("/userimages/")) return "";
    url.protocol = "https:";
    return url.href;
  } catch {
    return "";
  }
}

function profileAvatar(source) {
  // MAL has served profile pictures from both CDN hostnames and several path shapes.
  // Prefer the public profile's Open Graph image, then inspect image/lazy-load
  // attributes and the full markup as compatibility fallbacks.
  const candidates = [];
  const metaTags = source.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of metaTags) {
    const attrs = new Map();
    for (const attr of tag.matchAll(/([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      attrs.set(attr[1].toLowerCase(), attr[2] ?? attr[3] ?? attr[4] ?? "");
    }
    const property = (attrs.get("property") || attrs.get("name") || "").toLowerCase();
    if (!["og:image", "og:image:url", "og:image:secure_url"].includes(property)) continue;
    const url = malAvatarUrl(attrs.get("content"));
    if (url) candidates.push({ url, score: 30 });
  }

  const imageTags = source.match(/<img\b[^>]*>/gi) || [];
  for (const tag of imageTags) {
    const tagIndex = source.indexOf(tag);
    const contextStart = Math.max(0, tagIndex - 280);
    const context = `${source.slice(contextStart, contextStart + 280)} ${tag}`;
    const userImageBlock = /user-image|user-profile|profile-avatar|user-avatar/i.test(context);
    const attrs = tag.matchAll(/([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g);
    for (const attr of attrs) {
      const name = attr[1].toLowerCase();
      if (!["src", "data-src", "data-original", "data-lazy-src", "srcset", "data-srcset"].includes(name)) continue;
      const value = attr[2] ?? attr[3] ?? attr[4] ?? "";
      for (const part of value.split(",")) {
        const url = malAvatarUrl(part.trim().split(/\s+/)[0]);
        if (url) candidates.push({ url, score: (userImageBlock ? 10 : 0) + (name.startsWith("data-") ? 1 : 0) });
      }
    }
  }

  const normalizedSource = source.replace(/\\u002f/gi, "/").replace(/\\+\//g, "/").replace(/&amp;/gi, "&");
  const urls = normalizedSource.match(/(?:https?:)?\/\/(?:cdn\.myanimelist\.net|myanimelist\.cdn-dena\.com)\/[^\s"'<>]+/gi) || [];
  for (const raw of urls) {
    const url = malAvatarUrl(raw.replace(/[),;]+$/, ""));
    if (url && !candidates.some((candidate) => candidate.url === url)) candidates.push({ url, score: 0 });
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.url || "";
}

export function parseJikanAvatar(body) {
  try {
    const payload = JSON.parse(String(body || ""));
    return malAvatarUrl(
      payload?.data?.images?.jpg?.image_url
      || payload?.data?.images?.webp?.image_url
      || "",
    );
  } catch {
    return "";
  }
}

/** Avatar and aggregate stats are enhancements; list-derived fallbacks remain available. */
export function parseMalProfile(html) {
  const source = String(html || "");
  const avatar = profileAvatar(source);
  const text = htmlText(source);
  const animeStart = text.search(/\bAnime Stats\b/i);
  const animeText = animeStart >= 0 ? text.slice(animeStart, animeStart + 4000) : text;
  const days = profileNumber(animeText, "Days", true);
  return {
    avatar,
    episodesWatched: profileNumber(animeText, "Episodes"),
    minutesWatched: days === null ? null : Math.round(days * 24 * 60),
    meanScore: profileNumber(animeText, "Mean Score", true),
  };
}

export function createMalAccountResolver({ cache = createUpstreamCache() } = {}) {
  async function read(url, accept, extraHeaders = {}) {
    const result = await cache.get({
      upstream: "mal-public",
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
        const avatarDiagnostics = {
          malProfileStatus: null,
          malAvatarFound: false,
          jikanStatus: null,
          jikanAvatarFound: false,
        };
        const failureStatus = (error) => {
          const upstream = /Upstream answered (\d{3})/i.exec(String(error?.message || ""));
          return upstream ? Number(upstream[1]) : Number(error?.status) || "error";
        };
        try {
          const response = await read(
            `${MAL_ORIGIN}/profile/${encodeURIComponent(username)}`,
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            MAL_PROFILE_HEADERS,
          );
          avatarDiagnostics.malProfileStatus = response.status;
          if (response.status === 404 || /<title>\s*404 Not Found/i.test(response.body)) {
            if (!entries.length) throw accountError(404, `No MyAnimeList profile named "${username}".`);
          } else {
            profile = parseMalProfile(response.body);
            avatarDiagnostics.malAvatarFound = Boolean(profile.avatar);
          }
        } catch (error) {
          avatarDiagnostics.malProfileStatus = failureStatus(error);
          if (!entries.length) throw error;
        }

        // MAL may return a challenge or profile HTML without the user image. In that
        // case, ask Jikan only for the public avatar; list imports remain MAL-native.
        if (!profile.avatar) {
          try {
            const result = await cache.get({
              upstream: "jikan-user-avatar",
              url: `https://api.jikan.moe/v4/users/${encodeURIComponent(username)}/full`,
              ttl: 3600,
              staleTtl: 86400,
              limiterOptions: { concurrency: 1, minIntervalMs: 1000 },
              headers: { Accept: "application/json", "User-Agent": "CrystalTears/1.0 (public MAL avatar fallback)" },
            });
            avatarDiagnostics.jikanStatus = result.status;
            profile.avatar = parseJikanAvatar(Buffer.from(result.body).toString("utf8"));
            avatarDiagnostics.jikanAvatarFound = Boolean(profile.avatar);
          } catch (error) {
            avatarDiagnostics.jikanStatus = failureStatus(error);
            /* The avatar is optional; preserve the working MAL list import. */
          }
        }

        const rated = entries.filter((entry) => entry.score > 0);
        const fallbackMean = rated.length ? rated.reduce((sum, entry) => sum + entry.score, 0) / rated.length : null;
        const image = profile.avatar;
        const episodesWatched = profile.episodesWatched ?? entries.reduce((sum, entry) => sum + entry.progress, 0);
        // MAL list rows don't expose aggregate watch time or runtimes. When its profile
        // HTML is unavailable, estimate at 24 minutes per watched episode.
        const estimatedMinutes = Number(episodesWatched) > 0 ? Number(episodesWatched) * 24 : null;
        const minutesWatchedApproximate = profile.minutesWatched == null && estimatedMinutes != null;
        const minutesWatched = profile.minutesWatched ?? estimatedMinutes;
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
                episodesWatched,
                minutesWatched,
                minutesWatchedApproximate,
                meanScore: profile.meanScore ?? fallbackMean,
              },
            },
          },
          entries,
          avatarDiagnostics,
        };
      }
    }
    throw accountError(413, "This MyAnimeList is too large to load safely right now. Please try again later.");
  };
}
