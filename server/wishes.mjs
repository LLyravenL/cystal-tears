// Christmas wishes for the developer. Visitors can send one; nothing is shown publicly.
// Wishes go to a private file on the server, one JSON line each. Only the owner can read them,
// with the secret ADMIN_TOKEN, through GET /api/admin/wishes. Without ADMIN_TOKEN, reading is off.
import { appendFile, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

export const WISH_LIMITS = { message: 600, name: 40 };

// Validate and tidy a submitted wish. Returns null when it is not acceptable.
export function cleanWish(body) {
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (message.length < 1 || message.length > WISH_LIMITS.message) return null;
  const rawName = typeof body?.name === "string" ? body.name.trim() : "";
  if (rawName.length > WISH_LIMITS.name) return null;
  return { message, name: rawName || "Anonymous" };
}

export function installWishes(app, { csrf, safeEqual, rateLimit, file = process.env.WISHES_FILE || ".wishes.jsonl", log = () => {} }) {
  const limiter = rateLimit({
    windowMs: 60000,
    limit: 5,
    message: { error: "Too many wishes. Please wait a minute before sending another." },
    standardHeaders: "draft-7",
    legacyHeaders: false,
  });

  app.post("/api/wishes", limiter, csrf, async (req, res) => {
    const wish = cleanWish(req.body);
    if (!wish) return res.status(422).json({ error: "Write a wish of up to 600 characters (the name can be up to 40)." });
    const entry = { id: randomUUID(), at: new Date().toISOString(), ...wish };
    try {
      await appendFile(file, `${JSON.stringify(entry)}\n`, "utf8");
    } catch (error) {
      log(`Wish could not be saved: ${error.message}`);
      return res.status(500).json({ error: "The wish could not be saved right now. Please try again later." });
    }
    res.status(201).json({ ok: true });
  });

  // Private: only with the secret token set in the server environment. Hidden entirely when it is not set.
  app.get("/api/admin/wishes", async (req, res) => {
    const token = process.env.ADMIN_TOKEN;
    if (!token) return res.status(404).json({ error: "Not found." });
    if (!safeEqual(req.get("X-Admin-Token"), token)) return res.status(404).json({ error: "Not found." });
    let lines = [];
    try {
      lines = (await readFile(file, "utf8")).split("\n").filter(Boolean);
    } catch (error) {
      if (error.code !== "ENOENT") return res.status(500).json({ error: "The wishes could not be read." });
    }
    const wishes = lines.map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean);
    res.set("Cache-Control", "no-store").json({ count: wishes.length, wishes });
  });
}
