import { randomBytes, timingSafeEqual } from "node:crypto";
import rateLimit from "express-rate-limit";

const MAL_ORIGIN = "https://myanimelist.net";
const MAL_API = "https://api.myanimelist.net/v2";
const AUTHORIZE_URL = `${MAL_ORIGIN}/v1/oauth2/authorize`;
const TOKEN_URL = `${MAL_ORIGIN}/v1/oauth2/token`;
const MAL_STATUSES = new Set(["CURRENT", "COMPLETED", "PAUSED", "DROPPED", "PLANNING", "REPEATING"]);
const MAL_TO_FORM = {
  watching: "CURRENT",
  completed: "COMPLETED",
  on_hold: "PAUSED",
  dropped: "DROPPED",
  plan_to_watch: "PLANNING",
};
const FORM_TO_MAL = {
  CURRENT: "watching",
  COMPLETED: "completed",
  PAUSED: "on_hold",
  DROPPED: "dropped",
  PLANNING: "plan_to_watch",
  REPEATING: "watching",
};
const MAL_SESSION_KEYS = ["malToken", "malRefreshToken", "malTokenExpiresAt", "malViewer", "malOauth"];
const ANILIST_SESSION_KEYS = ["token", "tokenExpires", "viewer", "importEnabled", "library", "libraryRevision"];
const validId = (value) => Number.isSafeInteger(value) && value > 0 && value <= 10_000_000;
const asInteger = (value, fallback = 0) => {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : fallback;
};
const httpError = (status, message) => Object.assign(new Error(message), { status, publicMessage: message });

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function safeOAuthErrorCode(value) {
  return typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(value) ? value : "";
}

function oauthDiagnostic(step, status, code) {
  const error = new Error("MyAnimeList OAuth request failed.");
  error.oauthFailure = {
    step,
    status: Number.isInteger(status) && status >= 100 && status <= 599 ? status : 0,
    code: safeOAuthErrorCode(code) || "request_failed",
  };
  return error;
}

function copyKeys(source, keys) {
  return Object.fromEntries(keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));
}

function saveSession(req) {
  return new Promise((resolve, reject) => req.session.save((error) => error ? reject(error) : resolve()));
}

function regenerateSession(req) {
  return new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
}

function malReturnTarget(attempt, extra = "") {
  const animeId = Number.isInteger(attempt?.animeId) && attempt.animeId > 0 ? attempt.animeId : 0;
  if (!animeId) return `/?auth=mal${extra ? `&${extra}` : ""}`;
  return `/?anime=${animeId}&openSync=1&syncProvider=mal${extra ? `&${extra}` : ""}`;
}

function userFromMal(payload) {
  const id = Number(payload?.id);
  const name = typeof payload?.name === "string" ? payload.name.trim().slice(0, 100) : "";
  if (!Number.isSafeInteger(id) || id < 1 || !name) {
    throw httpError(502, "MyAnimeList returned an incomplete account profile.");
  }
  const picture = typeof payload.picture === "string" && /^https:\/\//i.test(payload.picture) ? payload.picture : "";
  return {
    id,
    provider: "mal",
    name,
    avatar: { large: picture, medium: picture },
    siteUrl: `${MAL_ORIGIN}/profile/${encodeURIComponent(name)}`,
  };
}

function isoDateParts(value) {
  const match = /^(\\d{4})-(\\d{2})-(\\d{2})/.exec(String(value || ""));
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? { year, month, day }
    : null;
}

function mapMalAccountApiEntry(row) {
  const node = row?.node || {};
  const list = row?.list_status || {};
  const id = Number(node.id);
  if (!Number.isSafeInteger(id) || id < 1) return null;
  const rawStatus = String(list.status || "").toLowerCase();
  const status = list.is_rewatching === true ? "REPEATING" : ({
    watching: "CURRENT", completed: "COMPLETED", on_hold: "PAUSED",
    dropped: "DROPPED", plan_to_watch: "PLANNING",
  })[rawStatus];
  if (!status) return null;
  const started = isoDateParts(node.start_date);
  const completedAt = isoDateParts(list.finish_date);
  const season = String(node.start_season?.season || "").toUpperCase();
  const mean = Number(node.mean);
  const cover = typeof node.main_picture?.large === "string" ? node.main_picture.large : node.main_picture?.medium || "";
  const mediaType = String(node.media_type || "").toUpperCase().replace(/[\\s-]+/g, "_");
  const format = ["TV", "MOVIE", "OVA", "ONA", "SPECIAL", "MUSIC"].includes(mediaType) ? mediaType : "Other";
  const animeStatus = String(node.status || "").toLowerCase();
  return {
    id,
    status,
    score: asInteger(list.score),
    progress: asInteger(list.num_episodes_watched),
    repeat: asInteger(list.num_times_rewatched),
    updatedAt: Date.parse(list.updated_at || "") || 0,
    completedAt,
    media: {
      id,
      idMal: id,
      title: {
        english: String(node.alternative_titles?.en || node.title || "Untitled"),
        romaji: String(node.title || "Untitled"),
        native: String(node.alternative_titles?.ja || node.title || "Untitled"),
      },
      coverImage: { large: cover, medium: cover },
      bannerImage: cover,
      episodes: asInteger(node.num_episodes),
      duration: Number(node.average_episode_duration) > 0 ? Number(node.average_episode_duration) / 60 : null,
      format,
      season: ["WINTER", "SPRING", "SUMMER", "FALL"].includes(season) ? season : started ? ["WINTER", "SPRING", "SUMMER", "FALL"][Math.floor((started.month - 1) / 3)] : null,
      seasonYear: Number(node.start_season?.year) || started?.year || null,
      averageScore: Number.isFinite(mean) && mean > 0 ? mean * 10 : null,
      genres: Array.isArray(node.genres) ? node.genres.map((item) => item?.name).filter(Boolean) : [],
      studios: { nodes: Array.isArray(node.studios) ? node.studios.map((item) => ({ name: item?.name })).filter((item) => item.name) : [] },
      status: animeStatus === "currently_airing" ? "RELEASING" : animeStatus === "not_yet_aired" ? "NOT_YET_RELEASED" : "FINISHED",
    },
  };
}

export function mapMalListEntry(raw, animeId) {
  if (!raw || typeof raw !== "object") return null;
  const rawStatus = String(raw.status || "").toLowerCase();
  const isRewatching = raw.is_rewatching === true || Number(raw.is_rewatching) === 1;
  const status = isRewatching ? "REPEATING" : MAL_TO_FORM[rawStatus];
  if (!status) return null;
  const score = Number(raw.score);
  const updatedAt = typeof raw.updated_at === "string" || typeof raw.updated_at === "number" ? raw.updated_at : null;
  return {
    id: validId(Number(animeId)) ? Number(animeId) : asInteger(raw.anime_id),
    status,
    progress: asInteger(raw.num_episodes_watched ?? raw.num_watched_episodes ?? raw.progress),
    score: Number.isInteger(score) && score >= 0 && score <= 10 ? score : 0,
    repeat: asInteger(raw.num_times_rewatched ?? raw.repeat),
    notes: typeof raw.comments === "string" ? raw.comments : (typeof raw.notes === "string" ? raw.notes : ""),
    updatedAt,
  };
}

async function readJson(response) {
  return response.json().catch(() => ({}));
}

export function installMalSync(app, {
  csrf,
  asyncRoute,
  clientId = process.env.MAL_CLIENT_ID || "",
  clientSecret = process.env.MAL_CLIENT_SECRET || "",
  redirectUri = `${(process.env.PUBLIC_ORIGIN || "http://localhost:5173").replace(/\/$/, "")}/api/mal-auth/callback`,
  publicOrigin = (process.env.PUBLIC_ORIGIN || "http://localhost:5173").replace(/\/$/, ""),
  fetchImpl = fetch,
  rateLimitMiddleware,
  log = (message) => console.warn(message),
}) {
  const configured = Boolean(clientId && redirectUri);
  const limit = rateLimitMiddleware || rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: "draft-7", legacyHeaders: false });

  async function requestToken(fields) {
    const form = new URLSearchParams({ client_id: clientId, ...fields });
    if (clientSecret) form.set("client_secret", clientSecret);
    let response;
    try {
      response = await fetchImpl(TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        body: form.toString(),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (cause) {
      const failure = httpError(502, "MyAnimeList login is temporarily unavailable. Please try again.");
      failure.oauthFailure = { step: "token", status: 0, code: cause?.name === "TimeoutError" ? "timeout" : "network_error" };
      throw failure;
    }
    const data = await readJson(response);
    if (!response.ok || !data.access_token) {
      const failure = httpError(502, "MyAnimeList could not complete sign-in. Check the OAuth app configuration and try again.");
      failure.oauthFailure = {
        step: "token",
        status: response.status,
        code: safeOAuthErrorCode(data.error) || (response.ok ? "missing_access_token" : "provider_error"),
      };
      throw failure;
    }
    return data;
  }

  function applyTokens(req, tokens) {
    req.session.malToken = tokens.access_token;
    if (tokens.refresh_token) req.session.malRefreshToken = tokens.refresh_token;
    req.session.malTokenExpiresAt = Date.now() + Math.max(60, Number(tokens.expires_in) || 2_592_000) * 1000;
  }

  async function accessToken(req, forceRefresh = false) {
    if (!req.session.malToken || !req.session.malViewer) {
      throw httpError(401, "Connect MyAnimeList before editing this list.");
    }
    const expiresAt = Number(req.session.malTokenExpiresAt) || 0;
    if (!forceRefresh && expiresAt > Date.now() + 60_000) return req.session.malToken;
    if (!req.session.malRefreshToken) {
      clearMalSession(req.session);
      throw httpError(401, "Your MyAnimeList session expired. Connect again to continue.");
    }
    let tokens;
    try {
      tokens = await requestToken({ grant_type: "refresh_token", refresh_token: req.session.malRefreshToken });
    } catch (error) {
      const failure = error?.oauthFailure;
      if (failure?.code === "invalid_grant" && [400, 401].includes(failure.status)) {
        clearMalSession(req.session);
        await saveSession(req).catch(() => {});
        throw httpError(401, "Your MyAnimeList session expired. Connect again to continue.");
      }
      // Network outages, rate limits and service errors are not evidence that
      // the refresh token was revoked. Keep it so a retry can recover.
      throw httpError(502, "MyAnimeList is temporarily unavailable. Please try again.");
    }
    applyTokens(req, tokens);
    await saveSession(req);
    return req.session.malToken;
  }

  async function malApi(req, path, options = {}) {
    let token = await accessToken(req);
    const send = async (activeToken) => {
      try {
        return await fetchImpl(`${MAL_API}${path}`, {
          ...options,
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${activeToken}`,
            ...(options.headers || {}),
          },
          signal: AbortSignal.timeout(20_000),
        });
      } catch {
        throw httpError(502, "MyAnimeList is temporarily unavailable. Please try again.");
      }
    };
    let response = await send(token);
    if (response.status === 401 && req.session.malRefreshToken) {
      token = await accessToken(req, true);
      response = await send(token);
    }
    return { response, token };
  }

  async function listStatus(req, id) {
    // MAL reads list status through anime details; /my_list_status is for updates and deletion.
    // Request the extra fields explicitly so editing notes and rewatch counts preserves their values.
    const fields = new URLSearchParams({ fields: "my_list_status{num_times_rewatched,comments}" });
    const { response } = await malApi(req, `/anime/${id}?${fields}`);
    if (response.status === 404) throw httpError(404, "This title was not found on MyAnimeList.");
    if (response.status === 401 || response.status === 403) {
      throw httpError(401, "MyAnimeList declined this session. Connect again and retry.");
    }
    if (response.status === 429) throw httpError(429, "MyAnimeList is rate limiting requests. Please wait and retry.");
    if (!response.ok) throw httpError(502, "Could not load this title from MyAnimeList.");
    const data = await readJson(response);
    if (!data || typeof data !== "object" || Array.isArray(data) || Number(data.id) !== id) {
      throw httpError(502, "MyAnimeList returned an invalid title. Please try again.");
    }
    if (data.my_list_status == null) return null;
    const entry = mapMalListEntry(data.my_list_status, id);
    if (!entry) throw httpError(502, "MyAnimeList returned an invalid list entry. Please try again.");
    return entry;
  }

  async function currentSession(req, token, userId) {
    try {
      await new Promise((resolve, reject) => req.session.reload((error) => error ? reject(error) : resolve()));
    } catch {
      return false;
    }
    return req.session.siteAccess === true &&
      req.session.malToken === token &&
      Number(req.session.malViewer?.id) === Number(userId) &&
      Number(req.session.malTokenExpiresAt) > Date.now();
  }

  app.get("/api/mal-auth/me", (req, res) => {
    req.session.csrf ||= randomBytes(24).toString("hex");
    if (req.session.malTokenExpiresAt && Date.now() > req.session.malTokenExpiresAt && !req.session.malRefreshToken) {
      clearMalSession(req.session);
    }
    res.json({
      user: req.session.malViewer || null,
      configured,
      redirectUri,
      csrf: req.session.csrf,
    });
  });

  // When a visitor already has a MAL OAuth session, use their authorized
  // account token for a reliable read-only import instead of anonymous pages.
  app.get("/api/mal-auth/account", limit, asyncRoute(async (req, res) => {
    const username = typeof req.query.username === "string" ? req.query.username.trim() : "";
    if (!/^[a-z0-9_-]{1,64}$/i.test(username)) return res.status(400).json({ error: "Enter a valid MyAnimeList username." });
    const viewer = req.session.malViewer;
    if (!req.session.malToken || !viewer) return res.status(401).json({ error: "Connect MyAnimeList with OAuth to import this account." });
    if (String(viewer.name || "").toLowerCase() !== username.toLowerCase())
      return res.status(409).json({ error: "The connected MyAnimeList OAuth account does not match this username." });

    const checkResponse = (response, label) => {
      if (response.status === 404) throw httpError(404, `MyAnimeList ${label} was not found.`);
      if (response.status === 401 || response.status === 403) throw httpError(401, "MyAnimeList declined this session. Connect again and retry.");
      if (response.status === 429) throw httpError(429, "MyAnimeList is rate limiting requests. Please wait and retry.");
      if (!response.ok) throw httpError(502, `Could not load the MyAnimeList ${label} (HTTP ${response.status}).`);
    };

    const { response: profileResponse } = await malApi(req, "/users/@me?fields=picture,anime_statistics");
    checkResponse(profileResponse, "profile");
    const profile = await readJson(profileResponse);
    const profileData = profile?.data || profile;
    const stats = profileData?.anime_statistics || {};

    let next = "/users/@me/animelist?" + new URLSearchParams({
      fields: "list_status,alternative_titles,main_picture,media_type,num_episodes,average_episode_duration,start_date,start_season,mean,genres,studios,status",
      limit: "1000",
    });
    const seen = new Set();
    const entriesById = new Map();
    for (let page = 0; page < 50 && next; page++) {
      if (seen.has(next)) throw httpError(502, "MyAnimeList returned a repeated list page.");
      seen.add(next);
      const { response } = await malApi(req, next);
      checkResponse(response, "anime list");
      const payload = await readJson(response);
      if (!Array.isArray(payload?.data)) throw httpError(502, "MyAnimeList returned an invalid anime list.");
      for (const row of payload.data) {
        const entry = mapMalAccountApiEntry(row);
        if (entry && !entriesById.has(entry.id)) entriesById.set(entry.id, entry);
      }
      const suppliedNext = payload.paging?.next;
      if (!suppliedNext) {
        next = "";
        break;
      }
      let parsed;
      try { parsed = new URL(suppliedNext, MAL_API); }
      catch { throw httpError(502, "MyAnimeList returned an invalid list page link."); }
      if (parsed.origin !== new URL(MAL_API).origin || parsed.pathname !== "/v2/users/@me/animelist")
        throw httpError(502, "MyAnimeList returned an unsafe list page link.");
      next = parsed.pathname.replace(/^\/v2/, "") + parsed.search;
      if (page === 49) throw httpError(413, "This MyAnimeList is too large to load safely right now.");
    }

    const entries = [...entriesById.values()];
    const numeric = (value) => value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);
    const days = numeric(stats.num_days_watched ?? stats.num_days);
    const episodes = numeric(stats.num_episodes);
    const meanScore = numeric(stats.mean_score);
    const name = String(profileData?.name || viewer.name);
    const picture = typeof profileData?.picture === "string" ? profileData.picture : viewer.avatar?.large || "";
    res.json({
      user: {
        id: Number(profileData?.id) || Number(viewer.id),
        provider: "mal",
        name,
        avatar: { large: picture, medium: picture },
        bannerImage: "",
        siteUrl: `${MAL_ORIGIN}/profile/${encodeURIComponent(name)}`,
        statistics: {
          anime: {
            count: entries.length,
            episodesWatched: episodes ?? entries.reduce((sum, entry) => sum + entry.progress, 0),
            minutesWatched: days === null ? null : Math.round(days * 24 * 60),
            minutesWatchedEstimated: false,
            meanScore,
          },
        },
      },
      entries,
    });
  }));

  app.get("/api/mal-auth/login", (req, res) => {
    if (!configured) return res.status(503).json({ error: "MyAnimeList OAuth is not configured. Add MAL_CLIENT_ID and register the callback URL." });
    const requestedId = typeof req.query.animeId === "string" ? req.query.animeId : "";
    const animeId = /^\d{1,8}$/.test(requestedId) && Number(requestedId) <= 10_000_000 ? Number(requestedId) : 0;
    const state = randomBytes(32).toString("hex");
    // MAL currently accepts the PKCE plain challenge method. The verifier is random, one-use,
    // bound to this server session, and never exposed in the browser URL.
    const verifier = randomBytes(48).toString("base64url");
    req.session.malOauth = { state, verifier, created: Date.now(), animeId };
    req.session.save((error) => {
      if (error) return res.status(500).send("Could not begin MyAnimeList login.");
      const url = new URL(AUTHORIZE_URL);
      url.search = new URLSearchParams({
        response_type: "code",
        client_id: clientId,
        redirect_uri: redirectUri,
        code_challenge: verifier,
        code_challenge_method: "plain",
        state,
      }).toString();
      res.redirect(url.href);
    });
  });

  app.get("/api/mal-auth/callback", asyncRoute(async (req, res) => {
    const attempt = req.session.malOauth;
    delete req.session.malOauth;
    if (
      !attempt ||
      Date.now() - attempt.created > 600_000 ||
      !safeEqual(String(req.query.state || ""), attempt.state)
    ) return res.status(400).send("Invalid or expired MyAnimeList login attempt. Return to the title and try again.");

    if (req.query.error || typeof req.query.code !== "string") {
      return res.redirect(publicOrigin + malReturnTarget(attempt, "malAuth=cancelled"));
    }

    let tokens;
    let viewer;
    let failureStep = "token";
    try {
      tokens = await requestToken({
        grant_type: "authorization_code",
        code: req.query.code,
        code_verifier: attempt.verifier,
        redirect_uri: redirectUri,
      });
      failureStep = "profile";
      let profileResponse;
      try {
        profileResponse = await fetchImpl(`${MAL_API}/users/@me?fields=id,name,picture`, {
          headers: { Accept: "application/json", Authorization: `Bearer ${tokens.access_token}` },
          signal: AbortSignal.timeout(20_000),
        });
      } catch (cause) {
        throw oauthDiagnostic("profile", 0, cause?.name === "TimeoutError" ? "timeout" : "network_error");
      }
      const profile = await readJson(profileResponse);
      if (!profileResponse.ok) {
        throw oauthDiagnostic("profile", profileResponse.status, safeOAuthErrorCode(profile.error) || "provider_error");
      }
      try {
        viewer = userFromMal(profile);
      } catch {
        throw oauthDiagnostic("profile", profileResponse.status, "invalid_profile");
      }
    } catch (error) {
      const details = error?.oauthFailure || { step: failureStep, status: 0, code: "internal_error" };
      const step = details.step === "profile" ? "profile" : "token";
      const status = Number.isInteger(details.status) ? details.status : 0;
      const code = safeOAuthErrorCode(details.code) || "request_failed";
      const statusText = status ? `HTTP ${status}` : "no HTTP response";
      try { log(`MAL OAuth ${step} failed (${statusText}; ${code}).`); } catch {}
      return res.redirect(publicOrigin + malReturnTarget(attempt, `malAuth=failed&malAuthStep=${step}`));
    }

    const enteredSite = req.session.siteAccess;
    const anilistState = copyKeys(req.session, ANILIST_SESSION_KEYS);
    await regenerateSession(req);
    if (enteredSite !== undefined) req.session.siteAccess = enteredSite;
    Object.assign(req.session, anilistState);
    req.session.csrf = randomBytes(24).toString("hex");
    req.session.malViewer = viewer;
    applyTokens(req, tokens);
    await saveSession(req);
    res.redirect(publicOrigin + malReturnTarget(attempt));
  }));

  app.post("/api/mal-auth/logout", csrf, (req, res) => {
    clearMalSession(req.session);
    res.json({ ok: true });
  });

  app.get("/api/mal/list-entry/:id", limit, asyncRoute(async (req, res) => {
    const id = Number(req.params.id);
    if (!validId(id)) return res.status(400).json({ error: "Invalid MyAnimeList anime ID." });
    const userId = req.session.malViewer?.id;
    const episodes = Number(req.query.episodes);
    const safeEpisodes = Number.isSafeInteger(episodes) && episodes > 0 && episodes <= 100_000 ? episodes : 0;
    const entry = await listStatus(req, id);
    const token = req.session.malToken;
    if (!await currentSession(req, token, userId)) return res.status(401).json({ error: "MyAnimeList session changed. Connect again." });
    res.json({ entry, episodes: safeEpisodes, mediaId: id });
  }));

  app.put("/api/mal/list-entry/:id", limit, csrf, asyncRoute(async (req, res) => {
    const id = Number(req.params.id);
    const body = req.body || {};
    const patch = body.changes;
    if (!validId(id) || body.confirmed !== true || !patch || Array.isArray(patch) || typeof patch !== "object" ||
      Object.keys(body).some((key) => !["confirmed", "changes", "expectedUpdatedAt"].includes(key))) {
      return res.status(400).json({ error: "Review the MyAnimeList update and explicitly confirm before saving." });
    }
    const keys = Object.keys(patch);
    if (!keys.length || keys.some((key) => !["status", "progress", "score", "repeat", "notes"].includes(key))) {
      return res.status(400).json({ error: "Choose supported MyAnimeList fields to update." });
    }
    if (
      ("status" in patch && !MAL_STATUSES.has(patch.status)) ||
      ("progress" in patch && (!Number.isInteger(patch.progress) || patch.progress < 0 || patch.progress > 100_000)) ||
      ("score" in patch && (!Number.isInteger(patch.score) || patch.score < 0 || patch.score > 10)) ||
      ("repeat" in patch && (!Number.isInteger(patch.repeat) || patch.repeat < 0 || patch.repeat > 10_000)) ||
      ("notes" in patch && (typeof patch.notes !== "string" || patch.notes.length > 10_000))
    ) return res.status(400).json({ error: "Check status, episode count, whole-number 0–10 score, rewatch count and notes (maximum 10,000 characters)." });

    const userId = req.session.malViewer?.id;
    const currentEntry = await listStatus(req, id);
    const token = req.session.malToken;
    if (body.expectedUpdatedAt !== undefined && body.expectedUpdatedAt !== (currentEntry?.updatedAt ?? null)) {
      return res.status(409).json({ error: "Your MyAnimeList entry changed. Reload it before reviewing again." });
    }
    if (!await currentSession(req, token, userId)) return res.status(401).json({ error: "MyAnimeList session changed or expired. Connect again before saving." });

    const form = new URLSearchParams();
    for (const key of keys) {
      if (key === "status") {
        form.set("status", FORM_TO_MAL[patch.status]);
        form.set("is_rewatching", patch.status === "REPEATING" ? "true" : "false");
      } else if (key === "progress") {
        form.set("num_watched_episodes", String(patch.progress));
      } else if (key === "score") {
        form.set("score", String(patch.score));
      } else if (key === "repeat") {
        form.set("num_times_rewatched", String(patch.repeat));
      } else if (key === "notes") {
        form.set("comments", patch.notes);
      }
    }

    const { response } = await malApi(req, `/anime/${id}/my_list_status`, {
      method: "PUT",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    if (response.status === 401 || response.status === 403) throw httpError(401, "MyAnimeList declined the update. Connect again and retry.");
    if (response.status === 429) throw httpError(429, "MyAnimeList is rate limiting updates. Please wait and retry.");
    if (!response.ok) throw httpError(502, "MyAnimeList could not save this entry. Check the values and try again.");
    const data = await readJson(response);
    let saved = mapMalListEntry(data, id);
    if (!saved?.updatedAt) saved = await listStatus(req, id);
    res.json({ entry: saved, ok: true });
  }));

  app.delete("/api/mal/list-entry/:id", limit, csrf, asyncRoute(async (req, res) => {
    const id = Number(req.params.id);
    const body = req.body || {};
    if (!validId(id) || body.confirmed !== true ||
      Object.keys(body).some((key) => !["confirmed", "expectedUpdatedAt"].includes(key))) {
      return res.status(400).json({ error: "Confirm removal from MyAnimeList before deleting this entry." });
    }
    const userId = req.session.malViewer?.id;
    const entry = await listStatus(req, id);
    if (!entry) return res.json({ ok: true, deleted: false });
    if (body.expectedUpdatedAt !== undefined && body.expectedUpdatedAt !== (entry.updatedAt ?? null)) {
      return res.status(409).json({ error: "Your MyAnimeList entry changed. Reload it before removing it." });
    }
    const token = req.session.malToken;
    if (!await currentSession(req, token, userId)) return res.status(401).json({ error: "MyAnimeList session changed or expired. Connect again before removing this entry." });

    const { response } = await malApi(req, `/anime/${id}/my_list_status`, { method: "DELETE" });
    if (response.status === 401 || response.status === 403) throw httpError(401, "MyAnimeList declined the removal. Connect again and retry.");
    if (response.status === 429) throw httpError(429, "MyAnimeList is rate limiting updates. Please wait and retry.");
    if (!response.ok) throw httpError(502, "MyAnimeList could not remove this entry. Please retry.");
    res.json({ ok: true, deleted: true });
  }));
}

function clearMalSession(session) {
  for (const key of MAL_SESSION_KEYS) delete session[key];
}
