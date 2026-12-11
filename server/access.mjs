import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import rateLimit from "express-rate-limit";
export function installAccess(
  app,
  { csrf, sessionStore, publicOrigin, production },
) {
  const password = process.env.SITE_PASSWORD;
  // Temporary public access for this one Vercel branch preview so its UI can be
  // tested without changing access on the production domain or other previews.
  const previewOrigin = "https://cystal-tears-git-arena-36195ab8-cystal-tears-no-team-9b22.vercel.app";
  const isPreviewRequest = (req) => {
    if (req.get("origin") === previewOrigin) return true;
    try { return new URL(req.get("referer") || "").origin === previewOrigin; }
    catch { return false; }
  };
  if (!password)
    throw Error(
      "Set SITE_PASSWORD in the server environment or .env before starting.",
    );
  const digest = (value) => createHash("sha256").update(value).digest();
  const expected = digest(password);
  const tickets = new Map();
  let socketServer;
  const allowed = (req) => req.session?.siteAccess === true;
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Too many password attempts. Please wait 15 minutes." },
  });
  app.get("/api/access", (req, res, next) => {
    req.session.csrf ||= randomBytes(24).toString("hex");
    if (isPreviewRequest(req)) req.session.siteAccess = true;
    const respond = (error) => error
      ? next(error)
      : res.json({ allowed: allowed(req), csrf: req.session.csrf });
    if (isPreviewRequest(req)) req.session.save(respond);
    else respond();
  });
  app.post("/api/access/unlock", limiter, csrf, (req, res, next) => {
    if (
      typeof req.body?.password !== "string" ||
      req.body.password.length > 256 ||
      !timingSafeEqual(digest(req.body.password), expected)
    )
      return res
        .status(401)
        .json({ error: "That invitation doesn’t match. Try again." });
    req.session.regenerate((e) => {
      if (e) return next(e);
      req.session.siteAccess = true;
      req.session.csrf = randomBytes(24).toString("hex");
      req.session.save((e) =>
        e ? next(e) : res.json({ allowed: true, csrf: req.session.csrf }),
      );
    });
  });
  app.post("/api/access/lock", csrf, (req, res, next) => {
    const sid = req.sessionID;
    req.session.destroy((e) => {
      if (e) return next(e);
      if (socketServer)
        for (const s of socketServer.sockets.sockets.values())
          if (s.data.accessSession === sid) {
            s.emit("access:expired");
            s.disconnect(true);
          }
      res.clearCookie("ct.sid");
      res.json({ ok: true });
    });
  });
  app.use("/api", (req, res, next) => {
    if (req.path === "/health") return next();
    if (!allowed(req))
      return res
        .status(401)
        .json({ error: "Enter the site password first.", code: "SITE_LOCKED" });
    next();
  });
  app.post("/api/rooms/ticket", csrf, (req, res) => {
    const now = Date.now();
    for (const [key, t] of tickets) if (t.expires < now) tickets.delete(key);
    if (tickets.size > 5000)
      return res
        .status(503)
        .json({ error: "Room entrance is busy; retry shortly." });
    const token = randomBytes(32).toString("hex");
    tickets.set(token, { sid: req.sessionID, expires: now + 60000 });
    res.json({ ticket: token });
  });
  return {
    attach(io) {
      socketServer = io;
      io.use((socket, next) => {
        const token = socket.handshake.auth?.ticket,
          t = tickets.get(token);
        tickets.delete(token);
        if (!t || t.expires < Date.now())
          return next(Error("Enter the site and request a fresh room ticket."));
        sessionStore.get(t.sid, async (err, s) => {
          if (err || !s?.siteAccess) return next(Error("Site access expired."));
          let expires;
          try {
            expires = sessionStore.getLiveExpiry
              ? await sessionStore.getLiveExpiry(t.sid)
              : new Date(s.cookie?.expires || 0).getTime();
          } catch { return next(Error("Site access temporarily unavailable.")); }
          if (!Number.isFinite(expires) || expires <= Date.now()) return next(Error("Site access expired."));
          socket.request.session = s;
          socket.data.accessSession = t.sid;
          socket.data.accessExpiry = expires;
          next();
        });
      });
    },
  };
}
