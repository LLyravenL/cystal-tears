// Christmas wishes for the developer. Visitors can send as many as they like, as text and up to four photos each.
// Nothing is shown publicly. Wishes go to a private file on the server, one JSON line each, and photos go to a
// private folder. Only the owner can read them, with the secret ADMIN_TOKEN, through /api/admin/wishes.
// Without ADMIN_TOKEN, reading is switched off and the routes answer 404.
// With REDIS_URL set, wishes and photos are kept in Redis instead: a host such as Render wipes its own disk on
// every deploy, restart or idle sleep, and the files with it.
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";

export const WISH_LIMITS = { message: 600, name: 40, photos: 4, photoBytes: 1.5 * 1024 * 1024 };

const PHOTO_PATTERN = /^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/;
const EXTENSIONS = { jpeg: "jpg", png: "png", webp: "webp", gif: "gif" };

// The first bytes of each format, so a file is only accepted when it really is that picture type.
function looksLikeImage(buffer, type) {
  if (type === "jpeg") return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (type === "png") return buffer.subarray(0, 4).toString("hex") === "89504e47";
  if (type === "gif") return buffer.subarray(0, 4).toString("ascii") === "GIF8";
  if (type === "webp") return buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";
  return false;
}

// Validate and tidy a submitted wish. Returns null when it is not acceptable.
// A wish needs text, a photo, or both. Photos arrive as base64 data URLs and are decoded here.
export function cleanWish(body) {
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (message.length > WISH_LIMITS.message) return null;
  const rawName = typeof body?.name === "string" ? body.name.trim() : "";
  if (rawName.length > WISH_LIMITS.name) return null;
  const list = body?.photos === undefined ? [] : body.photos;
  if (!Array.isArray(list) || list.length > WISH_LIMITS.photos) return null;
  const photos = [];
  for (const item of list) {
    const match = typeof item === "string" ? PHOTO_PATTERN.exec(item) : null;
    if (!match) return null;
    const type = match[1];
    const data = Buffer.from(match[2], "base64");
    if (data.length < 1 || data.length > WISH_LIMITS.photoBytes || !looksLikeImage(data, type)) return null;
    photos.push({ ext: EXTENSIONS[type], data });
  }
  if (!message && photos.length === 0) return null;
  return { message, name: rawName || "Anonymous", photos };
}

// Where wishes are kept. Both stores have the same four operations.
function fileStore(file, photosDir) {
  const lines = async () => {
    try {
      return (await readFile(file, "utf8")).split("\n").filter(Boolean);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      return [];
    }
  };
  return {
    async savePhoto(name, data) {
      await mkdir(photosDir, { recursive: true });
      await writeFile(path.join(photosDir, name), data);
    },
    async add(entry) { await appendFile(file, `${JSON.stringify(entry)}\n`, "utf8"); },
    lines,
    async count() { return (await lines()).length; },
    photo: (name) => readFile(path.join(photosDir, name)),
  };
}

function redisStore(client) {
  const list = "ct:wishes";
  const photoKey = (name) => `ct:wish-photo:${name}`;
  return {
    async savePhoto(name, data) { await client.set(photoKey(name), data.toString("base64")); },
    async add(entry) { await client.rPush(list, JSON.stringify(entry)); },
    lines: () => client.lRange(list, 0, -1),
    count: () => client.lLen(list),
    async photo(name) {
      const saved = await client.get(photoKey(name));
      if (!saved) throw new Error("missing");
      return Buffer.from(saved, "base64");
    },
  };
}

// The first wishes in the inbox, added at the owner's request.
export const STARTER_WISHES = [
  "Merry Christmas, dev! Thanks for building such a cosy place to watch anime.",
  "Hope your holidays are full of good food, good sleep and zero bugs.",
  "I came for one episode and stayed for the whole season. Happy holidays!",
  "You can really tell this site was made with love. Have a wonderful Christmas!",
  "Thank you for all the little details, especially the snow. Enjoy your break, you've earned it.",
  "Wishing you a warm Christmas and a new year full of great anime.",
  "Please rest a little today. The site can wait, and we'll still be here. Merry Christmas!",
];

// Adds them to Redis once. The marker stops later restarts from adding them again.
export async function addStarterWishes(redis) {
  const marker = "ct:wishes:starter-added";
  if (!(await redis.set(marker, "1", { NX: true }))) return false;
  const at = new Date().toISOString();
  try {
    await redis.rPush("ct:wishes", STARTER_WISHES.map((message) => JSON.stringify({ id: randomUUID(), at, name: "Anonymous", message, photos: [] })));
  } catch (error) {
    await redis.del(marker);
    throw error;
  }
  return true;
}

export function installWishes(app, { csrf, safeEqual, file = process.env.WISHES_FILE || ".wishes.jsonl", photosDir = process.env.WISH_PHOTOS_DIR || ".wish-photos", log = () => {}, redis = null }) {
  const store = redis ? redisStore(redis) : fileStore(file, photosDir);
  // No limit on how many wishes can be sent: every valid wish is saved.
  app.post("/api/wishes", csrf, async (req, res) => {
    const wish = cleanWish(req.body);
    if (!wish) return res.status(422).json({ error: "Write a wish of up to 600 characters, and add up to 4 photos (each under 1.5 MB)." });
    const id = randomUUID();
    const photoNames = [];
    try {
      for (let i = 0; i < wish.photos.length; i += 1) {
        const name = `${id}-${i}.${wish.photos[i].ext}`;
        await store.savePhoto(name, wish.photos[i].data);
        photoNames.push(name);
      }
      const entry = { id, at: new Date().toISOString(), name: wish.name, message: wish.message, photos: photoNames };
      await store.add(entry);
    } catch (error) {
      log(`Wish could not be saved: ${error.message}`);
      return res.status(500).json({ error: "The wish could not be saved right now. Please try again later." });
    }
    res.status(201).json({ ok: true });
  });

  // Public, but only the number: the admin button shows how many wishes are waiting. Nothing inside them is shared.
  app.get("/api/wishes/count", async (req, res) => {
    try {
      const count = await store.count();
      return res.set("Cache-Control", "no-store").json({ count });
    } catch {
      return res.status(500).json({ error: "The count could not be read." });
    }
  });

  // Private: only with the secret token set in the server environment. Hidden entirely when it is not set.
  const hidden = (req, res) => {
    const token = process.env.ADMIN_TOKEN;
    if (!token || !safeEqual(req.get("X-Admin-Token"), token)) {
      res.status(404).json({ error: "Not found." });
      return false;
    }
    return true;
  };

  app.get("/api/admin/wishes", async (req, res) => {
    if (!hidden(req, res)) return undefined;
    let lines;
    try {
      lines = await store.lines();
    } catch {
      return res.status(500).json({ error: "The wishes could not be read." });
    }
    const wishes = lines.map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean);
    return res.set("Cache-Control", "no-store").json({ count: wishes.length, wishes });
  });

  // One wish photo, private, with the same token.
  app.get("/api/admin/wish-photos/:name", async (req, res) => {
    if (!hidden(req, res)) return undefined;
    const name = req.params.name;
    if (!/^[0-9a-f-]{36}-[0-3]\.(jpg|png|webp|gif)$/.test(name)) return res.status(404).json({ error: "Not found." });
    try {
      const data = await store.photo(name);
      const type = name.endsWith(".jpg") ? "jpeg" : name.split(".").pop();
      return res.set("Cache-Control", "no-store").type(`image/${type}`).send(data);
    } catch {
      return res.status(404).json({ error: "Not found." });
    }
  });
}
