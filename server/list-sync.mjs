// Real, write-capable list sync for AniList and MyAnimeList.
//
// This is deliberately separate from the username-only, read-only profile
// connection in src/Community.jsx. Both providers use OAuth: tokens stay in the
// server-side session, the browser only ever sees a CSRF token and the public
// account name, and nothing about a list entry is kept in localStorage.
import rateLimit from "express-rate-limit";
import { randomBytes } from "node:crypto";

const MAL_API = "https://api.myanimelist.net/v2";
const MAL_AUTHORIZE = "https://myanimelist.net/v1/oauth2/authorize";
const MAL_TOKEN = "https://myanimelist.net/v1/oauth2/token";
const MAL_FIELDS =
  "num_episodes,my_list_status{status,score,num_episodes_watched,is_rewatching,num_times_rewatched,comments,updated_at}";

const STATUSES = new Set([
  "CURRENT",
  "PAUSED",
  "COMPLETED",
  "PLANNING",
  "DROPPED",
  "REPEATING",
]);
const MAL_TO_STATUS = {
  watching: "CURRENT",
  completed: "COMPLETED",
  on_hold: "PAUSED",
  dropped: "DROPPED",
  plan_to_watch: "PLANNING",
};
const STATUS_TO_MAL = {
  CURRENT: "watching",
  PAUSED: "on_hold",
  COMPLETED: "completed",
  PLANNING: "plan_to_watch",
  DROPPED: "dropped",
  REPEATING: "watching",
};
const FORM_KEYS = ["status", "progress", "score", "repeat", "notes"];
const MEDIA_QUERY =
  "query($id:Int){Media(id:$id,type:ANIME){id idMal isAdult episodes mediaListEntry{id status progress score(format:POINT_10_DECIMAL) repeat notes updatedAt}}}";
const SAVE_MUTATION =
  "mutation($mediaId:Int!,$status:MediaListStatus,$progress:Int,$scoreRaw:Int,$repeat:Int,$notes:String){SaveMediaListEntry(mediaId:$mediaId,status:$status,progress:$progress,scoreRaw:$scoreRaw,repeat:$repeat,notes:$notes){id status progress score(format:POINT_10_DECIMAL) repeat notes updatedAt}}";

const validId = (value) =>
  Number.isInteger(value) && value > 0 && value <= 1000000;
const accountError = (status, message) =>
  Object.assign(new Error(message), { status, publicMessage: message });
const malConfigured = () => !!process.env.MAL_CLIENT_ID;

function malCredentials() {
  const clientId = process.env.MAL_CLIENT_ID;
  if (!clientId) return null;
  const clientSecret = process.env.MAL_CLIENT_SECRET || "";
  return { clientId, clientSecret };
}

function reloadSession(session) {
  return new Promise((resolve, reject) =>
    session.reload((error) =>
      error
        ? reject(accountError(401, "Session expired. Enter the site again."))
        : resolve(),
    ),
  );
}

function saveSession(session) {
  return new Promise((resolve, reject) =>
    session.save((error) =>
      error
        ? reject(accountError(500, "Could not save this connection. Try again."))
        : resolve(),
    ),
  );
}

function regenerateSession(session) {
  return new Promise((resolve, reject) =>
    session.regenerate((error) =>
      error
        ? reject(accountError(500, "Could not start a secure session. Try again."))
        : resolve(),
    ),
  );
}

// Snapshot the fields that must survive an OAuth session rotation. The library
// cache and in-flight OAuth state are intentionally not carried over.
export function snapshotSession(req) {
  const s = req.session || {};
  return {
    siteAccess: s.siteAccess,
    token: s.token,
    tokenExpires: s.tokenExpires,
    viewer: s.viewer,
    importEnabled: s.importEnabled,
    malConnection: s.malConnection,
  };
}

export function applySessionSnapshot(req, snapshot) {
  for (const [key, value] of Object.entries(snapshot || {})) {
    if (value === undefined) delete req.session[key];
    else req.session[key] = value;
  }
}

export { regenerateSession, saveSession };

export function authPopupRedirect(res, provider, status) {
  res.redirect(
    `/sync-connected.html?provider=${encodeURIComponent(provider)}&status=${encodeURIComponent(status)}`,
  );
}

function anilistAuth(req) {
  const s = req.session;
  if (
    !s?.token ||
    !s?.viewer?.id ||
    !Number.isFinite(s.tokenExpires) ||
    Date.now() > s.tokenExpires
  )
    return null;
  return {
    token: s.token,
    user: s.viewer.id,
    name: typeof s.viewer.name === "string" ? s.viewer.name : "AniList user",
  };
}

function malAuth(req) {
  const connection = req.session?.malConnection;
  if (
    !connection?.accessToken ||
    !connection?.refreshToken ||
    !connection?.user?.name
  )
    return null;
  return connection;
}

export function syncConnections(req) {
  const anilist = anilistAuth(req);
  const mal = malAuth(req);
  return {
    anilist: anilist ? { id: anilist.user, name: anilist.name } : null,
    mal: mal
      ? {
          id: mal.user?.id ?? null,
          name: mal.user?.name || "MyAnimeList user",
        }
      : null,
  };
}

async function anilistSessionStill(req, expected) {
  await reloadSession(req.session);
  return (
    req.session.siteAccess === true &&
    req.session.token === expected.token &&
    req.session.viewer?.id === expected.user &&
    Number.isFinite(req.session.tokenExpires) &&
    Date.now() < req.session.tokenExpires
  );
}

async function malSessionStill(req, expected) {
  await reloadSession(req.session);
  const current = req.session.malConnection;
  return (
    req.session.siteAccess === true &&
    !!current?.refreshToken &&
    current.user?.name === expected.user?.name
  );
}

async function malTokenRequest(params) {
  const response = await fetch(MAL_TOKEN, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams(params).toString(),
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) {
    const message =
      response.status === 401
        ? "MyAnimeList declined this connection. Connect it again."
        : "MyAnimeList sign-in is temporarily unavailable. Please try again.";
    throw accountError(response.status === 401 ? 401 : 502, message);
  }
  return data;
}

// One refresh per session at a time: MAL revokes the previous access token
// whenever a new one is issued, so parallel refreshes must not fight.
// Set once by installListSync; kept out of the request body and browser code.
let anilistRequest = null;
const refreshJobs = new Map();

async function refreshMal(req, force) {
  const key = req.sessionID;
  const existing = refreshJobs.get(key);
  if (existing) {
    await existing;
    await reloadSession(req.session);
    const connection = malAuth(req);
    if (!connection)
      throw accountError(401, "Connect MyAnimeList again to continue.");
    return connection.accessToken;
  }
  const job = (async () => {
    await reloadSession(req.session);
    const connection = req.session.malConnection;
    if (
      req.session.siteAccess !== true ||
      !connection?.refreshToken ||
      !connection?.user?.name
    )
      throw accountError(401, "Connect MyAnimeList again to continue.");
    if (!force && Date.now() < connection.expiresAt - 60000)
      return connection.accessToken;
    const credentials = malCredentials();
    if (!credentials)
      throw accountError(503, "MyAnimeList OAuth is not configured on the server.");
    const data = await malTokenRequest({
      client_id: credentials.clientId,
      ...(credentials.clientSecret
        ? { client_secret: credentials.clientSecret }
        : {}),
      grant_type: "refresh_token",
      refresh_token: connection.refreshToken,
    });
    req.session.malConnection = {
      ...connection,
      accessToken: data.access_token,
      refreshToken: data.refresh_token || connection.refreshToken,
      expiresAt:
        Date.now() + Math.max(60, Number(data.expires_in) || 3600) * 1000,
    };
    await saveSession(req.session);
    return req.session.malConnection.accessToken;
  })();
  refreshJobs.set(key, job);
  try {
    return await job;
  } finally {
    if (refreshJobs.get(key) === job) refreshJobs.delete(key);
  }
}

async function getMalAccessToken(req, force = false) {
  const connection = malAuth(req);
  if (!connection)
    throw accountError(401, "Connect MyAnimeList to sync this entry.");
  if (!force && Date.now() < connection.expiresAt - 60000)
    return connection.accessToken;
  const token = await refreshMal(req, force);
  if (token) return token;
  await reloadSession(req.session);
  const updated = malAuth(req);
  if (!updated)
    throw accountError(401, "Connect MyAnimeList again to continue.");
  return updated.accessToken;
}

async function malFetch(token, path, { method = "GET", body } = {}) {
  const headers = {
    Accept: "application/json",
    Authorization: `Bearer ${token}`,
  };
  if (body) headers["Content-Type"] = "application/x-www-form-urlencoded";
  return fetch(MAL_API + path, {
    method,
    headers,
    body: body ? new URLSearchParams(body).toString() : undefined,
    signal: AbortSignal.timeout(20000),
  });
}

async function malApi(req, path, options = {}) {
  let token = await getMalAccessToken(req);
  let response = await malFetch(token, path, options);
  if (response.status === 401) {
    token = await getMalAccessToken(req, true);
    response = await malFetch(token, path, options);
  }
  if (response.status === 401) {
    // A second 401 means the refresh token is no longer usable. Forget it so the
    // UI asks for a new connection instead of retrying forever.
    await reloadSession(req.session);
    if (req.session.siteAccess === true) {
      delete req.session.malConnection;
      await saveSession(req.session).catch(() => {});
    }
    throw accountError(
      401,
      "MyAnimeList needs to be connected again. Reconnect and retry.",
    );
  }
  if (response.status === 429)
    throw accountError(
      429,
      "MyAnimeList is busy right now. Please try again in a moment.",
    );
  if (response.status === 404)
    throw accountError(404, "That anime was not found on MyAnimeList.");
  if (!response.ok)
    throw accountError(
      502,
      "MyAnimeList is temporarily unavailable. Please try again shortly.",
    );
  if (response.status === 204) return {};
  return response.json().catch(() => ({}));
}

function normalizeAniListEntry(entry) {
  if (!entry || !STATUSES.has(entry.status)) return null;
  const number = (value) =>
    Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
  return {
    status: entry.status,
    progress: Math.trunc(number(entry.progress)),
    score: Math.max(0, Math.min(10, number(entry.score))),
    repeat: Math.trunc(number(entry.repeat)),
    notes: typeof entry.notes === "string" ? entry.notes : "",
    updatedAt: entry.updatedAt ?? null,
  };
}

function normalizeMalEntry(status) {
  if (!status || typeof status !== "object") return null;
  const raw = MAL_TO_STATUS[String(status.status || "")];
  if (!raw) return null;
  const rewatching =
    status.is_rewatching === true || Number(status.is_rewatching) === 1;
  const number = (value) =>
    Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
  const progress =
    status.num_episodes_watched ?? status.num_watched_episodes ?? 0;
  return {
    status: rewatching && raw === "CURRENT" ? "REPEATING" : raw,
    progress: Math.trunc(number(progress)),
    score: Math.max(0, Math.min(10, Math.trunc(number(status.score)))),
    repeat: Math.trunc(number(status.num_times_rewatched)),
    notes: typeof status.comments === "string" ? status.comments : "",
    updatedAt: status.updated_at ?? null,
  };
}

function validateForm(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw accountError(400, "Enter the list details before saving.");
  const keys = Object.keys(value);
  if (
    keys.length !== FORM_KEYS.length ||
    keys.some((key) => !FORM_KEYS.includes(key)) ||
    FORM_KEYS.some((key) => !(key in value))
  )
    throw accountError(400, "Choose only the supported list fields.");
  const { status, progress, score, repeat, notes } = value;
  if (!STATUSES.has(status))
    throw accountError(400, "Choose a valid list status.");
  if (
    !Number.isInteger(progress) ||
    progress < 0 ||
    progress > 100000 ||
    typeof score !== "number" ||
    !Number.isFinite(score) ||
    score < 0 ||
    score > 10 ||
    Math.abs(score * 10 - Math.round(score * 10)) > 1e-7 ||
    !Number.isInteger(repeat) ||
    repeat < 0 ||
    repeat > 10000 ||
    typeof notes !== "string" ||
    notes.length > 10000
  )
    throw accountError(
      400,
      "Check episodes, a 0–10 score with at most one decimal, rewatches and notes (maximum 10,000 characters).",
    );
  return { status, progress, score, repeat, notes };
}

async function readAniList(req, id) {
  const auth = anilistAuth(req);
  if (!auth)
    throw accountError(401, "Sign in with AniList to sync this entry.");
  const { Media } = await anilistRequest(MEDIA_QUERY, { id }, auth.token);
  if (!(await anilistSessionStill(req, auth)))
    throw accountError(401, "Session changed. Sign in with AniList again.");
  if (!Media || Media.isAdult)
    throw accountError(400, "This anime cannot be synced here.");
  return {
    entry: normalizeAniListEntry(Media.mediaListEntry),
    episodes:
      Number.isFinite(Number(Media.episodes)) && Number(Media.episodes) > 0
        ? Number(Media.episodes)
        : null,
    idMal: Number.isInteger(Media.idMal) ? Media.idMal : null,
  };
}

async function writeAniList(req, id, form, expectedUpdatedAt) {
  const current = await readAniList(req, id);
  if (current.episodes && form.progress > current.episodes)
    throw accountError(
      400,
      `Progress must not exceed ${current.episodes} episodes.`,
    );
  if (
    expectedUpdatedAt !== undefined &&
    expectedUpdatedAt !== (current.entry?.updatedAt ?? null)
  )
    throw accountError(
      409,
      "Your AniList entry changed. Refresh it before saving again.",
    );
  const auth = anilistAuth(req);
  if (!auth || !(await anilistSessionStill(req, auth)))
    throw accountError(401, "Session changed. Sign in with AniList again.");
  const data = await anilistRequest(
    SAVE_MUTATION,
    {
      mediaId: id,
      status: form.status,
      progress: form.progress,
      scoreRaw: Math.round(form.score * 10),
      repeat: form.repeat,
      notes: form.notes,
    },
    auth.token,
  );
  const saved = normalizeAniListEntry(data?.SaveMediaListEntry);
  if (!saved)
    throw accountError(502, "AniList did not return the saved entry. Try again.");
  return { ...current, entry: saved };
}

async function readMal(req, id) {
  const before = malAuth(req);
  if (!before)
    throw accountError(401, "Connect MyAnimeList to sync this entry.");
  const payload = await malApi(
    req,
    `/anime/${id}?fields=${encodeURIComponent(MAL_FIELDS)}`,
  );
  if (!(await malSessionStill(req, before)))
    throw accountError(401, "Session changed. Connect MyAnimeList again.");
  const episodes = Number(payload.num_episodes);
  return {
    entry: normalizeMalEntry(payload.my_list_status),
    episodes: Number.isFinite(episodes) && episodes > 0 ? episodes : null,
    idMal: id,
  };
}

async function writeMal(req, id, form, expectedUpdatedAt) {
  const before = malAuth(req);
  if (!before)
    throw accountError(401, "Connect MyAnimeList to sync this entry.");
  const current = await readMal(req, id);
  if (current.episodes && form.progress > current.episodes)
    throw accountError(
      400,
      `Progress must not exceed ${current.episodes} episodes.`,
    );
  if (
    expectedUpdatedAt !== undefined &&
    expectedUpdatedAt !== (current.entry?.updatedAt ?? null)
  )
    throw accountError(
      409,
      "Your MyAnimeList entry changed. Refresh it before saving again.",
    );
  if (!(await malSessionStill(req, before)))
    throw accountError(401, "Session changed. Connect MyAnimeList again.");
  await malApi(req, `/anime/${id}/my_list_status`, {
    method: "PUT",
    body: {
      status: STATUS_TO_MAL[form.status],
      is_rewatching: form.status === "REPEATING" ? "true" : "false",
      // MAL scores are whole numbers; AniList keeps the exact 0–10 decimal.
      score: String(Math.round(form.score)),
      num_watched_episodes: String(form.progress),
      num_times_rewatched: String(form.repeat),
      comments: form.notes,
    },
  });
  // Re-read rather than trusting the write response's field names: MAL uses
  // num_episodes_watched on reads and num_watched_episodes on writes.
  return readMal(req, id);
}

function clearAniList(req) {
  delete req.session.token;
  delete req.session.tokenExpires;
  delete req.session.viewer;
  delete req.session.importEnabled;
  delete req.session.library;
  delete req.session.oauth;
}

function clearMal(req) {
  delete req.session.malConnection;
  delete req.session.malOauth;
}

async function finishMalCallback(req, res, attempt, status) {
  if (attempt?.popup) return authPopupRedirect(res, "mal", status);
  res.redirect(
    (process.env.PUBLIC_ORIGIN || "http://localhost:5173").replace(/\/$/, "") +
      (status === "success" ? "/?auth=success" : "/?auth=cancelled"),
  );
}

export function installListSync(
  app,
  {
    csrf,
    asyncRoute,
    anilist,
    safeEqual,
    publicOrigin,
    configuredAnilist,
  },
) {
  const limit = rateLimit({
    windowMs: 60000,
    limit: 30,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Too many sync requests. Please wait a minute." },
  });
  anilistRequest = anilist;
  const malRedirectUri = publicOrigin.replace(/\/$/, "") + "/api/auth/mal/callback";

  app.get("/api/sync/status", limit, asyncRoute(async (req, res) => {
    req.session.csrf ||= randomBytes(24).toString("hex");
    res.json({
      csrf: req.session.csrf,
      connections: syncConnections(req),
      oauth: { anilist: !!configuredAnilist, mal: malConfigured() },
      redirectUris: {
        anilist: publicOrigin.replace(/\/$/, "") + "/api/auth/callback",
        mal: malRedirectUri,
      },
    });
  }));

  app.get(
    "/api/sync/entry/:provider/:id",
    limit,
    asyncRoute(async (req, res) => {
      const { provider } = req.params;
      const id = Number(req.params.id);
      if (!["anilist", "mal"].includes(provider))
        return res.status(400).json({ error: "Unknown list provider." });
      if (!validId(id))
        return res.status(400).json({ error: "Invalid anime ID." });
      const result =
        provider === "anilist"
          ? await readAniList(req, id)
          : await readMal(req, id);
      res.json({ provider, id, ...result });
    }),
  );

  app.post(
    "/api/sync/entry/:provider/:id",
    csrf,
    limit,
    asyncRoute(async (req, res) => {
      const { provider } = req.params;
      const id = Number(req.params.id);
      if (!["anilist", "mal"].includes(provider))
        return res.status(400).json({ error: "Unknown list provider." });
      if (!validId(id))
        return res.status(400).json({ error: "Invalid anime ID." });
      const body = req.body || {};
      if (
        body.confirmed !== true ||
        !body.form ||
        typeof body.form !== "object" ||
        Array.isArray(body.form) ||
        Object.keys(body).some(
          (key) => !["confirmed", "form", "expectedUpdatedAt"].includes(key),
        )
      )
        return res
          .status(400)
          .json({ error: "Confirm the sync before saving." });
      const form = validateForm(body.form);
      const result =
        provider === "anilist"
          ? await writeAniList(req, id, form, body.expectedUpdatedAt)
          : await writeMal(req, id, form, body.expectedUpdatedAt);
      res.json({ provider, id, ...result, ok: true });
    }),
  );

  app.post(
    "/api/sync/disconnect/:provider",
    csrf,
    limit,
    asyncRoute(async (req, res) => {
      const { provider } = req.params;
      if (provider === "anilist") clearAniList(req);
      else if (provider === "mal") clearMal(req);
      else return res.status(400).json({ error: "Unknown list provider." });
      await saveSession(req.session);
      res.json({ ok: true, connections: syncConnections(req) });
    }),
  );

  // MyAnimeList OAuth2 + PKCE (plain). The client secret is optional for MAL
  // applications registered as "other"; when present it is sent in the body.
  app.get("/api/auth/mal/login", limit, asyncRoute(async (req, res) => {
    const credentials = malCredentials();
    if (!credentials)
      return res.status(503).json({
        error:
          "MyAnimeList OAuth is not configured. Set MAL_CLIENT_ID (and register the callback in SETUP.md).",
      });
    const verifier = randomBytes(64).toString("base64url").slice(0, 128);
    const state = randomBytes(32).toString("hex");
    req.session.malOauth = {
      state,
      verifier,
      created: Date.now(),
      popup: req.query.popup === "1",
    };
    await saveSession(req.session);
    const url = new URL(MAL_AUTHORIZE);
    url.search = new URLSearchParams({
      response_type: "code",
      client_id: credentials.clientId,
      redirect_uri: malRedirectUri,
      state,
      code_challenge: verifier,
      code_challenge_method: "plain",
    }).toString();
    res.redirect(url.href);
  }));

  app.get(
    "/api/auth/mal/callback",
    limit,
    asyncRoute(async (req, res) => {
      const attempt = req.session.malOauth;
      delete req.session.malOauth;
      if (req.query.error)
        return finishMalCallback(req, res, attempt, "cancelled");
      if (
        !attempt ||
        Date.now() - attempt.created > 600000 ||
        !safeEqual(String(req.query.state || ""), attempt.state) ||
        typeof req.query.code !== "string"
      )
        return res
          .status(400)
          .send(
            "Invalid or expired MyAnimeList sign-in. Return to Crystal Tears and try again.",
          );
      const credentials = malCredentials();
      if (!credentials)
        return res
          .status(503)
          .json({ error: "MyAnimeList OAuth is not configured." });
      const tokens = await malTokenRequest({
        client_id: credentials.clientId,
        ...(credentials.clientSecret
          ? { client_secret: credentials.clientSecret }
          : {}),
        grant_type: "authorization_code",
        code: req.query.code,
        redirect_uri: malRedirectUri,
        code_verifier: attempt.verifier,
      });
      if (!tokens.refresh_token)
        throw accountError(
          502,
          "MyAnimeList did not return a refresh token. Connect again.",
        );
      const profileResponse = await fetch(`${MAL_API}/users/@me`, {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${tokens.access_token}`,
        },
        signal: AbortSignal.timeout(20000),
      });
      const profile = await profileResponse.json().catch(() => ({}));
      if (!profileResponse.ok)
        throw accountError(
          502,
          "MyAnimeList did not return the account name. Connect again.",
        );
      const name =
        typeof profile.name === "string" && profile.name.trim()
          ? profile.name.trim().slice(0, 80)
          : "MyAnimeList user";
      const snapshot = snapshotSession(req);
      await regenerateSession(req.session);
      applySessionSnapshot(req, snapshot);
      req.session.malConnection = {
        user: {
          id: Number.isInteger(profile.id) ? profile.id : null,
          name,
        },
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt:
          Date.now() + Math.max(60, Number(tokens.expires_in) || 3600) * 1000,
      };
      req.session.csrf = randomBytes(24).toString("hex");
      await saveSession(req.session);
      finishMalCallback(req, res, attempt, "success");
    }),
  );
}
