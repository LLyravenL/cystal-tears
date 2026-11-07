// Session storage that survives a restart.
//
// express-session's MemoryStore forgets every session the moment the process stops, so each
// deploy (or a host that sleeps when idle) signs everyone out — which is exactly what "I don't
// get automatic login any more" looks like from the outside. This store keeps sessions in a small
// JSON file, written atomically and debounced, and degrades to memory if the disk is read-only.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import session from "express-session";

export function createFileSessionStore({
  file = process.env.SESSION_FILE || ".sessions.json",
  now = () => Date.now(),
  maxAgeMs = 30 * 86400000,
  writeDelayMs = 250,
  log = () => {},
} = {}) {
  const store = new session.Store();
  const sessions = new Map();

  const load = () => {
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8"));
      for (const [sid, entry] of Object.entries(parsed || {})) {
        if (entry && entry.session && Number(entry.expires) > now()) sessions.set(sid, entry);
      }
    } catch {
      // No file yet, or it is unreadable: start empty rather than crash.
    }
  };
  load();

  let timer = null;
  const flush = () => {
    timer = null;
    try {
      const out = {};
      for (const [sid, entry] of sessions) {
        if (Number(entry.expires) > now()) out[sid] = entry;
      }
      const temp = `${file}.tmp`;
      writeFileSync(temp, JSON.stringify(out));
      renameSync(temp, file); // atomic: a crash mid-write cannot corrupt the store
    } catch (error) {
      log(`session store could not write ${file}: ${error.message}`);
    }
  };
  const schedule = () => {
    if (timer) return;
    timer = setTimeout(flush, writeDelayMs);
    if (typeof timer.unref === "function") timer.unref();
  };

  const expiresOf = (sess) => {
    const cookieExpiry = sess?.cookie?.expires ? new Date(sess.cookie.expires).getTime() : 0;
    return cookieExpiry || now() + maxAgeMs;
  };

  store.get = (sid, done) => {
    const entry = sessions.get(sid);
    if (!entry || Number(entry.expires) <= now()) {
      sessions.delete(sid);
      done(null, null);
      return;
    }
    done(null, entry.session);
  };
  store.set = (sid, sess, done) => {
    sessions.set(sid, { session: sess, expires: expiresOf(sess) });
    schedule();
    if (done) done(null);
  };
  store.touch = (sid, sess, done) => store.set(sid, sess, done);
  store.destroy = (sid, done) => {
    sessions.delete(sid);
    schedule();
    if (done) done(null);
  };
  store.all = (done) => {
    const out = {};
    for (const [sid, entry] of sessions) {
      if (Number(entry.expires) > now()) out[sid] = entry.session;
    }
    done(null, out);
  };
  store.length = (done) => {
    let count = 0;
    for (const entry of sessions.values()) if (Number(entry.expires) > now()) count += 1;
    done(null, count);
  };
  store.clear = (done) => {
    sessions.clear();
    schedule();
    if (done) done(null);
  };
  store.close = () => {
    if (timer) clearTimeout(timer);
    flush();
  };
  store.file = file;
  return store;
}
