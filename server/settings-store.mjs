// Per-account settings: the whole preferences bundle (graphics, watching defaults, sounds,
// language, theme, string lights) kept against the signed-in account, so settings follow the
// person between browsers and devices instead of living only in one browser's local storage.
// Local storage still saves everything on the spot; this is the copy that travels.
// With REDIS_URL set (the session store's client) entries live in Redis; otherwise a JSON
// file on the server, like the wishes inbox's fallback.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const SETTINGS_LIMIT_BYTES = 24 * 1024;

// A settings bundle is one JSON object the client built from its own state. It is stored
// as-is (the client validates each section on the way back in), but it must be an object
// and stay within the body limit the routes already use. Returns null when unacceptable.
export function cleanSettings(body) {
  const settings = body?.settings;
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return null;
  if (Buffer.byteLength(JSON.stringify(settings), "utf8") > SETTINGS_LIMIT_BYTES) return null;
  return settings;
}

// Whose settings these are, from the signed-in viewer. AniList viewers carry a numeric id;
// anything else falls back to the provider + name the session already trusts.
export function settingsUserKey(viewer) {
  if (!viewer || typeof viewer !== "object") return null;
  const provider = typeof viewer.provider === "string" && viewer.provider ? viewer.provider : "anilist";
  const id = viewer.id ?? viewer.userId ?? viewer.name;
  if (id === undefined || id === null || id === "") return null;
  return `${provider}:${id}`;
}

function fileStore(file) {
  const load = async () => {
    try { return JSON.parse(await readFile(file, "utf8")); } catch { return {}; }
  };
  return {
    async get(key) { return (await load())[key] || null; },
    async set(key, entry) {
      const all = await load();
      all[key] = entry;
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, JSON.stringify(all), "utf8");
    },
  };
}

function redisStore(client) {
  const redisKey = (key) => `ct:settings:${key}`;
  return {
    async get(key) {
      const raw = await client.get(redisKey(key));
      return raw ? JSON.parse(raw) : null;
    },
    async set(key, entry) { await client.set(redisKey(key), JSON.stringify(entry)); },
  };
}

export function installSettings(app, { csrf, authenticated, redis = null, file = process.env.SETTINGS_FILE || ".settings.json", log = () => {} }) {
  const store = redis ? redisStore(redis) : fileStore(file);
  const who = (req) => settingsUserKey(req.session?.viewer);

  app.get("/api/settings", authenticated, async (req, res) => {
    const key = who(req);
    if (!key) return res.status(401).json({ error: "Please sign in again." });
    try {
      const entry = await store.get(key);
      res.json({ settings: entry?.settings || null, updatedAt: entry?.updatedAt || null });
    } catch (error) {
      log(`Settings could not be read: ${error.message}`);
      res.status(500).json({ error: "Your saved settings could not be read right now." });
    }
  });

  app.put("/api/settings", csrf, authenticated, async (req, res) => {
    const key = who(req);
    if (!key) return res.status(401).json({ error: "Please sign in again." });
    const settings = cleanSettings(req.body);
    if (!settings) return res.status(422).json({ error: "Those settings could not be saved." });
    const entry = { settings, updatedAt: new Date().toISOString() };
    try {
      await store.set(key, entry);
      res.json({ ok: true, updatedAt: entry.updatedAt });
    } catch (error) {
      log(`Settings could not be saved: ${error.message}`);
      res.status(500).json({ error: "Your settings could not be saved right now. Please try again later." });
    }
  });
}
