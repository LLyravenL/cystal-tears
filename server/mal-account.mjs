// Read-only MyAnimeList username accounts. Jikan provides the public user/list
// data, with MAL's own public pages retained as a fallback.
import { createUpstreamCache } from "./upstream-cache.mjs";

const MAL_ORIGIN = "https://myanimelist.net";
const JIKAN_API_ORIGIN = "https://api.jikan.moe/v4";
const JIKAN_PAGE_SIZE = 100;
const PAGE_SIZE = 300;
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

/** Decode the row payload MAL embeds in the public anime-list page. */
function decodeHtmlAttribute(value) {
  return String(value || "")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

export function parseMalListPage(content) {
  const source = String(content || "");
  try {
    const payload = JSON.parse(source);
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.data)) return payload.data;
  } catch { /* MAL's public list route normally returns HTML. */ }

  const rows = [];
  const attrs = /\bdata-items\s*=\s*(["'])([\s\S]*?)\1/gi;
  let match;
  while ((match = attrs.exec(source))) {
    try {
      const row = JSON.parse(decodeHtmlAttribute(match[2]));
      if (row && typeof row === "object" && !Array.isArray(row)) rows.push(row);
    } catch { /* Ignore unrelated or malformed row attributes. */ }
  }
  return rows;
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

function malDateToLegacy(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ""));
  return match ? `${match[2]}-${match[3]}-${match[1].slice(-2)}` : "";
}

/** Convert Jikan's public user-anime row variants into the shared account shape. */
export function mapJikanListEntry(item) {
  const node = item?.node || item?.entry || item?.anime || item || {};
  const list = item?.list_status || item?.list || item || {};
  const rawStatus = String(list.status ?? item?.status ?? "").toLowerCase().replace(/[ -]+/g, "_");
  const listStatus = ({
    watching: 1, current: 1, completed: 2, on_hold: 3, paused: 3,
    dropped: 4, plan_to_watch: 6, planning: 6,
  })[rawStatus] || Number(rawStatus);
  const numericStatus = [1, 2, 3, 4, 6].includes(listStatus) ? listStatus : 0;
  if (!numericStatus) return null;
  const airedFrom = node.aired?.from;
  const startDate = node.start_date || (typeof airedFrom === "string" ? airedFrom : airedFrom?.string);
  const season = node.start_season || (node.season ? { year: node.year, season: node.season } : undefined);
  const image = node.main_picture?.large || node.images?.jpg?.large_image_url || node.images?.jpg?.image_url || "";
  const animeStatus = String(node.status || "").toLowerCase();
  return mapMalAccountEntry({
    anime_id: node.mal_id ?? node.id ?? item?.anime_id,
    anime_title: node.title || node.name,
    anime_title_eng: node.title_english || node.title || node.name,
    anime_image_path: image,
    anime_media_type_string: node.type || node.media_type,
    anime_num_episodes: node.episodes ?? node.num_episodes,
    anime_start_date_string: malDateToLegacy(startDate),
    anime_season: season,
    anime_score_val: node.score ?? node.mean,
    anime_airing_status: node.airing === true || /currently_airing/.test(animeStatus) ? 1 : /not_yet_aired/.test(animeStatus) ? 3 : 2,
    status: numericStatus,
    score: list.score,
    num_watched_episodes: list.num_episodes_watched ?? list.num_watched_episodes ?? list.progress,
    is_rewatching: list.is_rewatching,
    updated_at: list.updated_at,
    finish_date_string: malDateToLegacy(list.finish_date),
    genres: node.genres,
    anime_studios: node.studios,
  });
}

/** Read profile image and anime totals from Jikan's public /users/{name}/full response. */
export function parseJikanUserProfile(payload) {
  const data = payload?.data || payload || {};
  const anime = data.statistics?.anime || {};
  const numeric = (value) => {
    if (value == null || value === "") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  };
  const days = numeric(anime.days_watched);
  return {
    avatar: data.images?.webp?.image_url || data.images?.jpg?.image_url || "",
    episodesWatched: numeric(anime.episodes_watched),
    minutesWatched: days === null ? null : Math.round(days * 24 * 60),
    meanScore: numeric(anime.mean_score),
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

function decodeXml(value) {
  return String(value || "").replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (entity, code) => {
    if (code[0] === "#") {
      const numeric = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isFinite(numeric) && numeric > 0 && numeric <= 0x10ffff ? String.fromCodePoint(numeric) : "";
    }
    return ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" })[code.toLowerCase()] || entity;
  });
}

function xmlField(block, name) {
  const match = new RegExp(`<${name}(?:\\s[^>]*)?>\\s*([\\s\\S]*?)\\s*</${name}>`, "i").exec(block);
  return match ? decodeXml(match[1].trim()) : "";
}

function malXmlDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  return match ? `${match[2]}-${match[3]}-${match[1].slice(-2)}` : "";
}

/** Convert MAL's public legacy XML export endpoint into the same entries as the Jikan route. */
export function parseMalAppInfoEntries(xml) {
  const source = String(xml || "");
  const blocks = source.match(/<anime(?:\s[^>]*)?>[\s\S]*?<\/anime>/gi) || [];
  const statusMap = { watching: 1, completed: 2, "on-hold": 3, paused: 3, dropped: 4, "plan to watch": 6, "plan-to-watch": 6 };
  return blocks.map((block) => {
    const rawStatus = xmlField(block, "my_status").trim().toLowerCase();
    const id = Number(xmlField(block, "series_animedb_id"));
    if (!Number.isSafeInteger(id) || id < 1) return null;
    const aired = xmlField(block, "series_start");
    const airing = xmlField(block, "series_status").toLowerCase();
    const status = statusMap[rawStatus] || Number(rawStatus);
    return mapMalAccountEntry({
      anime_id: id,
      anime_title: xmlField(block, "series_title") || xmlField(block, "series_title_english"),
      anime_title_eng: xmlField(block, "series_title_english") || xmlField(block, "series_title"),
      anime_image_path: xmlField(block, "series_image"),
      anime_media_type_string: xmlField(block, "series_type"),
      anime_num_episodes: xmlField(block, "series_episodes"),
      anime_start_date_string: malXmlDate(aired),
      anime_score_val: xmlField(block, "series_score"),
      anime_airing_status: /currently airing/.test(airing) ? 1 : /not yet aired/.test(airing) ? 3 : 2,
      status,
      score: xmlField(block, "my_score"),
      num_watched_episodes: xmlField(block, "my_watched_episodes"),
      is_rewatching: /^(?:1|true)$/i.test(xmlField(block, "my_rewatching")),
      updated_at: xmlField(block, "my_last_updated"),
      finish_date_string: malXmlDate(xmlField(block, "my_finish_date")),
    });
  }).filter(Boolean);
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
      limiterOptions: { concurrency: 1, minIntervalMs: upstream === "jikan-account" ? 1000 : 500 },
      headers: { Accept: accept, "User-Agent": "CrystalTears/1.0 (public MyAnimeList profile reader)", ...extraHeaders },
    });
    return { status: result.status, body: Buffer.from(result.body).toString("utf8") };
  }

  async function readJikanJson(url) {
    const response = await read(url, "application/json", { "User-Agent": "CrystalTears/1.0 (read-only MyAnimeList public profile import)" }, "jikan-account");
    if (response.status === 404) throw accountError(404, "No public profile or anime list was found for that MyAnimeList username.");
    if (response.status !== 200) throw accountError(502, `Jikan returned HTTP ${response.status}.`);
    try { return JSON.parse(response.body); }
    catch { throw accountError(502, "Jikan returned unreadable account data."); }
  }

  async function readJikanList(username) {
    const all = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = `${JIKAN_API_ORIGIN}/users/${encodeURIComponent(username)}/animelist?page=${page}&limit=${JIKAN_PAGE_SIZE}`;
      const payload = await readJikanJson(url);
      if (!Array.isArray(payload?.data)) throw accountError(502, "Jikan returned an unexpected anime list.");
      all.push(...payload.data.map(mapJikanListEntry).filter(Boolean));
      if (!payload.pagination?.has_next_page || payload.data.length < JIKAN_PAGE_SIZE) {
        const unique = new Map();
        for (const entry of all) if (!unique.has(entry.media.id)) unique.set(entry.media.id, entry);
        return [...unique.values()];
      }
    }
    throw accountError(413, "This MyAnimeList is too large to load safely right now. Please try again later.");
  }

  async function readJikanProfile(username) {
    try {
      return parseJikanUserProfile(await readJikanJson(`${JIKAN_API_ORIGIN}/users/${encodeURIComponent(username)}/full`));
    } catch { return { avatar: "", episodesWatched: null, minutesWatched: null, meanScore: null }; }
  }

  async function readListPage(username, offset) {
    // Fetch the same public list page users open in a browser. MAL's former
    // /load.json endpoint now returns HTTP 400 from some server locations.
    const paging = offset > 0 ? `&offset=${offset}` : "";
    const url = `${MAL_ORIGIN}/animelist/${encodeURIComponent(username)}?status=7${paging}`;
    const response = await read(url, "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8", MAL_PROFILE_HEADERS);
    if (response.status === 404) throw accountError(404, `No public MyAnimeList anime list was found for "${username}".`);
    if (response.status < 200 || response.status >= 300) {
      throw accountError(502, `MyAnimeList returned HTTP ${response.status} for the public anime list.`);
    }
    const rows = parseMalListPage(response.body);
    if (!rows.length && offset === 0) {
      let payload;
      try { payload = JSON.parse(response.body); } catch { /* HTML response. */ }
      if (payload?.errors?.some((item) => /invalid request|not found/i.test(item?.message || "")) || /<title>\s*404 Not Found/i.test(response.body))
        throw accountError(404, `No public MyAnimeList anime list was found for "${username}". Check the username and list privacy.`);
      if (!/data-items\s*=/.test(response.body))
        throw accountError(502, "MyAnimeList returned an unreadable anime list. Please try again.");
    }
    return rows;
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

  async function readMalXmlList(username) {
    const response = await read(
      `${MAL_ORIGIN}/malappinfo.php?u=${encodeURIComponent(username)}&type=anime`,
      "application/xml,text/xml;q=0.9,*/*;q=0.8",
      MAL_PROFILE_HEADERS,
    );
    if (response.status === 404) throw accountError(404, `No public MyAnimeList profile was found for "${username}".`);
    if (response.status !== 200) throw accountError(502, `MyAnimeList's XML list endpoint returned HTTP ${response.status}.`);
    if (!/<myanimelist\b/i.test(response.body) || !/<myinfo\b/i.test(response.body))
      throw accountError(502, "MyAnimeList's XML endpoint returned unreadable account data.");
    return parseMalAppInfoEntries(response.body);
  }

  const upstreamCode = (error) => /Upstream answered (\d{3})/i.exec(String(error?.message || ""))?.[1] || "";

  return async function resolveMalAccount(username) {
    if (!validMalUsername(username)) throw accountError(400, "Enter a valid MyAnimeList username.");

    let entries;
    let jikanError = null;
    let profile = { avatar: "", episodesWatched: null, minutesWatched: null, meanScore: null };
    try {
      entries = await readJikanList(username);
      profile = await readJikanProfile(username);
    } catch (error) {
      jikanError = error;
    }

    if (!entries) {
      let malError;
      try {
        entries = await readLegacyMalList(username);
      } catch (error) {
        malError = error;
      }
      if (!entries) {
        try {
          // MAL's older public XML feed can still work when its HTML list page
          // is returning an anti-bot response. Use it as another username-only source.
          entries = await readMalXmlList(username);
        } catch (xmlError) {
          if (malError?.status === 404 && malError.publicMessage) throw malError;
          if (jikanError) {
            const jikanCode = upstreamCode(jikanError) || (jikanError.status ? String(jikanError.status) : "");
            const jikanMessage = `Jikan account lookup failed${jikanCode ? ` (HTTP ${jikanCode})` : ""}`;
            const malMessage = malError?.publicMessage || `MAL fallback failed${upstreamCode(malError) ? ` (HTTP ${upstreamCode(malError)})` : ""}`;
            const xmlMessage = xmlError.publicMessage || `MAL XML list failed${upstreamCode(xmlError) ? ` (HTTP ${upstreamCode(xmlError)})` : ""}`;
            throw accountError(502, `${jikanMessage}. ${malMessage}. ${xmlMessage}.`);
          }
          if (malError?.publicMessage) throw malError;
          if (xmlError.publicMessage) throw xmlError;
          const code = upstreamCode(xmlError) || upstreamCode(malError);
          if (code === "429") throw accountError(502, "MyAnimeList is rate-limiting the app server. Wait a moment and refresh; the site itself may still be online.");
          if (code === "401" || code === "403") throw accountError(502, `MyAnimeList is reachable, but rejected the app server request (HTTP ${code}). This is not proof that MyAnimeList is down.`);
          throw accountError(502, `The app server could not fetch your MyAnimeList list${code ? ` (HTTP ${code})` : ""}. MAL may be online in your browser while its server request is unavailable.`);
        }
      }
    }

    // A public Jikan profile may still be readable even when its user-anime
    // endpoint failed, so use it to enrich an XML/HTML list too.
    if (jikanError && (!profile.avatar || profile.minutesWatched === null)) {
      profile = await readJikanProfile(username);
    }

    // The MAL profile page is a fallback for fields Jikan did not return.
    if (!profile.avatar || profile.minutesWatched === null) {
      try {
        const response = await read(
          `${MAL_ORIGIN}/profile/${encodeURIComponent(username)}`,
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          MAL_PROFILE_HEADERS,
        );
        if (response.status === 404 || /<title>\s*404 Not Found/i.test(response.body)) {
          if (!entries.length) throw accountError(404, `No MyAnimeList profile named "${username}".`);
        } else {
          const htmlProfile = parseMalProfile(response.body);
          profile = {
            avatar: profile.avatar || htmlProfile.avatar,
            episodesWatched: profile.episodesWatched ?? htmlProfile.episodesWatched,
            minutesWatched: profile.minutesWatched ?? htmlProfile.minutesWatched,
            meanScore: profile.meanScore ?? htmlProfile.meanScore,
          };
        }
      } catch (error) {
        if (!entries.length) throw error;
      }
    }

    // MAL's public XML endpoint is a final stats fallback when neither Jikan
    // nor the HTML profile supplies aggregate counters.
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
            minutesWatchedEstimated: false,
            meanScore: profile.meanScore ?? fallbackMean,
          },
        },
      },
      entries,
    };
  };
}
