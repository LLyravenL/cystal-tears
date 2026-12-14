// Follow mode for a player that only reports its clock and never accepts a command.
//
// AniGato / 1337Embed (Aston Martin) posts `{source:"anigato-embed", type:"time", time, duration}`
// every five seconds and after every seek. There is no play/pause/seek message and no documented
// way in, so the only steering a host page has is the URL: `?t=SECONDS` starts the frame at a
// position and beats the viewer's own saved place.
//
// That makes one-way sync possible: guests follow by reloading their frame at the host's second.
// It is deliberately conservative — a reload costs a re-resolve and a few seconds of buffer, so it
// only happens on a real jump, never on ordinary drift, and never twice in a row for the same
// position. Ordinary drift is fixed by the frame's own playback, not by us.

// A reload this far off (seconds) is worth the cost.
export const FOLLOW_JUMP = 12;
// Never reload more often than this, whatever happens.
export const FOLLOW_COOLDOWN_MS = 45000;
// If the host's clock has not moved for this long, treat the room as paused and stop steering.
export const PAUSE_WINDOW_MS = 12000;
// Small lead so the guest is not already behind when its reload finishes resolving.
export const FOLLOW_LEAD = 2;

// The embed is served from whichever host the platform currently uses, and the URL we point at is
// not always the host that answers (ani.pm redirects to anipm.pk). Trusting only `new URL(src).origin`
// silently drops every beat, which also stops the host publishing any telemetry at all.
export const ANIGATO_ORIGINS = ["https://anigato.lol", "https://1337embed.wtf", "https://anipm.pk", "https://ani.pm"];

export function isAnigatoOrigin(origin) {
  return ANIGATO_ORIGINS.includes(String(origin || "").toLowerCase());
}

export function readAnigatoTime(event, frame, origins = ANIGATO_ORIGINS) {
  if (!frame || !frame.contentWindow || event.source !== frame.contentWindow) return null;
  const allowed = origins.filter(Boolean).map((value) => String(value).toLowerCase());
  if (allowed.length && !allowed.includes(String(event.origin || "").toLowerCase())) return null;
  const data = event.data;
  if (!data || typeof data !== "object" || data.source !== "anigato-embed") return null;
  if (data.type !== "time" && data.type !== "ready") return null;
  const time = typeof data.time === "number" && Number.isFinite(data.time) && data.time >= 0 && data.time <= 86400 ? data.time : null;
  if (time === null) return null;
  const duration = typeof data.duration === "number" && Number.isFinite(data.duration) && data.duration > 0 ? data.duration : null;
  return { time, duration, type: data.type, kind: data.kind || "", episode: data.episode ?? null };
}

// The host's position projected forward to now.
export function hostTarget(telemetry, receivedAt, now = Date.now()) {
  if (!telemetry || !Number.isFinite(telemetry.time)) return null;
  const base = Number.isFinite(telemetry.serverTime) ? telemetry.serverTime : telemetry.updatedAt;
  // A zero timestamp is a real value: `receivedAt || now` would treat it as missing.
  const received = Number.isFinite(receivedAt) ? receivedAt : now;
  const age = Math.max(0, (base - telemetry.updatedAt) / 1000) + Math.max(0, (now - received) / 1000);
  return Math.min(86400, telemetry.time + (telemetry.playing === true ? age : 0));
}

// Is the host still moving? Two readings that agree to within a second after a 12s window mean the
// room is paused, and a paused room must not keep dragging guests forward.
export function hostIsStalled(previous, next, windowMs = PAUSE_WINDOW_MS) {
  if (!previous || !next || !Number.isFinite(previous.time) || !Number.isFinite(next.time)) return false;
  const elapsed = next.updatedAt - previous.updatedAt;
  if (elapsed < windowMs) return false;
  if (next.playing === false) return true;
  return Math.abs(next.time - previous.time) < 2;
}

export function shouldFollow({ current, target, lastReloadAt, now, hostSeek, cooldown = FOLLOW_COOLDOWN_MS }) {
  if (target === null || !Number.isFinite(target)) return false;
  if (lastReloadAt !== null && now - lastReloadAt < cooldown) return false;
  if (current === null || !Number.isFinite(current)) return false; // never reload on a guess
  const drift = Math.abs(current - target);
  return hostSeek ? drift > FOLLOW_JUMP : drift > FOLLOW_JUMP * 2;
}
