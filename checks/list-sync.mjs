// Controlled end-to-end check: AniList + MyAnimeList OAuth connections,
// read/write list sync, CSRF, conflict detection, token refresh and disconnect.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";

for (const file of [
  "src/ListSyncModal.jsx",
  "src/list-sync-api.js",
  "src/list-sync.css",
  "server/list-sync.mjs",
  "public/sync-connected.html",
]) {
  const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  assert.doesNotMatch(
    source,
    /(?:localStorage|sessionStorage)\s*\.\s*(?:setItem|getItem|removeItem)/,
    `${file} must not keep list data in browser storage`,
  );
}

const child = spawn(
  process.execPath,
  ["--import", "./checks/mock-list-sync.mjs", "server/index.mjs"],
  {
    env: {
      ...process.env,
      NODE_ENV: "production",
      API_PORT: "3004",
      HOST: "127.0.0.1",
      PUBLIC_ORIGIN: "https://test-site.netlify.app",
      ANILIST_CLIENT_ID: "test-client",
      ANILIST_CLIENT_SECRET: "test-secret",
      MAL_CLIENT_ID: "test-mal-client",
      MAL_CLIENT_SECRET: "test-mal-secret",
      ANILIST_MAX_PER_MINUTE: "1000",
      SESSION_SECRET: "test-only-session-secret",
      SITE_PASSWORD: "test-only-gate-password",
      SERVE_FRONTEND: "false",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);

let logs = "";
child.stdout.on("data", (chunk) => { logs += chunk.toString(); });
child.stderr.on("data", (chunk) => { logs += chunk.toString(); });

try {
  await new Promise((resolve, reject) => {
    child.stdout.on("data", (chunk) => {
      if (chunk.toString().includes("Crystal Tears API")) resolve();
    });
    child.once("exit", (code) => reject(Error(`Server exited early (${code}): ${logs}`)));
  });

  let cookie = "";
  const call = async (path, options = {}) => {
    const response = await fetch(`http://localhost:3004${path}`, {
      redirect: "manual",
      ...options,
      headers: {
        Cookie: cookie,
        "Content-Type": "application/json",
        "X-Forwarded-Proto": "https",
        ...(options.headers || {}),
      },
    });
    const set = response.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return response;
  };
  const read = async (path, options) => {
    const response = await call(path, options);
    return { status: response.status, data: await response.json().catch(() => ({})) };
  };
  const post = (path, body, csrf) =>
    read(path, {
      method: "POST",
      headers: csrf ? { "X-CSRF-Token": csrf } : {},
      body: JSON.stringify(body),
    });

  const access = (await read("/api/access")).data;
  assert.equal(
    (await call("/api/access/unlock", {
      method: "POST",
      headers: { "X-CSRF-Token": access.csrf },
      body: JSON.stringify({ password: "test-only-gate-password" }),
    })).status,
    200,
  );

  let status = (await read("/api/sync/status")).data;
  assert.deepEqual(status.connections, { anilist: null, mal: null });
  assert.equal(status.oauth.anilist, true);
  assert.equal(status.oauth.mal, true);
  assert.equal(
    status.redirectUris.mal,
    "https://test-site.netlify.app/api/auth/mal/callback",
  );

  // AniList popup OAuth preserves the site session and returns to the popup bridge.
  let response = await call("/api/auth/login?popup=1");
  assert.equal(response.status, 302);
  let authorize = new URL(response.headers.get("location"));
  assert.equal(authorize.hostname, "anilist.co");
  let state = authorize.searchParams.get("state");
  response = await call(`/api/auth/callback?code=test&state=${state}`);
  assert.equal(response.status, 302);
  assert.equal(
    response.headers.get("location"),
    "/sync-connected.html?provider=anilist&status=success",
  );

  // MyAnimeList popup OAuth uses PKCE plain and keeps the AniList connection.
  response = await call("/api/auth/mal/login?popup=1");
  assert.equal(response.status, 302);
  authorize = new URL(response.headers.get("location"));
  assert.equal(authorize.hostname, "myanimelist.net");
  assert.equal(authorize.searchParams.get("code_challenge_method"), "plain");
  assert(authorize.searchParams.get("code_challenge").length >= 43);
  assert.equal(
    authorize.searchParams.get("redirect_uri"),
    "https://test-site.netlify.app/api/auth/mal/callback",
  );
  state = authorize.searchParams.get("state");
  response = await call(`/api/auth/mal/callback?code=test&state=${state}`);
  assert.equal(response.status, 302);
  assert.equal(
    response.headers.get("location"),
    "/sync-connected.html?provider=mal&status=success",
  );

  status = (await read("/api/sync/status")).data;
  assert.equal(status.connections.anilist.name, "Test Viewer");
  assert.equal(status.connections.mal.name, "Test MAL User");
  const csrf = status.csrf;
  const me = (await read("/api/auth/me")).data;
  assert(!JSON.stringify(me).includes("anilist-token"));
  assert(!JSON.stringify(me).includes("mal-access"));
  assert(!JSON.stringify(me).includes("mal-refresh"));

  const anilistBefore = (await read("/api/sync/entry/anilist/1887")).data;
  assert.equal(anilistBefore.entry?.status, "CURRENT", JSON.stringify(anilistBefore));
  assert.equal(anilistBefore.entry.score, 8.5);
  assert.equal(anilistBefore.entry.progress, 5);
  assert.equal(anilistBefore.episodes, 24);

  // The first MAL access token is rejected by the fixture; a successful read
  // proves the server refreshed the token and retried the request.
  const malBefore = (await read("/api/sync/entry/mal/1887")).data;
  assert.equal(malBefore.entry.status, "CURRENT");
  assert.equal(malBefore.entry.progress, 4);
  assert.equal(malBefore.entry.score, 8);
  assert.equal(malBefore.entry.repeat, 1);
  assert.equal(malBefore.entry.notes, "From MAL");
  assert.equal(malBefore.episodes, 24);

  const form = {
    status: "PAUSED",
    progress: 9,
    score: 7.5,
    repeat: 2,
    notes: "Synced by Crystal Tears",
  };
  assert.equal(
    (await post("/api/sync/entry/anilist/1887", { confirmed: false, form }, csrf)).status,
    400,
  );
  assert.equal(
    (await post("/api/sync/entry/anilist/1887", { confirmed: true, form })).status,
    403,
  );
  assert.equal(
    (await post(
      "/api/sync/entry/anilist/1887",
      { confirmed: true, form: { ...form, status: "NOT_A_STATUS" } },
      csrf,
    )).status,
    400,
  );

  let saved = await post(
    "/api/sync/entry/anilist/1887",
    { confirmed: true, form, expectedUpdatedAt: anilistBefore.entry.updatedAt },
    csrf,
  );
  assert.equal(saved.status, 200);
  assert.equal(saved.data.entry.status, "PAUSED");
  assert.equal(saved.data.entry.progress, 9);
  assert.equal(saved.data.entry.score, 7.5);
  assert.equal(saved.data.entry.repeat, 2);
  assert.equal(saved.data.entry.notes, "Synced by Crystal Tears");

  assert.equal(
    (await post(
      "/api/sync/entry/anilist/1887",
      { confirmed: true, form, expectedUpdatedAt: anilistBefore.entry.updatedAt },
      csrf,
    )).status,
    409,
  );

  saved = await post(
    "/api/sync/entry/mal/1887",
    { confirmed: true, form, expectedUpdatedAt: malBefore.entry.updatedAt },
    csrf,
  );
  assert.equal(saved.status, 200);
  assert.equal(saved.data.entry.status, "PAUSED");
  assert.equal(saved.data.entry.progress, 9);
  assert.equal(saved.data.entry.score, 8); // MAL only stores whole-number scores.
  assert.equal(saved.data.entry.repeat, 2);
  assert.equal(saved.data.entry.notes, "Synced by Crystal Tears");

  const malSavedUpdatedAt = saved.data.entry.updatedAt;
  assert.equal(
    (await post(
      "/api/sync/entry/mal/1887",
      { confirmed: true, form, expectedUpdatedAt: malBefore.entry.updatedAt },
      csrf,
    )).status,
    409,
  );

  // Rewatching is a status on AniList but a flag on MAL; a decimal score is
  // rounded only on the MAL side.
  saved = await post(
    "/api/sync/entry/mal/1887",
    {
      confirmed: true,
      form: {
        status: "REPEATING",
        progress: 12,
        score: 9.2,
        repeat: 3,
        notes: "Rewatch",
      },
      expectedUpdatedAt: malSavedUpdatedAt,
    },
    csrf,
  );
  assert.equal(saved.status, 200);
  assert.equal(saved.data.entry.status, "REPEATING");
  assert.equal(saved.data.entry.progress, 12);
  assert.equal(saved.data.entry.score, 9);
  assert.equal(saved.data.entry.repeat, 3);

  assert.equal(
    (await post("/api/sync/disconnect/mal", {}, csrf)).status,
    200,
  );
  status = (await read("/api/sync/status")).data;
  assert.equal(status.connections.mal, null);
  assert.equal(status.connections.anilist.name, "Test Viewer");
  assert.equal((await read("/api/sync/entry/mal/1887")).status, 401);

  assert.equal(
    (await post("/api/sync/disconnect/anilist", {}, csrf)).status,
    200,
  );
  assert.equal((await read("/api/sync/entry/anilist/1887")).status, 401);

  console.log(
    "PASS list sync: popup OAuth for both providers, PKCE, session rotation, token refresh, CSRF, real AniList/MAL writes, rewatch mapping, conflict detection, disconnect, no browser storage.",
  );
} catch (error) {
  console.error(logs);
  throw error;
} finally {
  child.kill("SIGTERM");
}
