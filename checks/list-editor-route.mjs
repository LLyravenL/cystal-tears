import assert from "node:assert/strict";
import { installListEditor } from "../server/list-editor.mjs";

const handlers = new Map();
const app = {
  get(path, ...middleware) { handlers.set(`GET ${path}`, middleware.at(-1)); },
  post(path, ...middleware) { handlers.set(`POST ${path}`, middleware.at(-1)); },
  delete(path, ...middleware) { handlers.set(`DELETE ${path}`, middleware.at(-1)); },
};

let entry = { id: 77, status: "CURRENT", progress: 2, score: 8, repeat: 0, notes: "", updatedAt: 100 };
let episodes = 12;
let mutationCalls = [];
const session = {
  siteAccess: true,
  token: "test-token",
  viewer: { id: 42 },
  tokenExpires: Date.now() + 60_000,
  library: { stale: true },
  libraryRevision: 3,
  reload(callback) { callback(null); },
};
const anilist = async (query, variables) => {
  if (/^query/.test(query)) return { Media: { id: 900, isAdult: false, episodes, mediaListEntry: entry } };
  mutationCalls.push({ query, variables });
  if (query.includes("SaveMediaListEntry")) {
    entry = {
      id: entry?.id || 77,
      status: variables.status || entry?.status || "PLANNING",
      progress: variables.progress ?? entry?.progress ?? 0,
      score: variables.scoreRaw === undefined ? (entry?.score || 0) : variables.scoreRaw / 10,
      repeat: variables.repeat ?? entry?.repeat ?? 0,
      notes: variables.notes ?? entry?.notes ?? "",
      updatedAt: 101,
    };
    return { SaveMediaListEntry: entry };
  }
  if (query.includes("DeleteMediaListEntry")) {
    entry = null;
    return { DeleteMediaListEntry: { deleted: true } };
  }
  throw new Error("Unexpected query");
};
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const middleware = (req, _res, next) => next();
installListEditor(app, { csrf: middleware, authenticated: middleware, anilist, asyncRoute });

function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}
async function call(key, { params = { id: "900" }, body = {}, session: activeSession = session } = {}) {
  const res = response();
  const req = { params, body, session: activeSession, get: () => "" };
  await handlers.get(key)(req, res, (error) => { throw error; });
  return { req, res };
}

const loaded = await call("GET /api/list-entry/:id");
assert.equal(loaded.res.body.entry.status, "CURRENT");
assert.equal(loaded.res.body.episodes, 12);

const saved = await call("POST /api/list-entry/:id", {
  body: { confirmed: true, changes: { progress: 5, score: 8.5 }, expectedUpdatedAt: 100 },
});
assert.equal(saved.res.body.ok, true);
assert.equal(saved.res.body.entry.progress, 5);
assert.equal(mutationCalls[0].variables.scoreRaw, 85, "decimal scores use AniList's POINT_100 raw value");
assert.equal(session.library, undefined, "a save invalidates the cached library");
assert.equal(session.libraryRevision, 4);

const mutationCount = mutationCalls.length;
const stale = await call("POST /api/list-entry/:id", {
  body: { confirmed: true, changes: { progress: 7 }, expectedUpdatedAt: 100 },
});
assert.equal(stale.res.statusCode, 409, "a stale edit cannot overwrite a newer AniList entry");
assert.equal(mutationCalls.length, mutationCount);

entry = { id: 77, status: "CURRENT", progress: 5, score: 8.5, repeat: 0, notes: "", updatedAt: 101 };
const removed = await call("DELETE /api/list-entry/:id", {
  body: { confirmed: true, expectedUpdatedAt: 101 },
});
assert.deepEqual(removed.res.body, { ok: true, deleted: true });
assert.equal(mutationCalls.at(-1).variables.entryId, 77, "AniList deletion uses the list-entry ID");

const unconfirmed = await call("DELETE /api/list-entry/:id", { body: {} });
assert.equal(unconfirmed.res.statusCode, 400, "removal requires an explicit confirmation");

console.log("AniList list editor API: load, write, stale-edit protection, and confirmed removal passed.");
