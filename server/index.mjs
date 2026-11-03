import "dotenv/config";
import express from "express";
import session from "express-session";
import rateLimit from "express-rate-limit";
import cors from "cors"; 
import { Server } from "socket.io";
import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Parser from "rss-parser";
import { episodeArt } from "./episode-art.mjs";
import { episodeImage } from "./episode-images.mjs";
import { installListEditor } from "./list-editor.mjs";
import { installAccess } from "./access.mjs";
import { createAnilistGate, createCache } from "./anilist-gate.mjs";
import { tvmazePoster } from "./tvmaze-poster.mjs";
import { createUpstreamCache } from "./upstream-cache.mjs";
import { createTokyoInsiderResolver } from "./tokyoinsider.mjs";
import {
  normalizeBrowserUrl, validateInput, ensureBrowser, navigateBrowser, inputBrowser,
  closeBrowser, hasBrowser, browserCount, MAX_BROWSER_ROOMS,
} from "./browser.mjs";

const app = express();
const http = createServer(app);
const production = process.env.NODE_ENV === "production";
const publicOrigin = (process.env.PUBLIC_ORIGIN || "http://localhost:5173").replace(/\/$/, "");
const redirectUri = publicOrigin + "/api/auth/callback";
const configured = !!(
  process.env.ANILIST_CLIENT_ID &&
  process.env.ANILIST_CLIENT_SECRET &&
  process.env.PUBLIC_ORIGIN
);
if (production && !process.env.PUBLIC_ORIGIN)
  throw new Error("Set PUBLIC_ORIGIN to your Netlify HTTPS origin.");
if (production && !process.env.SESSION_SECRET)
  throw new Error("Set SESSION_SECRET before starting production.");
app.set("trust proxy", 1);
app.disable("x-powered-by");

// 🟢 CORS CONFIGURATION
const corsOptions = {
  origin: function (origin, callback) {
    const allowedOrigins = [
      "http://localhost:5173",
      "http://localhost:3000",
      "http://192.168.1.38:5173",
      process.env.PUBLIC_ORIGIN,
      "https://cystal-tears-1.onrender.com"
    ].filter(Boolean);

    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token", "Accept"]
};

app.use(cors(corsOptions));
// 🟢 REMOVED: app.options("*", cors(corsOptions)); - Caused Express 5 crash. cors() handles this automatically.

app.use(express.json({ limit: "24kb" }));
app.use(
  "/api",
  rateLimit({
    windowMs: 60000,
    limit: 360,
    message: { error: "Too many requests. Please wait a minute before retrying." },
    standardHeaders: "draft-7",
    legacyHeaders: false,
  }),
);
const sessionStore = new session.MemoryStore();
const sessionMiddleware = session({
  store: sessionStore,
  name: "ct.sid",
  secret: process.env.SESSION_SECRET || randomBytes(32).toString("hex"),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: production && publicOrigin.startsWith("https:"),
    maxAge: 7 * 86400000,
  },
});
app.use(sessionMiddleware);
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
const asyncRoute = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
const safeEqual = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
function csrf(req, res, next) {
  if (!safeEqual(req.get("X-CSRF-Token"), req.session.csrf))
    return res
      .status(403)
      .json({ error: "Security check expired. Reload the page." });
  next();
}
const siteAccess = installAccess(app, {
  csrf,
  sessionStore,
  publicOrigin,
  production,
});
function authenticated(req, res, next) {
  if (
    !req.session.token ||
    !req.session.viewer ||
    !Number.isFinite(req.session.tokenExpires) || Date.now() > req.session.tokenExpires
  )
    return res
      .status(401)
      .json({ error: "Please sign in with AniList again." });
  next();
}
const smallText = (x, max = 500) =>
  String(x || "")
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/ /g, " ")
    .trim()
    .slice(0, max);
const safeURL = (value) => {
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : "";
  } catch {
    return "";
  }
};
async function anilist(query, variables = {}, token) {
  await anilistGate.acquire();
  const r = await fetch("https://graphql.anilist.co", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20000),
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error("AniList declined this session. Sign in again and reload the entry before saving."), {status:401});
  if (r.status === 429) {
    anilistGate.backOff(r.headers.get("retry-after"));
    throw Object.assign(new Error("AniList rate limit reached. Please try again in a minute."), { status: 429, publicMessage: "AniList rate limit reached. Please try again in a minute." });
  }
  // Partial answers (one missing title in a batch, a private list) come back as data plus errors.
  // Return the data when every error is of that kind; callers check for what they need.
  if (r.ok && d.data && d.errors?.length && d.errors.every((e) => /not found|private/i.test(e?.message || "")))
    return d.data;
  const upstream = d.errors?.[0]?.message || "";
  if (r.status === 404 || /not found/i.test(upstream))
    throw Object.assign(new Error(upstream || "Not Found."), { status: 404, publicMessage: "No AniList profile matches that name." });
  if (!r.ok || d.errors)
    throw Object.assign(new Error(upstream || "AniList is temporarily unavailable."), { status: 502, publicMessage: "AniList is temporarily unavailable. Please try again shortly." });
  return d.data;
}
// One AniList budget for all visitors (they share this server's IP), and a cache that serves
// the last known answer when AniList is busy. Limit overridable with ANILIST_MAX_PER_MINUTE.
const anilistGate = createAnilistGate({
  maxPerWindow: Number(process.env.ANILIST_MAX_PER_MINUTE) || 20,
});
const cached = createCache({ max: 500 });
// Public catalogue queries never use an OAuth token. Same route in dev and production.
app.post(
  "/api/anilist",
  asyncRoute(async (req, res) => {
    const { query, variables = {} } = req.body || {};
    if (
      typeof query !== "string" ||
      query.length > 16000 ||
      /\b(mutation|subscription)\b/i.test(query) ||
      !/^\s*(query\b|\{)/.test(query)
    )
      return res
        .status(400)
        .json({ error: "Only catalogue queries are supported." });
    // A profile list (MediaListCollection for one user) changes when the user updates AniList,
    // so it is cached for 2 minutes instead of 15. "Refresh" sends X-Fresh to skip a fresh copy.
    const isProfileList =
      typeof variables.name === "string" && /MediaListCollection\s*\(\s*userName/.test(query);
    const data = await cached(
      "public-" + JSON.stringify({ query, variables }),
      isProfileList ? 120000 : 900000,
      () => anilist(query, variables),
      { force: isProfileList && req.get("X-Fresh") === "1" },
    );
    res.json({ data });
  }),
);
installListEditor(app, { csrf, authenticated, anilist, asyncRoute });
app.get("/api/discover/studio/:id", rateLimit({windowMs:60000,limit:12,standardHeaders:"draft-7",legacyHeaders:false,message:{error:"Too many studio requests. Please wait a minute before retrying."}}), asyncRoute(async(req,res)=>{
  const id=Number(req.params.id);
  if(!Number.isInteger(id)||id<1||id>1000000)return res.status(400).json({error:"Invalid studio ID."});
  const ids=await cached("studio-all-"+id,1800000,async()=>{
    const result=new Set();let page=1;
    while(page<=40){
      const d=await anilist("query($id:Int,$page:Int){Studio(id:$id){id isAnimationStudio media(isMain:true,page:$page,perPage:50,sort:ID){pageInfo{hasNextPage}nodes{id type isAdult}}}}",{id,page});
      if(!d.Studio?.isAnimationStudio)throw Error("Choose an animation studio from search results.");
      for(const m of d.Studio.media.nodes||[])if(m.type==="ANIME"&&!m.isAdult)result.add(m.id);
      if(!d.Studio.media.pageInfo.hasNextPage)return [...result];
      page++;
    }
    throw Error("This studio exceeds the 2,000-credit safety limit. No partial catalogue was used. Try another studio or clear the studio filter.");
  });
  res.json({ids,complete:true});
}));
// Vertical poster for the player background: TVMaze first (animated shows only). The app falls back to TMDB on null.
app.get(
  "/api/anime-poster",
  asyncRoute(async (req, res) => {
    const title = String(req.query.title || "").slice(0, 200);
    const alt = String(req.query.alt || "").slice(0, 200);
    const year = Number(req.query.year) || 0;
    if (!title) return res.status(400).json({ error: "Missing title" });
    const d = await cached(
      "anime-poster-" + JSON.stringify([title, alt, year]),
      86400000,
      () => tvmazePoster([title, alt], year),
    );
    res.json({ poster: d });
  }),
);
// Title details come from the episode page (title, alternative title, year, episode count).
function episodeMeta(query) {
  const text = (v) => String(v || "").slice(0, 200);
  const num = (v, max) => Math.min(max, Math.max(0, Number(v) || 0));
  return {
    title: text(query.title),
    alt: text(query.alt),
    year: num(query.year, 3000),
    episodes: num(query.episodes, 100000),
  };
}
const getEpisodeArt = (id, meta) =>
  cached("episode-art-" + id + "-" + JSON.stringify(meta), 3600000, () => episodeArt(id, meta));
app.get(
  "/api/episodes/:id",
  asyncRoute(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1 || id > 1000000)
      return res.status(400).json({ error: "Invalid anime ID" });
    let d;
    try {
      d = await getEpisodeArt(id, episodeMeta(req.query));
    } catch (e) {
      if (e.status === 503)
        return res.status(503).json({ error: e.publicMessage, providers: e.providers || {} });
      throw e;
    }
    res.json(d);
  }),
);
app.get(
  "/api/episode-image/:id/:episode",
  asyncRoute(async (req, res) => {
    const id = Number(req.params.id),
      ep = Number(req.params.episode);
    if (
      !Number.isInteger(id) ||
      id < 1 ||
      id > 1000000 ||
      !Number.isInteger(ep) ||
      ep < 1 ||
      ep > 100000
    )
      return res.status(400).end();
    // The picture URL comes from the episode list. episodeImage() only fetches approved hosts.
    const src = typeof req.query.src === "string" ? req.query.src.slice(0, 2000) : "";
    if (!src) return res.status(400).json({ error: "Missing image address." });
    try {
      const image = await episodeImage(src);
      res
        .set("Content-Type", image.type)
        .set("X-Content-Type-Options", "nosniff")
        .send(image.body);
    } catch (e) {
      res.status(e.status || 502).json({
        error: "The source could not deliver this episode image.",
      });
    }
  }),
);
app.get("/api/health", (_req, res) =>
  // publicOrigin is the only origin the room server accepts sockets from; the site compares it with its own address.
  res.json({ ok: true, rooms: "ephemeral", oauthConfigured: configured, publicOrigin }),
);
app.get("/api/auth/me", (req, res) => {
  req.session.csrf ||= randomBytes(24).toString("hex");
  if (req.session.tokenExpires && Date.now() > req.session.tokenExpires) {
    delete req.session.viewer;
    delete req.session.token;
    req.session.importEnabled = false;
  }
  res.json({
    user: req.session.viewer || null,
    importsEnabled: !!req.session.importEnabled,
    csrf: req.session.csrf,
    configured,
    redirectUri,
  });
});
app.get("/api/auth/login", (req, res) => {
  if (!configured)
    return res
      .status(503)
      .json({ error: "AniList OAuth is not configured. Follow SETUP.md." });
  const state = randomBytes(32).toString("hex");
  req.session.oauth = { state, created: Date.now() };
  req.session.save((err) => {
    if (err) return res.status(500).send("Could not begin login.");
    const url = new URL("https://anilist.co/api/v2/oauth/authorize");
    url.search = new URLSearchParams({
      client_id: process.env.ANILIST_CLIENT_ID,
      redirect_uri: redirectUri,
      response_type: "code",
      state,
    }).toString();
    res.redirect(url.href);
  });
});
app.get(
  "/api/auth/callback",
  asyncRoute(async (req, res) => {
    const attempt = req.session.oauth;
    delete req.session.oauth;
    if (req.query.error) return res.redirect(publicOrigin + "/?auth=cancelled");
    if (
      !attempt ||
      Date.now() - attempt.created > 600000 ||
      !safeEqual(String(req.query.state || ""), attempt.state) ||
      typeof req.query.code !== "string"
    )
      return res
        .status(400)
        .send(
          "Invalid or expired login attempt. Return to Crystal Tears and try again.",
        );
    const response = await fetch("https://anilist.co/api/v2/oauth/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        grant_type: "authorization_code",
        client_id: process.env.ANILIST_CLIENT_ID,
        client_secret: process.env.ANILIST_CLIENT_SECRET,
        redirect_uri: redirectUri,
        code: req.query.code,
      }),
      signal: AbortSignal.timeout(20000),
    });
    const result = await response.json();
    if (!response.ok || !result.access_token)
      return res.redirect(publicOrigin + "/?auth=failed");
    const { Viewer } = await anilist(
      "{Viewer{id name avatar{large medium} bannerImage siteUrl statistics{anime{count minutesWatched episodesWatched meanScore}}}}",
      {},
      result.access_token,
    );
    const enteredSite = req.session.siteAccess;
    await new Promise((resolve, reject) =>
      req.session.regenerate((e) => (e ? reject(e) : resolve())),
    );
    req.session.siteAccess = enteredSite;
    req.session.token = result.access_token;
    req.session.tokenExpires =
      Date.now() +
      Math.min(Number(result.expires_in) || 31536000, 31536000) * 1000;
    req.session.viewer = Viewer;
    req.session.importEnabled = false;
    req.session.csrf = randomBytes(24).toString("hex");
    await new Promise((resolve, reject) =>
      req.session.save((e) => (e ? reject(e) : resolve())),
    );
    res.redirect(publicOrigin + "/?auth=success");
  }),
);
app.post("/api/auth/imports", csrf, authenticated, (req, res) => {
  req.session.importEnabled = req.body.enabled === true;
  delete req.session.library;
  res.json({ enabled: req.session.importEnabled });
});
app.post("/api/auth/logout", csrf, (req, res, next) => {
  const entered = req.session.siteAccess;
  req.session.regenerate((e) => {
    if (e) return next(e);
    req.session.siteAccess = entered;
    req.session.csrf = randomBytes(24).toString("hex");
    req.session.save((e) => (e ? next(e) : res.json({ ok: true })));
  });
});
app.get(
  "/api/library",
  authenticated,
  asyncRoute(async (req, res) => {
    if (!req.session.importEnabled)
      return res.status(403).json({
        error:
          "Imports are disabled. Enable them in your profile to read your AniList library.",
      });
    if (req.session.library && req.session.library.at > Date.now() - 180000)
      return res.json(req.session.library.data);
    const libraryRevision = req.session.libraryRevision;
    const query = `query($id:Int){MediaListCollection(userId:$id,type:ANIME){lists{name status isCustomList entries{id status score(format:POINT_10_DECIMAL) progress repeat updatedAt media{id title{english romaji} coverImage{large medium} bannerImage episodes format seasonYear averageScore genres status isAdult}}}}}`;
    const d = await anilist(
      query,
      { id: req.session.viewer.id },
      req.session.token,
    );
    const map = new Map();
    for (const list of d.MediaListCollection?.lists || [])
      for (const entry of list.entries || [])
        if (entry.media) map.set(entry.id, entry);
    const data = { entries: [...map.values()], updatedAt: Date.now() };
    await new Promise((resolve, reject) =>
      req.session.reload((e) => (e ? reject(e) : resolve())),
    );
    if (!req.session.importEnabled)
      return res.status(403).json({ error: "Imports were disabled." });
    if (req.session.libraryRevision !== libraryRevision) return res.status(409).json({ error: "Library changed. Refresh progress again." });
    req.session.library = { at: Date.now(), data };
    res.json(data);
  }),
);
app.get(
  "/api/news",
  asyncRoute(async (_req, res) => {
    const data = await cached("editorial-news", 600000, async () => {
      const r = await fetch(
        "https://cr-news-api-service.prd.crunchyrollsvc.com/v1/en-US/rss",
        {
          signal: AbortSignal.timeout(15000),
          headers: { "User-Agent": "CrystalTears/0.3 RSS Reader" },
        },
      );
      if (!r.ok)
        throw new Error("The editorial news feed is temporarily unavailable.");
      const xml = await r.text();
      const parser = new Parser({
        customFields: { item: [["media:thumbnail", "thumbnail"]] },
      });
      const feed = await parser.parseString(xml);
      return {
        source: "Crunchyroll News",
        sourceUrl: "https://www.crunchyroll.com/news",
        fetchedAt: Date.now(),
        articles: (feed.items || [])
          .slice(0, 30)
          .map((item) => ({
            title: smallText(item.title, 240),
            summary: smallText(
              item.contentSnippet || item.description || item.content,
              240,
            ),
            url: safeURL(item.link),
            date: item.isoDate || item.pubDate,
            image: safeURL(item.thumbnail?.$?.url),
            author: smallText(item.creator || item.author, 80),
          }))
          .filter((x) => x.url),
      };
    });
    res.json(data);
  }),
);
app.get(
  "/api/schedule",
  asyncRoute(async (req, res) => {
    const from = Number(req.query.from),
      to = Number(req.query.to);
    if (
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      to <= from ||
      to - from > 8 * 86400 ||
      Math.abs(from - Math.floor(Date.now() / 1000)) > 190 * 86400
    )
      return res
        .status(400)
        .json({ error: "Choose a date range of no more than eight days." });
    const result = await cached(`schedule-${from}-${to}`, 300000, async () => {
      let page = 1,
        items = [],
        more = true;
      while (more && page <= 10) {
        const d = await anilist(
          `query($from:Int,$to:Int,$page:Int){Page(page:$page,perPage:50){pageInfo{hasNextPage}airingSchedules(airingAt_greater:$from,airingAt_lesser:$to,sort:TIME){id airingAt episode media{id title{english romaji} coverImage{large medium} bannerImage format episodes seasonYear isAdult}}}}`,
          { from: from - 1, to, page },
        );
        items.push(
          ...(d.Page.airingSchedules || []).filter(
            (x) => x.media && !x.media.isAdult,
          ),
        );
        more = d.Page.pageInfo.hasNextPage;
        page++;
      }
      return { items, truncated: more, fetchedAt: Date.now() };
    });
    res.json(result);
  }),
);

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return !production;
  if (origin === publicOrigin) return true;
  if (production) return false;
  try {
    return (
      new URL(origin).host ===
      String(req.headers["x-forwarded-host"] || req.headers.host)
        .split(",")[0]
        .trim()
    );
  } catch {
    return false;
  }
}
const io = new Server(http, {
  maxHttpBufferSize: 32 * 1024,
  cors: { origin: publicOrigin, credentials: false },
  allowRequest: (req, done) => done(null, sameOrigin(req)),
});
siteAccess.attach(io);
const rooms = new Map();
const allowedProviders = new Set([
  "mclaren", "koenigsegg", "bugatti", "astonmartin", "pagani", "hennessey", "porsche", "ferrari",
]);
const roomId = () => randomBytes(5).toString("hex").toUpperCase();
function member(socket, name) {
  const user = socket.request.session?.viewer;
  return {
    id: socket.id,
    name: user?.name || smallText(name, 28) || "Guest",
    avatar: user?.avatar?.medium || "",
    authenticated: !!user,
  };
}
function stateFor(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    members: [...room.members.values()],
    selection: room.selection,
    playback: room.playback,
    messages: room.messages,
    telemetry: room.telemetry || null,
    controllers: [...(room.controllers || [])],
    serverTime: Date.now(),
  };
}
function broadcast(room) {
  io.to(room.code).emit("room:state", stateFor(room));
}
function normalizeSelection(value) {
  if (value?.type === "youtube") {
    const id = String(value.videoId || "");
    if (!/^[a-zA-Z0-9_-]{11}$/.test(id))
      throw new Error("Use a valid YouTube video URL or ID.");
    return { type: "youtube", videoId: id, title: "YouTube watch party" };
  }
  if (value?.type === "browser") {
    const url = normalizeBrowserUrl(value.url);
    let host = url;
    try { host = new URL(url).hostname; } catch {}
    return { type: "browser", url, title: smallText(value.title, 180) || host };
  }
  const id = Number(value?.animeId),
    ep = Number(value?.episode);
  if (
    !Number.isInteger(id) || id < 1 || id > 1000000 || !Number.isInteger(ep) || ep < 1 || ep > 100000
  )
    throw new Error("Choose a valid anime and episode.");
  const provider = allowedProviders.has(value.provider) ? value.provider : "mclaren";
  return {
    type: "anime", animeId: id, episode: ep,
    episodes: Number.isInteger(value.episodes) && value.episodes > 0 && value.episodes <= 100000 ? value.episodes : null,
    variant: value.variant === "dub" ? "dub" : "sub",
    provider, title: smallText(value.title, 180) || "Shared anime", cover: safeURL(value.cover),
  };
}
function depart(socket) {
  const code = socket.data.room;
  const room = rooms.get(code);
  if (!room) return;
  room.members.delete(socket.id);
  socket.leave(code);
  delete socket.data.room;
  if (room.hostId === socket.id) {
    room.hostId = room.members.keys().next().value || null;
    room.telemetry = null;
    if (room.hostId) room.controllers.add(room.hostId); // new host takes over control
  }
  room.controllers.delete(socket.id);
  if (!room.members.size) {
    room.emptyAt = Date.now();
    closeBrowser(code); // nobody left — free the virtual browser immediately
  } else broadcast(room);
}
io.on("connection", (socket) => {
  socket.data.events = [];
  const event = (name, fn) =>
    socket.on(name, (data = {}, ack = () => {}) => {
      try {
        const now = Date.now();
        if (now > socket.data.accessExpiry) {
          socket.emit("access:expired");
          socket.disconnect(true);
          return;
        }
        socket.data.events = socket.data.events.filter((t) => t > now - 10000);
        if (socket.data.events.length >= 60)
          throw new Error("Please slow down.");
        socket.data.events.push(now);
        const reply = (result) => {
          if (typeof ack === "function") ack(result);
        };
        Promise.resolve(fn(data, reply)).catch((e) => reply({ error: e.message }));
      } catch (e) {
        if (typeof ack === "function") ack({ error: e.message });
      }
    });
  event("room:create", (data, ack) => {
    if (rooms.size >= 200) throw new Error("Rooms are full. Try again later.");
    depart(socket);
    const code = roomId();
    const room = {
      code, hostId: socket.id, members: new Map([[socket.id, member(socket, data.name)]]),
      selection: null, playback: { playing: false, time: 0, updatedAt: Date.now() },
      messages: [], createdAt: Date.now(), controllers: new Set([socket.id]),
    };
    rooms.set(code, room);
    socket.join(code);
    socket.data.room = code;
    ack({ room: stateFor(room) });
    broadcast(room);
  });
  event("room:join", (data, ack) => {
    const code = String(data.code || "").toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) throw new Error("Room not found or expired. Ask your friend for a new link.");
    if (room.members.size >= 12 && !room.members.has(socket.id))
      throw new Error("This room is full (12 people maximum).");
    depart(socket);
    room.members.set(socket.id, member(socket, data.name));
    room.hostId ||= socket.id;
    delete room.emptyAt;
    socket.join(code);
    socket.data.room = code;
    ack({ room: stateFor(room) });
    broadcast(room);
  });
  event("room:leave", (_data, ack) => {
    depart(socket);
    ack({ ok: true });
  });
  event("room:select", async (data, ack) => {
    const room = rooms.get(socket.data.room);
    if (!room || room.hostId !== socket.id)
      throw new Error("Only the room host can choose what to watch.");
    const sel = normalizeSelection(data);
    if (sel.type === "browser" && !hasBrowser(socket.data.room) && browserCount() >= MAX_BROWSER_ROOMS)
      throw new Error("All virtual browsers are busy right now. Try again shortly.");
    const wasBrowser = room.selection?.type === "browser";
    room.selection = sel;
    room.telemetry = null;
    room.playback = { playing: false, time: 0, updatedAt: Date.now() };
    if (sel.type === "browser") {
      try {
        await ensureBrowser(socket.data.room, sel.url, (frame) => {
          io.to(room.code).emit("room:screen", frame);
        });
      } catch (e) {
        room.selection = null;
        broadcast(room);
        throw e;
      }
    } else if (wasBrowser) {
      closeBrowser(socket.data.room);
    }
    broadcast(room);
    ack({ ok: true });
  });
  event("room:navigate", async (data, ack) => {
    const room = rooms.get(socket.data.room);
    if (!room || room.hostId !== socket.id)
      throw new Error("Only the room host can navigate the virtual browser.");
    if (room.selection?.type !== "browser")
      throw new Error("Start a virtual browser session first.");
    const url = normalizeBrowserUrl(data.url);
    await navigateBrowser(socket.data.room, url);
    room.selection = { ...room.selection, url };
    broadcast(room);
    ack({ ok: true, url });
  });
  event("room:input", (data, ack) => {
    const room = rooms.get(socket.data.room);
    if (!room) throw new Error("Join a room first.");
    if (room.selection?.type !== "browser") throw new Error("No virtual browser is active.");
    if (!room.controllers.has(socket.id))
      throw new Error("You don't have control of the virtual browser right now.");
    const ev = validateInput(data);
    if ((ev.kind === "mouse" || ev.kind === "wheel") && typeof ev.x === "number") {
      const m = room.members.get(socket.id);
      io.to(room.code).emit("room:cursor", { id: socket.id, name: m?.name || "?", x: ev.x, y: ev.y });
    }
    inputBrowser(socket.data.room, ev)
      .then(() => ack({ ok: true }))
      .catch((e) => ack({ error: e.message }));
  });
  event("room:control", (data, ack) => {
    const room = rooms.get(socket.data.room);
    if (!room) throw new Error("Join a room first.");
    if (room.selection?.type !== "browser") throw new Error("No virtual browser is active.");
    if (data.release) {
      // A controller can always release themselves; only the host can take control away from others.
      if (socket.id !== room.hostId) room.controllers.delete(socket.id);
      broadcast(room);
      ack({ ok: true });
      return;
    }
    if (room.hostId !== socket.id)
      throw new Error("Only the host can hand out control of the virtual browser.");
    const target = String(data.memberId || "");
    if (!room.members.has(target)) throw new Error("That member is not in the room.");
    if (target === room.hostId && data.grant === false) { ack({ ok: true }); return; } // host always keeps control
    if (data.grant === false) room.controllers.delete(target);
    else room.controllers.add(target);
    broadcast(room);
    ack({ ok: true });
  });
  event("room:playback", (data, ack) => {
    const room = rooms.get(socket.data.room);
    if (!room || room.hostId !== socket.id || room.selection?.type !== "youtube")
      throw new Error("Only the host can synchronize YouTube playback.");
    const time = Number(data.time);
    if (!Number.isFinite(time) || time < 0 || time > 86400)
      throw new Error("Invalid playback time.");
    room.playback = { playing: data.playing === true, time, updatedAt: Date.now() };
    io.to(room.code).emit("room:playback", { ...room.playback, serverTime: Date.now() });
    ack({ ok: true });
  });
  event("room:telemetry", (data, ack) => {
    const room = rooms.get(socket.data.room), sel = room?.selection;
    if (!room || room.hostId !== socket.id || sel?.type !== "anime" || sel.provider !== "mclaren")
      throw Error("Only this provider’s room host can publish progress.");
    if (data.animeId !== sel.animeId || data.episode !== sel.episode || data.variant !== sel.variant)
      throw Error("Progress does not match the room selection.");
    if (typeof data.time !== "number" || !Number.isFinite(data.time) || data.time < 0 || data.time > 86400)
      throw Error("Invalid position.");
    if (room.telemetry && Date.now() - room.telemetry.updatedAt < 400)
      return ack({ ok: true });
    room.telemetry = { time: data.time, playing: typeof data.playing === "boolean" ? data.playing : null, updatedAt: Date.now(), serverTime: Date.now() };
    io.to(room.code).emit("room:telemetry", room.telemetry);
    ack({ ok: true });
  });
  event("room:chat", (data, ack) => {
    const room = rooms.get(socket.data.room);
    if (!room) throw new Error("Join a room first.");
    const text = smallText(data.text, 500);
    if (!text) return ack({ ok: true });
    if (Date.now() - (socket.data.lastChat || 0) < 600)
      throw new Error("Please wait before sending another message.");
    socket.data.lastChat = Date.now();
    const who = room.members.get(socket.id);
    const message = {
      id: randomBytes(8).toString("hex"),
      name: who.name,
      avatar: who.avatar || "",
      authenticated: who.authenticated === true,
      from: socket.id,
      text,
      at: Date.now(),
      system: false,
    };
    room.messages.push(message);
    room.messages = room.messages.slice(-80);
    io.to(room.code).emit("room:chat", message);
    ack({ ok: true });
  });
  socket.on("disconnect", () => depart(socket));
});
setInterval(() => {
  for (const [code, room] of rooms) {
    if ((room.emptyAt && Date.now() - room.emptyAt > 60000) || Date.now() - room.createdAt > 12 * 3600000) {
      io.to(code).emit("room:expired");
      io.in(code).socketsLeave(code);
      rooms.delete(code);
      closeBrowser(code);
    }
  }
}, 30000).unref();
// Same-origin catalogue proxies for single-server production. Netlify (netlify-build.mjs)
// and Vercel (vercel.json) provide the same routes at the edge; Vite does in dev.
// Only these fixed upstream hosts are reachable, and only with GET/HEAD.
const catalogueLimit = rateLimit({
  windowMs: 60000,
  limit: 600,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many catalogue requests. Please wait a minute." },
});
// JSON catalogue APIs go through the shared cache (server/upstream-cache.mjs).
// Tenrai allows about 4 requests a second per IP, so its limiter keeps well under that.
const upstreamCache = createUpstreamCache();
const resolveTokyoInsider = createTokyoInsiderResolver({ cache: upstreamCache });
// Protected by the existing /api entrance gate. The browser never needs a
// cross-origin request to TokyoInsider, and only an indexed series URL is returned.
app.get("/api/downloads/tokyoinsider/:malId", asyncRoute(async (req, res) => {
  if (!/^\d+$/.test(req.params.malId)) return res.status(400).json({ error: "Invalid anime id." });
  // The title page already has catalogue metadata. Send it as a fallback so a
  // Tenrai outage does not hide a download link for a title the user can see.
  const hint = {
    english: req.query.english,
    romaji: req.query.romaji,
    native: req.query.native,
    format: req.query.format,
    year: req.query.year,
  };
  try {
    const download = await resolveTokyoInsider(Number(req.params.malId), hint);
    res.json({ download });
  } catch {
    // An unavailable index is not evidence that a title is absent. Fail closed:
    // the title page hides the optional link rather than guessing a destination.
    res.status(503).json({ error: "The download catalogue is unavailable right now." });
  }
}));
const CATALOGUE_UPSTREAMS = {
  "/tenrai-api": {
    base: "https://api.tenrai.org/v1",
    limiterOptions: { concurrency: 2, minIntervalMs: 300 },
    // Search and schedule answers change often; detail pages change rarely.
    ttl: (path) => (/search|season|schedule|top|random/i.test(path) ? { ttl: 3600, stale: 86400 } : { ttl: 21600, stale: 259200 }),
  },
  "/tmdb-api": {
    base: "https://api.themoviedb.org/3",
    limiterOptions: { concurrency: 6, minIntervalMs: 40 },
    ttl: () => ({ ttl: 86400, stale: 604800 }),
  },
};
for (const [prefix, up] of Object.entries(CATALOGUE_UPSTREAMS)) {
  app.use(
    prefix,
    catalogueLimit,
    asyncRoute(async (req, res) => {
      if (req.method !== "GET" && req.method !== "HEAD")
        return res.status(405).json({ error: "Method not allowed." });
      // req.url is relative to the mount point and keeps the query string.
      if (/(^|\/)\.\.(\/|$)|%2e%2e/i.test(req.url))
        return res.status(400).json({ error: "Invalid path." });
      const { ttl, stale } = up.ttl(req.path);
      try {
        const r = await upstreamCache.get({
          upstream: prefix,
          url: up.base + req.url,
          ttl,
          staleTtl: stale,
          limiterOptions: up.limiterOptions,
          headers: { Accept: req.get("Accept") || "application/json" },
        });
        res.status(r.status);
        res.set("Content-Type", r.contentType);
        res.set("Cache-Control", `public, max-age=300, s-maxage=${ttl}`);
        res.set("X-Cache", r.cache);
        res.send(r.body);
      } catch (e) {
        if (e.status === 429) {
          res.set("Retry-After", String(e.retryAfter || 30));
          return res.status(429).json({ error: "The catalogue source is busy. Please try again shortly." });
        }
        res.status(502).json({ error: "The catalogue source is unavailable right now." });
      }
    }),
  );
}
for (const [prefix, upstream] of [["/tmdb-img", "https://image.tmdb.org"]]) {
  app.use(
    prefix,
    catalogueLimit,
    asyncRoute(async (req, res) => {
      if (req.method !== "GET" && req.method !== "HEAD")
        return res.status(405).json({ error: "Method not allowed." });
      // req.url is relative to the mount point and keeps the query string.
      const r = await fetch(upstream + req.url, {
        method: req.method,
        headers: { Accept: req.get("Accept") || "*/*" },
        signal: AbortSignal.timeout(15000),
      });
      res.status(r.status);
      res.set(
        "Content-Type",
        r.headers.get("content-type") || "application/octet-stream",
      );
      res.set("Cache-Control", r.headers.get("cache-control") || "public, max-age=300");
      res.send(Buffer.from(await r.arrayBuffer()));
    }),
  );
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
if (production && process.env.SERVE_FRONTEND !== "false") {
  app.use(express.static(path.join(root, "dist")));
  app.get("/{*path}", (req, res) => {
    if (req.path.startsWith("/api/"))
      return res.status(404).json({ error: "Not found" });
    res.sendFile(path.join(root, "dist/index.html"));
  });
}
app.use((error, req, res, _next) => {
  console.error("Request failed:", error.message);
  
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }

  res.status(error.status || 502).json({
    error: error.publicMessage ? error.publicMessage : error.status === 401 || error.message?.includes("studio") || error.message?.includes("Studio") || error.message?.includes("rate limit") 
      ? error.message 
      : "The connected service is unavailable. Please try again shortly.",
  });
});

const port = Number(process.env.PORT || process.env.API_PORT || 3001);
http.listen(
  port,
  process.env.HOST || (production ? "0.0.0.0" : "127.0.0.1"),
  () =>
    console.log(
      `Crystal Tears API on ${port}; OAuth ${configured ? "configured" : "not configured"}; rooms and sessions are in-memory.`,
    ),
);