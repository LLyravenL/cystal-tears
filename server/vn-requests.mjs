// "Request to add" — for the novels that are on the archive but not on our table.
//
// A request is a note to the owner, not a public board: the queue is only readable by the
// owner's own session. Owner = the AniList account whose id (or name) is listed in
// OWNER_ANILIST_IDS / OWNER_ANILIST_NAME. With neither configured the bell simply never
// appears — requests are still recorded and still logged to the server output.
//
// Requests are kept in data/vn-requests.json so a restart doesn't lose them, and capped at
// 200. On a host with an ephemeral disk the log line is the durable copy, which is why every
// request is also written to the console.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const FILE = path.join(process.cwd(), "data", "vn-requests.json");
const MAX = 200;
const COOLDOWN_MS = 1500;

function load() {
  try {
    const parsed = JSON.parse(readFileSync(FILE, "utf8"));
    return Array.isArray(parsed) ? parsed.filter((r) => r && typeof r.vndbId === "string") : [];
  } catch {
    return [];
  }
}

function save(list) {
  try {
    mkdirSync(path.dirname(FILE), { recursive: true });
    writeFileSync(FILE, JSON.stringify(list, null, 2));
  } catch {
    /* a read-only disk is not a reason to fail the request */
  }
}

const clean = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export function installVnRequests(app, { log } = {}) {
  let requests = load();
  const lastAsk = new Map();

  const ownerIds = (process.env.OWNER_ANILIST_IDS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const ownerName = (process.env.OWNER_ANILIST_NAME || "").trim().toLowerCase();

  const isOwner = (req) => {
    const viewer = req.session?.viewer;
    if (!viewer) return false;
    if (ownerIds.some((id) => String(viewer.id) === id)) return true;
    return Boolean(ownerName) && String(viewer.name || "").toLowerCase() === ownerName;
  };

  app.get("/api/vn/requests", (req, res) => {
    const owner = isOwner(req);
    const mine = requests.filter((r) => r.session === req.sessionID);
    res.json({
      owner,
      count: owner ? requests.length : 0,
      requests: owner ? requests.slice(0, 60) : [],
      mine: mine.map((r) => r.vndbId),
    });
  });

  app.post("/api/vn/requests", (req, res) => {
    const vndbId = clean(req.body?.vndbId, 16);
    const title = clean(req.body?.title, 120);
    if (!/^v\d+$/.test(vndbId)) return res.status(400).json({ error: "A VNDB id looks like v17." });
    if (title.length < 1) return res.status(400).json({ error: "That novel needs a title." });

    const now = Date.now();
    if (now - (lastAsk.get(req.sessionID) || 0) < COOLDOWN_MS) {
      return res.status(429).json({ error: "One at a time." });
    }
    lastAsk.set(req.sessionID, now);

    const existing = requests.find((r) => r.vndbId === vndbId);
    if (existing) return res.json({ ok: true, already: true });

    const entry = {
      id: `r${now.toString(36)}${Math.random().toString(36).slice(2, 5)}`,
      vndbId,
      title,
      at: new Date(now).toISOString(),
      session: req.sessionID,
    };
    requests = [entry, ...requests].slice(0, MAX);
    save(requests);
    log?.(`visual novel requested: ${title} (${vndbId})`);
    res.json({ ok: true, already: false });
  });

  app.post("/api/vn/requests/:id/done", (req, res) => {
    if (!isOwner(req)) return res.status(403).json({ error: "Only the owner clears requests." });
    const before = requests.length;
    requests = requests.filter((r) => r.id !== req.params.id);
    if (requests.length !== before) save(requests);
    res.json({ ok: true, count: requests.length });
  });
}
