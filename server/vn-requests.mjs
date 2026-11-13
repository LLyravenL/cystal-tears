// "Request to add" — for the novels that are on the archive but not on our table.
//
// A request is a note to the owner, not a public board: the queue is only readable by the
// owner's own session. Owner =
//   - any AniList id in OWNER_ANILIST_IDS, or
//   - any AniList name in OWNER_ANILIST_NAME (comma separated), or
//   - otherwise the site's curator, the account the Editor's choice badges come from
//     ("leloill1", the same name editors-choice.js reads its ratings from).
//
// The curator default is what makes the bell appear without any dashboard configuration;
// the two variables exist to move it to a different account. A visitor who is not signed in
// with AniList has no identity to match, so the queue stays shut to them either way.
//
// Requests are kept in data/vn-requests.json so a restart doesn't lose them, and capped at
// 200. On a host with an ephemeral disk the log line is the durable copy, which is why every
// request is also written to the console.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash, timingSafeEqual, randomBytes } from "node:crypto";
import path from "node:path";

const FILE = path.join(process.cwd(), "data", "vn-requests.json");
const KEY_FILE = path.join(process.cwd(), "data", "vn-owner-keys.json");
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
const sha = (value) => createHash("sha256").update(String(value)).digest("hex");

// Owner keys: an alternative to an AniList login, for a device that browses with only the site
// password. One is minted by POST /api/vn/requests/key, which requires the site password, and
// the browser keeps it in localStorage and sends it as X-VN-Owner. Only the hash is stored.
function loadKeys() {
  try {
    const parsed = JSON.parse(readFileSync(KEY_FILE, "utf8"));
    return Array.isArray(parsed) ? parsed.filter((k) => typeof k === "string") : [];
  } catch {
    return [];
  }
}

function saveKeys(keys) {
  try {
    mkdirSync(path.dirname(KEY_FILE), { recursive: true });
    writeFileSync(KEY_FILE, JSON.stringify(keys, null, 2));
  } catch {
    /* read-only disk: the AniList route still works */
  }
}

// The curator: whose per-title ratings the site already reads for its Editor's choice badges.
export const CURATOR_ANILIST_NAME = "leloill1";

// Split out so the rule can be tested without an AniList login: given the environment, which
// AniList viewer is the owner?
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

export function installVnRequests(app, { log, csrf } = {}) {
  let requests = load();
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

  // Whoever the bell belongs to, said once at boot. If the bell ever goes missing, this line
  // and the one below are the two things to look at in the host's log.
  const ownerIdsList = String(process.env.OWNER_ANILIST_IDS || "").trim();
  const ownerNameList = String(process.env.OWNER_ANILIST_NAME || "").trim();
  log?.(
    `visual novel requests: bell for ${
      ownerNameList || (ownerIdsList ? `ids ${ownerIdsList}` : `the curator (${CURATOR_ANILIST_NAME})`)
    }`,
  );

  let lastMismatchLog = 0;
  const noteMismatch = (viewer) => {
    const now = Date.now();
    if (now - lastMismatchLog < 5 * 60 * 1000) return;
    lastMismatchLog = now;
    log?.(
      `visual novel requests: ${viewer.name} (#${viewer.id}) asked for the queue and is not the owner`,
    );
  };

  app.get("/api/vn/requests", (req, res) => {
    const viewer = req.session?.viewer || null;
    const byKey = isKeyOwner(req);
    const owner = byKey || isViewerOwner(viewer);
    if (!owner && viewer) noteMismatch(viewer);
    const mine = requests.filter((r) => r.session === req.sessionID);
    res.json({
      owner,
      // Told to everyone, and it gives nothing away: whether this browser is signed in, who it is
      // signed in as, and which rule (if any) let it in. That is what the panel in the sheet bar
      // reads out when the bell has nothing to show, so a missing bell explains itself.
      signedIn: Boolean(viewer),
      you: viewer?.name || null,
      via: owner ? (byKey ? "device" : "account") : null,
      count: owner ? requests.length : 0,
      latest: owner && requests.length ? requests[0].at : null,
      requests: owner ? requests.slice(0, 60) : [],
      mine: mine.map((r) => r.vndbId),
    });
  });

  // Mint an owner key. The site password is the price of admission: everyone who can use the
  // site has it, so this is not a second password, but it is not guessable from the page either,
  // and nothing in the interface points at it (?vnowner=1 is the only way in).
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
    saveKeys(keys);
    log?.("visual novel requests: owner key minted for a device");
    res.json({ key, ok: true });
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
      from: clean(req.session?.viewer?.name, 40) || "",
    };
    requests = [entry, ...requests].slice(0, MAX);
    save(requests);
    log?.(`visual novel requested: ${title} (${vndbId})${entry.from ? ` by ${entry.from}` : ""}`);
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
