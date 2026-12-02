import assert from "node:assert/strict";
import { installMalSync, mapMalListEntry } from "../server/mal-sync.mjs";

const routes = new Map();
const app = {
  get(path, ...handlers) { routes.set(`GET ${path}`, handlers.at(-1)); },
  post(path, ...handlers) { routes.set(`POST ${path}`, handlers.at(-1)); },
  put(path, ...handlers) { routes.set(`PUT ${path}`, handlers.at(-1)); },
  delete(path, ...handlers) { routes.set(`DELETE ${path}`, handlers.at(-1)); },
};
let status = {
  status: "watching",
  score: 7,
  num_episodes_watched: 4,
  is_rewatching: false,
  num_times_rewatched: 2,
  comments: "Existing note",
  updated_at: "2026-11-29T12:00:00+00:00",
};
let deleted = false;
const apiCalls = [];
let tokenResponseOverride = null;
let profileResponseOverride = null;
let animeResponseOverride = null;
const oauthLogs = [];
const jsonResponse = (body, statusCode = 200) => ({
  ok: statusCode >= 200 && statusCode < 300,
  status: statusCode,
  async json() { return body; },
});
const fetchImpl = async (url, options = {}) => {
  apiCalls.push({ url: String(url), options });
  if (String(url).includes("/v1/oauth2/token")) {
    return tokenResponseOverride || jsonResponse({ access_token: "mal-access", refresh_token: "mal-refresh", expires_in: 3600 });
  }
  if (String(url).includes("/users/@me")) {
    return profileResponseOverride || jsonResponse({ id: 5544, name: "ListWriter", picture: "https://cdn.myanimelist.net/avatar.jpg" });
  }
  if (String(url).endsWith("/my_list_status") && options.method === "PUT") {
    const submitted = new URLSearchParams(options.body);
    const old = status || {};
    status = {
      status: submitted.get("status") || old.status || "plan_to_watch",
      score: submitted.has("score") ? Number(submitted.get("score")) : old.score,
      num_episodes_watched: submitted.has("num_watched_episodes") ? Number(submitted.get("num_watched_episodes")) : old.num_episodes_watched,
      is_rewatching: submitted.has("is_rewatching") ? submitted.get("is_rewatching") === "true" : old.is_rewatching,
      num_times_rewatched: submitted.has("num_times_rewatched") ? Number(submitted.get("num_times_rewatched")) : old.num_times_rewatched,
      comments: submitted.has("comments") ? submitted.get("comments") : old.comments,
      updated_at: "2026-11-29T12:05:00+00:00",
    };
    deleted = false;
    return jsonResponse(status);
  }
  if (String(url).endsWith("/my_list_status") && options.method === "DELETE") {
    status = null;
    deleted = true;
    return jsonResponse({ status: "ok" });
  }
  const parsed = new URL(url);
  if (!options.method && /^\/v2\/anime\/\d+$/.test(parsed.pathname)) {
    assert.equal(parsed.searchParams.get("fields"), "my_list_status{num_times_rewatched,comments}");
    const id = Number(parsed.pathname.split("/").at(-1));
    return animeResponseOverride || jsonResponse({ id, title: "Example anime", ...(status ? { my_list_status: status } : {}) });
  }
  throw new Error(`Unexpected MAL request: ${options.method || "GET"} ${url}`);
};

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const pass = (_req, _res, next) => next();
installMalSync(app, {
  csrf: pass,
  asyncRoute,
  clientId: "mal-client-id",
  clientSecret: "mal-client-secret",
  redirectUri: "http://localhost:5173/api/mal-auth/callback",
  publicOrigin: "http://localhost:5173",
  fetchImpl,
  rateLimitMiddleware: pass,
  log: (message) => oauthLogs.push(message),
});

function makeSession(values = {}) {
  const session = { siteAccess: true, csrf: "csrf-test", ...values };
  Object.setPrototypeOf(session, {
    reload(callback) { callback(null); },
    save(callback) { callback(null); },
    regenerate(callback) {
      const keep = { siteAccess: this.siteAccess };
      for (const key of Object.keys(this)) delete this[key];
      Object.assign(this, keep);
      callback(null);
    },
  });
  return session;
}
function response() {
  return {
    statusCode: 200,
    body: null,
    location: "",
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = body; return this; },
    redirect(url) { this.location = url; return this; },
  };
}
async function call(key, { params = { id: "5114" }, query = {}, body = {}, session = makeSession() } = {}) {
  const res = response();
  const req = { params, query, body, session, get: () => "" };
  await routes.get(key)(req, res, (error) => { throw error; });
  return { req, res };
}

assert.deepEqual(mapMalListEntry({
  status: "watching", score: 8, num_episodes_watched: 7, num_times_rewatched: 2,
  is_rewatching: true, comments: "note", updated_at: "stamp",
}, 5114), {
  id: 5114, status: "REPEATING", progress: 7, score: 8, repeat: 2, notes: "note", updatedAt: "stamp",
});

const loginSession = makeSession();
const login = await call("GET /api/mal-auth/login", { query: { animeId: "5114" }, session: loginSession });
const authorize = new URL(login.res.location);
assert.equal(authorize.origin + authorize.pathname, "https://myanimelist.net/v1/oauth2/authorize");
assert.equal(authorize.searchParams.get("client_id"), "mal-client-id");
assert.equal(authorize.searchParams.get("redirect_uri"), "http://localhost:5173/api/mal-auth/callback");
assert.equal(authorize.searchParams.get("code_challenge_method"), "plain");
assert.equal(authorize.searchParams.get("code_challenge"), loginSession.malOauth.verifier);
assert.ok(loginSession.malOauth.state);

const oauthSession = makeSession({
  malOauth: { state: "state-token", verifier: "saved-verifier", created: Date.now(), animeId: 5114 },
  token: "anilist-access",
  tokenExpires: Date.now() + 60_000,
  viewer: { id: 89, name: "AniListWriter" },
});
const callback = await call("GET /api/mal-auth/callback", {
  query: { state: "state-token", code: "authorization-code" },
  session: oauthSession,
});
assert.equal(callback.res.location, "http://localhost:5173/?anime=5114&openSync=1&syncProvider=mal");
assert.equal(oauthSession.malViewer.name, "ListWriter");
assert.equal(oauthSession.malToken, "mal-access");
assert.equal(oauthSession.malRefreshToken, "mal-refresh");
assert.equal(oauthSession.token, "anilist-access", "MAL OAuth preserves the independent AniList session");
assert.equal(oauthSession.siteAccess, true, "OAuth session rotation preserves the site entrance");
const tokenCall = apiCalls.findLast((entry) => entry.url.includes("/v1/oauth2/token") && new URLSearchParams(entry.options.body).get("grant_type") === "authorization_code");
const tokenForm = new URLSearchParams(tokenCall.options.body);
assert.equal(tokenForm.get("client_id"), "mal-client-id");
assert.equal(tokenForm.get("client_secret"), "mal-client-secret");
assert.equal(tokenForm.get("redirect_uri"), "http://localhost:5173/api/mal-auth/callback");
assert.equal(tokenForm.get("code_verifier"), "saved-verifier");

const tokenFailureSession = makeSession({ malOauth: { state: "token-fail", verifier: "private-verifier", created: Date.now(), animeId: 5114 } });
tokenResponseOverride = jsonResponse({ error: "invalid_grant" }, 400);
const tokenFailure = await call("GET /api/mal-auth/callback", { query: { state: "token-fail", code: "private-authorization-code" }, session: tokenFailureSession });
tokenResponseOverride = null;
assert.equal(tokenFailure.res.location, "http://localhost:5173/?anime=5114&openSync=1&syncProvider=mal&malAuth=failed&malAuthStep=token");
assert.equal(oauthLogs.at(-1), "MAL OAuth token failed (HTTP 400; invalid_grant).");
assert(!oauthLogs.at(-1).includes("private-authorization-code"));
assert(!oauthLogs.at(-1).includes("private-verifier"));
assert(!oauthLogs.at(-1).includes("mal-client-secret"));

const profileFailureSession = makeSession({ malOauth: { state: "profile-fail", verifier: "profile-verifier", created: Date.now(), animeId: 5114 } });
profileResponseOverride = jsonResponse({ error: "invalid_token" }, 401);
const profileFailure = await call("GET /api/mal-auth/callback", { query: { state: "profile-fail", code: "profile-code" }, session: profileFailureSession });
profileResponseOverride = null;
assert.equal(profileFailure.res.location, "http://localhost:5173/?anime=5114&openSync=1&syncProvider=mal&malAuth=failed&malAuthStep=profile");
assert.equal(oauthLogs.at(-1), "MAL OAuth profile failed (HTTP 401; invalid_token).");

const activeSession = makeSession({
  malToken: "mal-access",
  malRefreshToken: "mal-refresh",
  malTokenExpiresAt: Date.now() + 60_000,
  malViewer: { id: 5544, provider: "mal", name: "ListWriter" },
});
// A transient refresh failure must not silently delete the saved login.
const refreshSession = makeSession({ malToken: "expired-access", malRefreshToken: "saved-refresh", malTokenExpiresAt: Date.now() - 1, malViewer: { id: 5544, name: "ListWriter" } });
tokenResponseOverride = jsonResponse({ error: "server_error" }, 503);
await assert.rejects(() => call("GET /api/mal/list-entry/:id", { session: refreshSession }), { status: 502 });
assert.equal(refreshSession.malRefreshToken, "saved-refresh");
assert.equal(refreshSession.malViewer.name, "ListWriter");
tokenResponseOverride = null;
assert.equal((await call("GET /api/mal/list-entry/:id", { session: refreshSession })).res.body.entry.status, "CURRENT", "retry refreshes without reconnecting");
const revokedSession = makeSession({ malToken: "expired-access", malRefreshToken: "revoked-refresh", malTokenExpiresAt: Date.now() - 1, malViewer: { id: 5544, name: "ListWriter" } });
tokenResponseOverride = jsonResponse({ error: "invalid_grant" }, 400);
await assert.rejects(() => call("GET /api/mal/list-entry/:id", { session: revokedSession }), { status: 401 });
assert.equal(revokedSession.malRefreshToken, undefined, "an explicitly revoked refresh token is cleared");
tokenResponseOverride = null;

const loaded = await call("GET /api/mal/list-entry/:id", { query: { episodes: "24" }, session: activeSession });
assert.equal(loaded.res.body.entry.status, "CURRENT");
assert.equal(loaded.res.body.entry.progress, 4);
assert.equal(loaded.res.body.episodes, 24);
assert.equal(apiCalls.at(-1).options.headers.Authorization, "Bearer mal-access");
assert.equal(new URL(apiCalls.at(-1).url).pathname, "/v2/anime/5114");
assert.equal(loaded.res.body.entry.notes, "Existing note");
assert.equal(loaded.res.body.entry.repeat, 2);
assert.equal(loaded.res.body.entry.updatedAt, "2026-11-29T12:00:00+00:00");

// A valid title absent from the list is different from a missing title or a malformed response.
const existingStatus = status;
status = null;
const notOnList = await call("GET /api/mal/list-entry/:id", { session: activeSession });
assert.equal(notOnList.res.body.entry, null);
status = existingStatus;
for (const [upstream, expectedStatus] of [
  [jsonResponse({ error: "Not found" }, 404), 404],
  [jsonResponse({ error: "Server error" }, 500), 502],
  [jsonResponse({}, 200), 502],
  [jsonResponse({ id: 5114, my_list_status: { status: "unknown" } }, 200), 502],
]) {
  animeResponseOverride = upstream;
  const before = apiCalls.filter((entry) => ["PUT", "DELETE"].includes(entry.options.method)).length;
  await assert.rejects(() => call("GET /api/mal/list-entry/:id", { session: activeSession }), { status: expectedStatus });
  await assert.rejects(() => call("PUT /api/mal/list-entry/:id", {
    session: activeSession, body: { confirmed: true, expectedUpdatedAt: null, changes: { status: "CURRENT" } },
  }), { status: expectedStatus });
  await assert.rejects(() => call("DELETE /api/mal/list-entry/:id", {
    session: activeSession, body: { confirmed: true, expectedUpdatedAt: null },
  }), { status: expectedStatus });
  assert.equal(apiCalls.filter((entry) => ["PUT", "DELETE"].includes(entry.options.method)).length, before);
}
animeResponseOverride = null;

const saved = await call("PUT /api/mal/list-entry/:id", {
  session: activeSession,
  body: {
    confirmed: true,
    expectedUpdatedAt: status.updated_at,
    changes: { status: "REPEATING", progress: 12, score: 9, repeat: 2, notes: "My MAL note" },
  },
});
assert.equal(saved.res.body.ok, true);
assert.equal(saved.res.body.entry.status, "REPEATING");
assert.equal(saved.res.body.entry.notes, "My MAL note");
const putCall = apiCalls.findLast((call) => call.options.method === "PUT");
const putBody = new URLSearchParams(putCall.options.body);
assert.equal(putBody.get("status"), "watching");
assert.equal(putBody.get("is_rewatching"), "true");
assert.equal(putBody.get("num_watched_episodes"), "12");
assert.equal(putBody.get("score"), "9");
assert.equal(putBody.get("num_times_rewatched"), "2");
assert.equal(putBody.get("comments"), "My MAL note");

const mutationCount = apiCalls.filter((call) => call.options.method === "PUT").length;
const stale = await call("PUT /api/mal/list-entry/:id", {
  session: activeSession,
  body: { confirmed: true, expectedUpdatedAt: "old", changes: { progress: 13 } },
});
assert.equal(stale.res.statusCode, 409);
assert.equal(apiCalls.filter((call) => call.options.method === "PUT").length, mutationCount);

const badScore = await call("PUT /api/mal/list-entry/:id", {
  session: activeSession,
  body: { confirmed: true, expectedUpdatedAt: status.updated_at, changes: { score: 8.5 } },
});
assert.equal(badScore.res.statusCode, 400, "MAL uses integer scores only");

const removed = await call("DELETE /api/mal/list-entry/:id", {
  session: activeSession,
  body: { confirmed: true, expectedUpdatedAt: status.updated_at },
});
assert.deepEqual(removed.res.body, { ok: true, deleted: true });
assert.equal(deleted, true);

const added = await call("PUT /api/mal/list-entry/:id", {
  session: activeSession,
  body: { confirmed: true, expectedUpdatedAt: null, changes: { status: "PLANNING", notes: "New entry" } },
});
assert.equal(added.res.body.entry.status, "PLANNING");
assert.equal(added.res.body.entry.notes, "New entry");

const logout = await call("POST /api/mal-auth/logout", { session: activeSession });
assert.deepEqual(logout.res.body, { ok: true });
assert.equal(activeSession.malToken, undefined);
console.log("MyAnimeList OAuth, PKCE, independent session, list load/save/rewatch/notes/delete, stale protection and score validation passed.");
