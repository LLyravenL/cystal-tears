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

export function installVnRequests(app, { log } = {}) {
  let requests = load();
  const lastAsk = new Map();
  const isViewerOwner = ownerMatcher();
  const isOwner = (req) => isViewerOwner(req.session?.viewer);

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
    const owner = isOwner(req);
    if (!owner && req.session?.viewer) noteMismatch(req.session.viewer);
    const mine = requests.filter((r) => r.session === req.sessionID);
    res.json({
      owner,
      // Enough for a signed-out-of-AniList owner to know why the bell is missing, without
      // telling anyone else anything about the queue.
      signedIn: Boolean(req.session?.viewer),
      count: owner ? requests.length : 0,
      latest: owner && requests.length ? requests[0].at : null,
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
