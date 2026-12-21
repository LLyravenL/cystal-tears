// Koenigsegg (anixo.buzz) publishes an event bus and accepts commands from the page that frames it.
//
//   events:   { type: "aniembed:<event>", currentTime, duration, ... }
//   commands: postMessage({ command: "play" | "pause" | "seek" | "getStatus", time }, origin)
//
// The event names are prefixed `aniembed:`, which is a different protocol from the McLaren room
// despite the shared word — the shapes below are matched exactly so the two never mix.

export const ANIXO_NS = "aniembed:";
// The document can be served from a host other than the one in the URL, the way Pagani's player
// redirects (ani.pm -> anipm.pk). Trusting only `new URL(src).origin` drops every message and the
// room sits silent with nothing to explain it.
export const ANIXO_ORIGINS = ["https://anixo.buzz", "https://www.anixo.buzz", "https://anixo.online", "https://player.anixo.online"];
export const ANIXO_EVENTS = new Set(["ready", "play", "pause", "timeupdate", "ended", "error", "seeked", "seeking"]);

export function isAnixoOrigin(origin) {
  return ANIXO_ORIGINS.includes(String(origin || "").toLowerCase());
}

export function anixoUrl(id, episode, variant) {
  const track = variant === "dub" ? "dub" : "sub";
  return `https://anixo.buzz/embed/ani/${encodeURIComponent(id)}/${encodeURIComponent(episode)}?track=${track}&server=3`;
}

// One message → the two facts a room or a progress bar needs.
export function readAnixoMessage(event, frame, origins = []) {
  if (!frame || !frame.contentWindow || event.source !== frame.contentWindow) return null;
  const allowed = origins.filter(Boolean).map((value) => String(value).toLowerCase());
  if (allowed.length && !allowed.includes(String(event.origin || "").toLowerCase())) return null;
  const data = event.data;
  if (!data || typeof data !== "object") return null;
  // Two documented shapes: the `aniembed:` prefixed type, and the engine's own `source:"jwplayer"`
  // envelope. Either is accepted; nothing else is.
  let name = "";
  if (typeof data.type === "string" && data.type.startsWith(ANIXO_NS)) name = data.type.slice(ANIXO_NS.length);
  else if (data.source === "jwplayer" && typeof data.event === "string") name = data.event;
  if (!name || !ANIXO_EVENTS.has(name)) return null;
  const time = Number.isFinite(data.currentTime) && data.currentTime >= 0 && data.currentTime <= 86400 ? data.currentTime : null;
  const duration = Number.isFinite(data.duration) && data.duration > 0 ? data.duration : null;
  return { name, time, duration };
}

export function anixoSnapshot(state, name = "") {
  if (!state || typeof state !== "object") return null;
  const raw = Number.isFinite(state.currentTime) ? state.currentTime : state.time;
  const time = Number.isFinite(raw) && raw >= 0 ? raw : null;
  let playing = typeof state.paused === "boolean" ? !state.paused : null;
  if (name === "play") playing = true;
  if (name === "pause" || name === "ended") playing = false;
  if (time === null && playing === null) return null;
  return { time, playing };
}
