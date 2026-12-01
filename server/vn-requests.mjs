// "Request to add" — a public wish list for the novels that are on the VNDB archive but not on
// our table.
//
// Anyone using the site can read the queue and see what has been asked for. The only limit is
// the month: five new titles per calendar month for the whole site, not five per person, which is
// what "5 in a month" means here. Duplicates are free — asking for something already on the list
// reports "already" and costs nothing.
//
// Clearing an entry is the owner's, so the list cannot be wiped by someone browsing it. Owner =
// any AniList name/id in OWNER_ANILIST_NAME / OWNER_ANILIST_IDS, otherwise the site's curator
// (the account editors-choice.js already reads ratings from), or a device key minted with the
// site password at POST /api/vn/requests/key.
//
// Requests are kept in data/vn-requests.json so a restart doesn't lose them, and capped at 200.
// On a host with an ephemeral disk the log line is the durable copy, which is why every request
// is also written to the console.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash, timingSafeEqual, randomBytes } from "node:crypto";
import path from "node:path";

const FILE = path.join(process.cwd(), "data", "vn-requests.json");
const KEY_FILE = path.join(process.cwd(), "data", "vn-owner-keys.json");
const MAX = 200;
const COOLDOWN_MS = 1500;
const MONTHLY_LIMIT = 5;

const clean = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const sha = (value) => createHash("sha256").update(String(value)).digest("hex");
export const monthKey = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

// The day the five come back: the first of next month, written the way the panel says it.
export const opensOn = (date = new Date()) =>
  new Date(date.getFullYear(), date.getMonth() + 1, 1).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
  });

// The curator: whose per-title ratings the site already reads for its Editor's choice badges.
export const CURATOR_ANILIST_NAME = "leloill1";

// Split out so the rule can be tested without an AniList login: given the environment, which
// AniList viewer owns the queue?
export function ownerMatcher(env = process.env) {
  const ids = String(env.OWNER_ANILIST_IDS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const named = String(env.OWNER_ANILIST_NAME || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  const names = named.length ? named : [CURATOR_ANILIST_NAME];
  return (viewer) => {
    if (!viewer) return false;
    if (ids.some((id) => String(viewer.id) === id)) return true;
    return names.includes(String(viewer.name || "").toLowerCase());
  };
}

function load() {
  const empty = { requests: [], months: {} };
  try {
    const parsed = JSON.parse(readFileSync(FILE, "utf8"));
    if (Array.isArray(parsed)) return { requests: parsed.filter(valid), months: {} };
    if (parsed && Array.isArray(parsed.requests))
      return {
        requests: parsed.requests.filter(valid),
        months: parsed.months && typeof parsed.months === "object" ? parsed.months : {},
      };
    return empty;
  } catch {
    return empty;
  }
}

const valid = (r) => r && typeof r.vndbId === "string";

function loadKeys() {
  try {
    const parsed = JSON.parse(readFileSync(KEY_FILE, "utf8"));
    return Array.isArray(parsed) ? parsed.filter((k) => typeof k === "string") : [];
  } catch {
    return [];
  }
}

function write(file, value) {
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(value, null, 2));
  } catch {
    /* a read-only disk is not a reason to fail the request */
  }
}

export function installVnRequests(app, { log, csrf } = {}) {
  let state = load();
  let keys = loadKeys();
  const lastAsk = new Map();
  const lastKey = new Map();
  const isViewerOwner = ownerMatcher();

  const isKeyOwner = (req) => {
    const presented = req.get("X-VN-Owner");
    if (!presented || !keys.length) return false;
    const digest = sha(presented);
    return keys.some((stored) => stored.length === digest.length &&
      timingSafeEqual(Buffer.from(stored, "utf8"), Buffer.from(digest, "utf8")));
  };
  const isOwner = (req) => isViewerOwner(req.session?.viewer) || isKeyOwner(req);

  const ownerIdsList = String(process.env.OWNER_ANILIST_IDS || "").trim();
  const ownerNameList = String(process.env.OWNER_ANILIST_NAME || "").trim();
  log?.(
    `visual novel requests: five a month, list is public, clearing is for ${
      ownerNameList || (ownerIdsList ? `ids ${ownerIdsList}` : `the curator (${CURATOR_ANILIST_NAME})`)
    }`,
  );

  const save = () => write(FILE, state);

  app.get("/api/vn/requests", (req, res) => {
    const month = monthKey();
    const used = Number(state.months[month]) || 0;
    res.json({
      limit: MONTHLY_LIMIT,
      used,
      left: Math.max(0, MONTHLY_LIMIT - used),
      full: used >= MONTHLY_LIMIT,
      opensOn: opensOn(),
      month,
      owner: isOwner(req),
      count: state.requests.length,
      requests: state.requests.slice(0, 60),
      // The display queue is capped at 60, but title pages need duplicate status
      // for the whole active queue (up to MAX), without exposing more metadata.
      requestedIds: [...new Set(state.requests.map((r) => r.vndbId).filter((id) => /^v\d+$/.test(id)))],
      mine: state.requests.filter((r) => r.session === req.sessionID).map((r) => r.vndbId),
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

    if (state.requests.some((r) => r.vndbId === vndbId))
      return res.json({ ok: true, already: true, ...budget() });

    const budgetNow = budget();
    if (budgetNow.left <= 0)
      return res.status(409).json({
        error: `Queue full — five asked for this month. It opens again on ${opensOn()}.`,
        code: "MONTH_FULL",
        ...budgetNow,
      });

    const entry = {
      id: `r${now.toString(36)}${Math.random().toString(36).slice(2, 5)}`,
      vndbId,
      title,
      at: new Date(now).toISOString(),
      session: req.sessionID,
      from: clean(req.session?.viewer?.name, 40) || "",
    };
    state.requests = [entry, ...state.requests].slice(0, MAX);
    const month = monthKey();
    state.months[month] = (Number(state.months[month]) || 0) + 1;
    save();
    log?.(`visual novel requested: ${title} (${vndbId})${entry.from ? ` by ${entry.from}` : ""}`);
    res.json({ ok: true, already: false, ...budget() });
  });

  function budget() {
    const month = monthKey();
    const used = Number(state.months[month]) || 0;
    return {
      limit: MONTHLY_LIMIT,
      used,
      left: Math.max(0, MONTHLY_LIMIT - used),
      full: used >= MONTHLY_LIMIT,
      opensOn: opensOn(),
      month,
    };
  }

  app.post("/api/vn/requests/:id/done", (req, res) => {
    if (!isOwner(req)) return res.status(403).json({ error: "Only the owner clears requests." });
    const before = state.requests.length;
    state.requests = state.requests.filter((r) => r.id !== req.params.id);
    if (state.requests.length !== before) save();
    res.json({ ok: true, count: state.requests.length, ...budget() });
  });

  // Mint an owner key, so a device that browses with only the site password can still clear the
  // queue. Nothing in the interface points at this route; ?vnowner=1 in the address is the way in.
  app.post("/api/vn/requests/key", ...(csrf ? [csrf] : []), (req, res) => {
    const now = Date.now();
    if (now - (lastKey.get(req.sessionID) || 0) < 3000)
      return res.status(429).json({ error: "One at a time." });
    lastKey.set(req.sessionID, now);
    const expected = process.env.SITE_PASSWORD || "";
    const given = typeof req.body?.password === "string" ? req.body.password.slice(0, 256) : "";
    if (!expected || !given || sha(given) !== sha(expected))
      return res.status(401).json({ error: "That is not the site password." });
    const key = randomBytes(24).toString("hex");
    keys = [...keys, sha(key)].slice(-6);
    write(KEY_FILE, keys);
    log?.("visual novel requests: owner key minted for a device");
    res.json({ key, ok: true });
  });
}
