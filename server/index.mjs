import { sendVnShare } from "../api/share-vn.js";
import { validateVnRoomVideo, vnRoomTitle } from '../src/vn-room-catalog.js';
import { resolveVnRoomSelection } from "./vn-room.mjs";
import { loadHigurashiWalkthrough } from "./vn-walkthrough.mjs";
import { installClannadWalkthrough, loadClannadRoute } from "./clannad-walkthrough.mjs";
import "dotenv/config";
import express from "express";
import session from "express-session";
import rateLimit from "express-rate-limit";
import cors from "cors"; 
import { Server } from "socket.io";
import { createServer } from "node:http";
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Parser from "rss-parser";
import { episodeArt } from "./episode-art.mjs";
import { episodeImage } from "./episode-images.mjs";
import { installListEditor } from "./list-editor.mjs";
import { installMalSync } from "./mal-sync.mjs";
import { installKitsuBanner } from "./kitsu-banner.mjs";
import { installSproutAnalytics } from "./sprout-analytics.mjs";
import { installSproutRecommendations } from "./sprout-recommendations.mjs";
import { installHourglassBanner, installFutariBanner } from "./hourglass-banner.mjs";
import { installAccess } from "./access.mjs";
import { createAnilistGate, createCache } from "./anilist-gate.mjs";
import { openSessionStore } from "./durable-sessions.mjs";
import { installVnWalkthrough } from "./vn-walkthrough.mjs";
import { installMusic } from "./music.mjs";
import { installVndbGateway } from "./vndb-gateway.mjs";
import { installVnRequests } from "./vn-requests.mjs";
import { addStarterWishes, installWishes } from "./wishes.mjs";
import { installSettings } from "./settings-store.mjs";
import { tvmazePoster } from "./tvmaze-poster.mjs";
import { createUpstreamCache } from "./upstream-cache.mjs";
import { createMalAccountResolver } from "./mal-account.mjs";

const app = express();
const http = createServer(app);
const production = process.env.NODE_ENV === "production";
const publicOrigin = (process.env.PUBLIC_ORIGIN || "http://localhost:5173").replace(/\/$/, "");
const redirectUri = publicOrigin + "/api/auth/callback";
const malRedirectUri = publicOrigin + "/api/mal-auth/callback";
const malOAuthConfigured = !!process.env.MAL_CLIENT_ID;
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

// Wishes may carry photos, so only the wish route takes a larger body. Everything else keeps the 24kb limit.
const smallJson = express.json({ limit: "24kb" });
const wishJson = express.json({ limit: "8mb" });
app.use((req, res, next) => (req.method === "POST" && req.path === "/api/wishes" ? wishJson : smallJson)(req, res, next));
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
// A configured durable Redis/Valkey store survives instance replacement; the
// local file remains a development fallback, not durable on ephemeral hosts.
const sessions = await openSessionStore({ production, log: (message) => console.warn(message) });
const sessionStore = sessions.store;
// The cookie-signing secret must survive restarts, or every sign-in dies whenever the
// server redeploys or wakes up. An explicit SESSION_SECRET always wins; without one, a
// secret kept in the durable store is reused (created there on first boot).
let sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret && sessions.client) {
  try {
    sessionSecret = await sessions.client.get("ct:session-secret");
    if (!sessionSecret) {
      sessionSecret = randomBytes(32).toString("hex");
      await sessions.client.set("ct:session-secret", sessionSecret);
    }
  } catch { sessionSecret = null; }
}
const sessionMiddleware = session({
  store: sessionStore,
  name: "ct.sid",
  secret: sessionSecret || process.env.SESSION_SECRET || randomBytes(32).toString("hex"),
  resave: false,
  saveUninitialized: false,
  // A month-long cookie that refreshes on use: signing in once should survive deploys, tab
  // switches and the weekend, which is what "automatic login" means to anyone using the site.
  rolling: true,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: production && publicOrigin.startsWith("https:"),
    maxAge: 30 * 86400000,
  },
});
app.use(sessionMiddleware);
// Finish accepting requests before closing the configured session store.
let shuttingDown = false;
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const deadline = setTimeout(() => process.exit(1), 10000);
    deadline.unref();
    http.close(async () => {
      try { await sessions.close(); } catch { process.exitCode = 1; }
      clearTimeout(deadline);
      process.exit(process.exitCode || 0);
    });
    http.closeIdleConnections?.();
  });
}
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
async function anilist(query, variables = {}, token, lane = "interactive") {
  // Interactive calls (sign-in, profile, save) go first; the For You crawl is "background" and
  // may only use its own slice of the budget.
  await anilistGate.acquire(lane);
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
    const retryAfter = Math.min(Math.max(Number(r.headers.get("retry-after")) || 60, 1), 65);
    anilistGate.backOff(retryAfter);
    throw Object.assign(new Error("AniList rate limit reached. Please try again in a minute."), { status: 429, retryAfter, publicMessage: "AniList rate limit reached. Please try again in a minute." });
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
// the last known answer when AniList is busy. AniList allows 90 requests a minute, and 30 while
// it is degraded, so the ceiling here is the degraded one: the site never spends a request
// AniList would refuse, and never makes a person queue behind a budget smaller than the one the
// site is actually given. The disk cache below means most answers never reach this at all.
const anilistGate = createAnilistGate({
  maxPerWindow: Number(process.env.ANILIST_MAX_PER_MINUTE) || 30,
  backgroundMaxPerWindow: Number(process.env.ANILIST_BACKGROUND_PER_MINUTE) || 10,
  interactiveReserve: Number(process.env.ANILIST_INTERACTIVE_RESERVE) || 8,
});
// Catalogue answers are cached for six hours instead of fifteen minutes: a cover, a title, a
// description or a relation does not change between two visits to the same page, and every
// request the cache answers is one AniList request nobody has to spend. Profile lists keep their
// short window because those really do change while someone is using AniList.
const PUBLIC_TTL_MS = Number(process.env.ANILIST_CACHE_TTL_MS) || 6 * 3600000;
const PROFILE_TTL_MS = Number(process.env.ANILIST_PROFILE_TTL_MS) || 180000;
// The cache also lives on disk, so a restart (a deploy, or a host that sleeps when idle) starts
// warm instead of spending the shared budget again on titles it already had. Expired entries stay
// readable, which is how a rate-limited AniList still shows pictures instead of an error.
const cached = createCache({
  max: Number(process.env.ANILIST_CACHE_MAX) || 800,
  file: process.env.ANILIST_CACHE_FILE || ".anilist-cache.json",
  log: (message) => console.warn(message),
});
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
    // so it is cached for 3 minutes instead of 15. "Refresh" sends X-Fresh to skip a fresh copy.
    // A cached answer is what makes signing in free: it costs no AniList request at all.
    const isProfileList =
      typeof variables.name === "string" && /MediaListCollection\s*\(\s*userName/.test(query);
    // A browser says "background" for prefetching (the For You crawl). Anything else — signing in,
    // loading a profile, a person waiting on a screen — takes the interactive lane.
    const lane = req.get("X-Anilist-Lane") === "background" ? "background" : "interactive";
    const data = await cached(
      "public-" + JSON.stringify({ query, variables }),
      isProfileList ? PROFILE_TTL_MS : PUBLIC_TTL_MS,
      () => anilist(query, variables, undefined, lane),
      { force: isProfileList && req.get("X-Fresh") === "1" },
    );
    res.json({ data });
  }),
);
installVnWalkthrough(app, { cached, asyncRoute });
installClannadWalkthrough(app, { cached, asyncRoute });
installListEditor(app, { csrf, authenticated, anilist, asyncRoute });
installMalSync(app, { csrf, asyncRoute, redirectUri: malRedirectUri, publicOrigin, log: (message) => console.warn(message) });
installKitsuBanner(app, { cached, asyncRoute });
// The music room: one live anime radio, its DJ artwork and the cover art for whatever is playing.
installMusic(app, { cached, anilist, asyncRoute, log: (message) => console.warn(message) });

// Visual Novels: the archive is read here so old phones never have to reach api.vndb.org.
installVndbGateway(app, { log: (message) => console.warn(message) });
installVnRequests(app, { log: (message) => console.warn(message), csrf });
installWishes(app, { csrf, safeEqual, redis: sessions.client, log: (message) => console.warn(message) });
installSettings(app, { csrf, authenticated, redis: sessions.client, log: (message) => console.warn(message) });
if (sessions.client) addStarterWishes(sessions.client).catch(() => console.warn("The starter wishes could not be added."));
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
installHourglassBanner(app);
installFutariBanner(app);
installSproutRecommendations(app);
installSproutAnalytics(app);

const getEpisodeArt = (id, meta) =>
  cached("episode-art-anilist-v1-" + id + "-" + JSON.stringify(meta), 3600000, () => episodeArt(id, meta, { anilist }));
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
  res.json({ ok: true, rooms: "ephemeral", storage: sessions.kind, oauthConfigured: configured, malOAuthConfigured, publicOrigin }),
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
  const requestedAnimeId = typeof req.query.animeId === "string" ? req.query.animeId : "";
  const animeId = /^\d{1,7}$/.test(requestedAnimeId) && Number(requestedAnimeId) <= 1_000_000
    ? Number(requestedAnimeId)
    : 0;
  req.session.oauth = { state, created: Date.now(), animeId };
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
    if (req.query.error) {
      const cancelledTarget = Number.isInteger(attempt?.animeId) && attempt.animeId > 0
        ? `/?anime=${attempt.animeId}&openSync=1`
        : "/?auth=cancelled";
      return res.redirect(publicOrigin + cancelledTarget);
    }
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
    const malSession = Object.fromEntries(
      ["malToken", "malRefreshToken", "malTokenExpiresAt", "malViewer"]
        .filter((key) => req.session[key] !== undefined)
        .map((key) => [key, req.session[key]]),
    );
    await new Promise((resolve, reject) =>
      req.session.regenerate((e) => (e ? reject(e) : resolve())),
    );
    req.session.siteAccess = enteredSite;
    Object.assign(req.session, malSession);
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
    const successTarget = Number.isInteger(attempt?.animeId) && attempt.animeId > 0
      ? `/?anime=${attempt.animeId}&openSync=1`
      : "/?auth=success";
    res.redirect(publicOrigin + successTarget);
  }),
);
app.post("/api/auth/imports", csrf, authenticated, (req, res) => {
  req.session.importEnabled = req.body.enabled === true;
  delete req.session.library;
  res.json({ enabled: req.session.importEnabled });
});
app.post("/api/auth/logout", csrf, (req, res, next) => {
  const entered = req.session.siteAccess;
  const malSession = Object.fromEntries(
    ["malToken", "malRefreshToken", "malTokenExpiresAt", "malViewer"]
      .filter((key) => req.session[key] !== undefined)
      .map((key) => [key, req.session[key]]),
  );
  req.session.regenerate((e) => {
    if (e) return next(e);
    req.session.siteAccess = entered;
    Object.assign(req.session, malSession);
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
    const query = `query($id:Int){MediaListCollection(userId:$id,type:ANIME){lists{name status isCustomList entries{id status score(format:POINT_10_DECIMAL) progress repeat updatedAt media{id title{english romaji} coverImage{extraLarge large medium} bannerImage episodes format seasonYear averageScore genres status isAdult}}}}}`;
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
import { isExcludedNewsArticle } from "./news-filter.mjs";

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
          .filter((x) => x.url && !isExcludedNewsArticle(x)),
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
// Servers whose room player reports its own clock, so the room can follow the host. Everything else
// only shares the anime/episode/server selection.
// Mehari: providers whose room player can be driven by the host. Pagani and McLaren speak to their
// frames directly; a part-based title is a YouTube player we own, so it reports a part and a clock the
// host can hand to every guest.
const SYNCED_PROVIDERS = new Set(["mclaren", "porsche", "pagani", "koenigsegg"]);
// A part-based title has no provider of its own, so the selection names it. Both shapes are accepted.
const PART_PROVIDERS = new Set(["pagani"]);
const rooms = new Map();
const allowedProviders = new Set([
  "mclaren", "koenigsegg", "bugatti", "astonmartin", "pagani", "hennessey", "porsche", "ferrari",
]);
// Room codes are supercar names. A name already held by an open room gets "-1", "-2", and so on.
export const ROOM_NAMES = [
  "FERRARI-SF90", "FERRARI-LAFERRARI", "MCLAREN-720S", "MCLAREN-P1", "KOENIGSEGG-JESKO",
  "KOENIGSEGG-REGERA", "BUGATTI-CHIRON", "BUGATTI-DIVO", "PAGANI-HUAYRA", "PAGANI-ZONDA",
  "ASTON-VALKYRIE", "ASTON-ONE77", "HENNESSEY-VENOM", "PORSCHE-918", "PORSCHE-CGT",
  "LAMBO-REVUELTO", "LAMBO-AVENTADOR", "RIMAC-NEVERA", "SSC-TUATARA", "FERRARI-ENZO",
];
export function roomId(isOpen = (code) => rooms.has(code)) {
  const base = ROOM_NAMES[randomInt(ROOM_NAMES.length)];
  if (!isOpen(base)) return base;
  for (let n = 1; ; n += 1) {
    const candidate = `${base}-${n}`;
    if (!isOpen(candidate)) return candidate;
  }
}
// A profile picture is only accepted as a plain https address, so a pasted link can never
// smuggle in a script or a data URI. Both AniList and MyAnimeList serve their avatars this way.
const safeAvatar = (value) => {
  const href = safeURL(String(value || "").trim());
  return href.length <= 400 && href.startsWith("https://") ? href : "";
};
const roomAccounts = new Set(["anilist", "mal"]);
// Who someone is in a room: the signed-in AniList viewer always wins, otherwise the
// identity the client sent along with the join (a connected AniList/MyAnimeList profile).
function member(socket, data = {}) {
  const user = socket.request.session?.viewer;
  return {
    id: socket.id,
    name: user?.name || smallText(data.name, 28) || "Guest",
    avatar: user?.avatar?.medium || user?.avatar?.large || safeAvatar(data.avatar),
    authenticated: !!user,
    provider: user ? "anilist" : roomAccounts.has(data.account) ? data.account : "",
  };
}
function stateFor(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    members: [...room.members.values()],
    selection: room.selection,
    playback: room.playback,
    screenShare: room.screenShare || null,
    messages: room.messages,
    telemetry: room.telemetry || null,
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
    const vn = value.vn ? validateVnRoomVideo(value.vn,id) : null;
    const startTime = Number.isFinite(value.startTime) ? Math.max(0,Math.min(86400,Math.floor(value.startTime))) : 0;
    return { type: "youtube", videoId: id, title: vn ? vnRoomTitle(vn.vnId).title : "YouTube watch party", ...(vn ? {vn,startTime} : {}) };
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
    // Kept so the room can tell a video list (synced by parts) from a third-party embed.
    ...(value.videoList === true ? { videoList: true } : {}),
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
    room.screenShare = null;
  } else if (room.screenShare?.hostId === socket.id) {
    room.screenShare = null;
  }
  if (!room.members.size) {
    room.emptyAt = Date.now();
  } else broadcast(room);
}
io.on("connection", (socket) => {
  socket.data.events = [];
  socket.data.rtcEvents = [];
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
        Promise.resolve(fn(data, (result) => {
          if (typeof ack === "function") ack(result);
        })).catch(e=>{if(typeof ack === "function")ack({error:e.message});});
      } catch (e) {
        if (typeof ack === "function") ack({ error: e.message });
      }
    });
  event("room:create", (data, ack) => {
    if (rooms.size >= 200) throw new Error("Rooms are full. Try again later.");
    depart(socket);
    const code = roomId();
    const room = {
      code, hostId: socket.id, members: new Map([[socket.id, member(socket, data)]]),
      selection: null, playback: { playing: false, time: 0, updatedAt: Date.now() },
      messages: [], createdAt: Date.now(),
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
    room.members.set(socket.id, member(socket, data));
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
    const request = room.selectionRequest = (room.selectionRequest || 0) + 1;
    let selection = normalizeSelection(data);
    if(selection.vn){
      let deadline;
      try {
        selection = await Promise.race([
          resolveVnRoomSelection(selection,{
            clannad:route=>cached(`vn-clannad-${route.id}-v1`,6*3600000,()=>loadClannadRoute(route)),
            higurashi:()=>cached('vn-higurashi-walkthrough-v1',6*3600000,()=>loadHigurashiWalkthrough()),
          }),
          new Promise((_,reject)=>{deadline=setTimeout(()=>reject(Error('Episode metadata unavailable. Please retry.')),80000);}),
        ]);
      } finally { clearTimeout(deadline); }
    }
    // Metadata can arrive after a newer choice, departure, or host transfer.
    if(rooms.get(socket.data.room)!==room||room.hostId!==socket.id||room.selectionRequest!==request)
      throw Error('Selection superseded. Please choose again.');
    room.selectionRevision = (room.selectionRevision || 0) + 1;
    room.selection = {...selection,revision:room.selectionRevision};
    room.telemetry = null;
    if (room.selection.type !== "anime" || room.selection.provider !== "porsche")
      room.screenShare = null;
    room.playback = { playing: false, time: room.selection.startTime || 0, updatedAt: Date.now() };
    broadcast(room);
    ack({ ok: true });
  });
  event("room:screenshare", (data, ack) => {
    const room = rooms.get(socket.data.room);
    if (!room || room.hostId !== socket.id || room.selection?.type !== "anime" || room.selection.provider !== "porsche")
      throw new Error("Screen sharing is only available to the room host on Porsche.");
    room.screenShare = data?.active === true ? { active: true, hostId: socket.id } : null;
    broadcast(room);
    ack({ ok: true });
  });
  socket.on("rtc:signal", (data = {}, ack = () => {}) => {
    try {
      const now = Date.now();
      if (now > socket.data.accessExpiry) {
        socket.emit("access:expired");
        socket.disconnect(true);
        return;
      }
      socket.data.rtcEvents = socket.data.rtcEvents.filter((t) => t > now - 10000);
      if (socket.data.rtcEvents.length >= 300) throw new Error("Too many WebRTC signals.");
      socket.data.rtcEvents.push(now);
      const room = rooms.get(socket.data.room);
      const to = typeof data.to === "string" ? data.to : "";
      if (!room || !to || to === socket.id || !room.members.has(to))
        return typeof ack === "function" ? ack({ error: "Peer not in room." }) : undefined;
      if (socket.id !== room.hostId && to !== room.hostId)
        return typeof ack === "function" ? ack({ error: "Only host and guests may signal." }) : undefined;
      if (!data.signal || typeof data.signal !== "object" || Array.isArray(data.signal))
        return typeof ack === "function" ? ack({ error: "Invalid signal." }) : undefined;
      if (JSON.stringify(data.signal).length > 16384)
        return typeof ack === "function" ? ack({ error: "Signal too large." }) : undefined;
      io.to(to).emit("rtc:signal", { from: socket.id, signal: data.signal });
      if (typeof ack === "function") ack({ ok: true });
    } catch (e) {
      if (typeof ack === "function") ack({ error: e.message });
    }
  });
  event("room:playback", (data, ack) => {
    const room = rooms.get(socket.data.room);
    if (!room || room.hostId !== socket.id || room.selection?.type !== "youtube")
      throw new Error("Only the host can synchronize YouTube playback.");
    if(room.selection.vn && (data.videoId !== room.selection.videoId || data.revision !== room.selection.revision))throw Error("Playback belongs to an earlier episode.");
    const time = Number(data.time);
    if (!Number.isFinite(time) || time < 0 || time > 86400)
      throw new Error("Invalid playback time.");
    // A part-based title has no single video id; the part the host is on is what guests follow, and it
    // is validated the same way a time is.
    const part = Number(data.part);
    room.playback = {
      videoId: room.selection.videoId,
      revision: room.selection.revision,
      ...(Number.isInteger(part) && part >= 0 && part < 64 ? { part } : {}),
      playing: data.playing === true,
      ended: data.ended === true && data.playing !== true,
      time,
      updatedAt: Date.now(),
    };
    io.to(room.code).emit("room:playback", { ...room.playback, serverTime: Date.now() });
    ack({ ok: true });
  });
  event("room:telemetry", (data, ack) => {
    const room = rooms.get(socket.data.room), sel = room?.selection;
    if (!room || room.hostId !== socket.id || sel?.type !== "anime")
      throw Error("Only the room host can publish playback.");
    // A video-list title (parts, or one video per episode) is the YouTube player we own, and it is
    // synced like the rest: the host publishes which part it is on and where its clock is.
    const videoList = sel.videoList === true;
    if (!videoList && !SYNCED_PROVIDERS.has(sel.provider))
      throw Error("Only this provider’s room host can publish progress.");
    // Exactly the fields the message carries: the part player sends a part and a clock, the other
    // providers send their episode fields. Checking all five used to reject every part-player message.
    if (data.animeId !== sel.animeId || data.episode !== sel.episode) {
      throw Error("Progress does not match the room selection.");
    }
    if (data.variant !== undefined && data.variant !== sel.variant) {
      throw Error("Progress does not match the room selection.");
    }
    if (typeof data.time !== "number" || !Number.isFinite(data.time) || data.time < 0 || data.time > 86400)
      throw Error("Invalid position.");
    if (room.telemetry && Date.now() - room.telemetry.updatedAt < 400)
      return ack({ ok: true });
    const part = Number(data.part);
    room.telemetry = {
      time: data.time,
      playing: typeof data.playing === "boolean" ? data.playing : null,
      ...(Number.isInteger(part) && part >= 0 && part < 64 ? { part } : {}),
      ...(data.ended === true ? { ended: true } : {}),
      updatedAt: Date.now(),
      serverTime: Date.now(),
    };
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
      provider: who.provider || "",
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
const resolveMalAccount = createMalAccountResolver({ cache: upstreamCache });
// Public, read-only MAL username profiles. No MAL password or OAuth token is requested.
app.get("/api/mal/account/:username", asyncRoute(async (req, res) => {
  try {
    const account = await resolveMalAccount(req.params.username);
    if (req.query.avatarDebug === "1") {
      const { avatarDiagnostics = {}, user } = account;
      return res.json({ avatar: user?.avatar?.large || "", ...avatarDiagnostics });
    }
    res.json({ user: account.user, entries: account.entries });
  } catch (error) {
    if (error.publicMessage) throw error;
    const message = error.status === 429
      ? "MyAnimeList is busy right now. Please try again in a moment."
      : "MyAnimeList is temporarily unavailable. Please try again shortly.";
    throw Object.assign(new Error(message), { status: error.status || 502, publicMessage: message });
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
    // A title is searched under up to six names at once (two searches each); one wave is enough.
    limiterOptions: { concurrency: 12, minIntervalMs: 40 },
    ttl: () => ({ ttl: 86400, stale: 604800 }),
  },
  "/klipy-api": {
    base: "https://api.klipy.com",
    limiterOptions: { concurrency: 4, minIntervalMs: 60 },
    // GIF search moves fast; a short cache keeps the shared upstream budget calm.
    ttl: () => ({ ttl: 300, stale: 3600 }),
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
// Link-preview crawlers do not have a site session; serve public metadata first.
app.get("/share/vn/:id", (req, res) => sendVnShare(req, res, publicOrigin));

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
  // A busy AniList tells the browser when to come back, so a phone does not retry into the same
  // wall. The cache serves a stale copy whenever it has one, so this only reaches a first visit.
  if (error.status === 429) res.setHeader("Retry-After", String(error.retryAfter || 30));
  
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

// Keep-alive: Render's free tier spins idle services down after ~15 minutes and
// booting takes about a minute, which reads as "the site is broken" until the
// service URL is opened directly. Ping our own public health route every 10
// minutes so the instance stays ahead of the idle timer. Render injects
// RENDER_EXTERNAL_URL automatically; KEEP_ALIVE_URL overrides it elsewhere.
const keepAliveUrl = (process.env.KEEP_ALIVE_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\/+$/, "");
if (keepAliveUrl) {
  const pingSelf = () => {
    fetch(`${keepAliveUrl}/api/health`, { signal: AbortSignal.timeout(45000) }).catch(() => {});
  };
  const keepAliveTimer = setInterval(pingSelf, 10 * 60 * 1000);
  keepAliveTimer.unref?.();
}

const port = Number(process.env.PORT || process.env.API_PORT || 3001);
http.listen(
  port,
  process.env.HOST || (production ? "0.0.0.0" : "127.0.0.1"),
  () =>
    console.log(
      `Crystal Tears API on ${port}; AniList OAuth ${configured ? "configured" : "not configured"}; MAL OAuth ${malOAuthConfigured ? "configured" : "not configured"}; sessions: ${sessions.kind}; rooms are in-memory.`,
    ),
);