// Koenigsegg (anixo.buzz) publishes an event bus and accepts commands from the page that frames it.
//
//   events:   { type: "aniembed:<event>", currentTime, duration, ... }
//   commands: postMessage({ command: "play" | "pause" | "seek" | "getStatus", time }, origin)
//
// The event names are prefixed `aniembed:`, which is a different protocol from the McLaren room
// despite the shared word — the shapes below are matched exactly so the two never mix.

export const ANIXO_NS = "aniembed:";
export const ANIXO_EVENTS = new Set(["ready", "play", "pause", "timeupdate", "ended", "error", "seeked", "seeking"]);

export function anixoUrl(id, episode, variant) {
  const track = variant === "dub" ? "dub" : "sub";
  return `https://anixo.buzz/embed/ani/${encodeURIComponent(id)}/${encodeURIComponent(episode)}?track=${track}`;
}

// One message → the two facts a room or a progress bar needs.
export function readAnixoMessage(event, frame, origins = []) {
  if (!frame || !frame.contentWindow || event.source !== frame.contentWindow) return null;
  const allowed = origins.filter(Boolean).map((value) => String(value).toLowerCase());
  if (allowed.length && !allowed.includes(String(event.origin || "").toLowerCase())) return null;
  const data = event.data;
  if (!data || typeof data !== "object" || typeof data.type !== "string") return null;
  if (!data.type.startsWith(ANIXO_NS)) return null;
  const name = data.type.slice(ANIXO_NS.length);
  if (!ANIXO_EVENTS.has(name)) return null;
  const time = Number.isFinite(data.currentTime) && data.currentTime >= 0 && data.currentTime <= 86400 ? data.currentTime : null;
  const duration = Number.isFinite(data.duration) && data.duration > 0 ? data.duration : null;
  return { name, time, duration };
}

export function anixoSnapshot(state, name = "") {
  if (!state || typeof state !== "object") return null;
  const time = Number.isFinite(state.currentTime) && state.currentTime >= 0 ? state.currentTime : null;
  let playing = typeof state.paused === "boolean" ? !state.paused : null;
  if (name === "play") playing = true;
  if (name === "pause" || name === "ended") playing = false;
  if (time === null && playing === null) return null;
  return { time, playing };
}
