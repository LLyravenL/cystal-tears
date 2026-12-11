const MAX_TIME = 86400;

export function anixoPlayerEvent(event, frame, origin) {
  if (!frame || !origin || event.origin !== origin || event.source !== frame.contentWindow) return null;
  const message = event.data;
  if (!message || typeof message !== "object" || Array.isArray(message)) return null;
  if (message.type === "aniembed:ended") return { type: "ended" };
  if (message.type !== "aniembed:play") return null;
  const time = message.currentTime;
  if (typeof time !== "number" || !Number.isFinite(time) || time < 0 || time > MAX_TIME) return null;
  return { type: "play", time };
}

export function anixoHostTarget(telemetry, now = Date.now()) {
  if (!telemetry || !Number.isFinite(telemetry.time)) return null;
  const updatedAt = Number(telemetry.updatedAt);
  const age = Number.isFinite(updatedAt) ? Math.max(0, (now - updatedAt) / 1000) : 0;
  return Math.min(MAX_TIME, telemetry.time + (telemetry.playing === true ? age : 0));
}

// The snippet documents iframe-to-page events, not page-to-iframe controls. Try
// the symmetric command names as a guarded best-effort attempt; unsupported messages are ignored.
export function anixoGuestCommands(time) {
  if (!Number.isFinite(time) || time < 0 || time > MAX_TIME) return [];
  return [
    { type: "aniembed:seek", currentTime: time },
    { type: "aniembed:play", currentTime: time },
  ];
}
