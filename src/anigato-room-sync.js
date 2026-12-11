const MAX_TIME = 86400;

export function anigatoRoomTime(eventData, frame, origin, currentWindow) {
  if (!frame || !origin || eventData.source !== frame.contentWindow || eventData.origin !== origin) return null;
  let message = eventData.data;
  if (typeof message === "string") {
    try { message = JSON.parse(message); } catch { return null; }
  }
  if (!message || typeof message !== "object" || Array.isArray(message)
      || message.source !== "anigato-embed" || message.type !== "time") return null;
  const state = message.data && typeof message.data === "object" ? message.data : message;
  const time = state.time ?? state.currentTime ?? state.position;
  if (typeof time !== "number" || !Number.isFinite(time) || time < 0 || time > MAX_TIME) return null;
  const playing = typeof state.playing === "boolean" ? state.playing
    : typeof state.isPlaying === "boolean" ? state.isPlaying
      : typeof state.paused === "boolean" ? !state.paused : null;
  return { time, playing };
}

export function anigatoHostTarget(telemetry) {
  if (!telemetry || !Number.isFinite(telemetry.time)) return null;
  const elapsed = Number.isFinite(telemetry.serverTime) && Number.isFinite(telemetry.updatedAt)
    ? Math.max(0, (telemetry.serverTime - telemetry.updatedAt) / 1000)
    : 0;
  return Math.min(MAX_TIME, telemetry.time + (telemetry.playing === true ? elapsed : 0));
}

// With no play-state event, compare the host's move with wall-clock time. This
// catches explicit backwards/forward seeks but doesn't reload a paused guest.
export function anigatoHostJumped(previous, next) {
  if (!previous || !next || !Number.isFinite(previous.time) || !Number.isFinite(next.time)) return false;
  const elapsed = Number.isFinite(previous.serverTime) && Number.isFinite(next.serverTime)
    ? Math.max(0, (next.serverTime - previous.serverTime) / 1000)
    : Math.max(0, (next.updatedAt - previous.updatedAt) / 1000);
  const delta = next.time - previous.time;
  return delta < -2 || delta > elapsed + 3.5;
}

export function anigatoSourceAt(src, time) {
  try {
    const url = new URL(src);
    url.searchParams.set("t", String(Math.max(0, Math.floor(time))));
    return url.href;
  } catch { return src; }
}
