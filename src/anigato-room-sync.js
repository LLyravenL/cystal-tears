const MAX_TIME = 86400;
const PLAYER_EVENTS = new Set(["ready", "time", "timeupdate", "progress", "play", "pause", "seeked", "ended", "command-result"]);

export function anigatoSnapshot(value, eventName = "") {
  let message = value;
  if (typeof message === "string") {
    try { message = JSON.parse(message); } catch { return null; }
  }
  if (!message || typeof message !== "object" || Array.isArray(message)) return null;

  let data = message;
  let event = String(eventName || message.event || message.name || message.type || "").toLowerCase();
  if (message.type === "PLAYER_EVENT") {
    data = message.data;
    event = String(data?.event || "").toLowerCase();
  } else if (message.type === "PLAYER_COMMAND_RESULT" || message.name === "command-result") {
    data = message.data?.state || message.data;
    event = "command-result";
  } else if (message.type === "watching-log") {
    event = "progress";
  }
  if (!PLAYER_EVENTS.has(event)) return null;

  const state = data?.state && typeof data.state === "object" ? data.state : data;
  const rawTime = state?.time ?? state?.currentTime ?? state?.position;
  const time = typeof rawTime === "number" && Number.isFinite(rawTime) && rawTime >= 0 && rawTime <= MAX_TIME
    ? rawTime
    : null;
  let playing = typeof state?.playing === "boolean" ? state.playing
    : typeof state?.isPlaying === "boolean" ? state.isPlaying
      : typeof state?.paused === "boolean" ? !state.paused
        : typeof state?.isPaused === "boolean" ? !state.isPaused
          : typeof state?.status === "string" ? state.status.toLowerCase() === "playing" ? true
            : ["paused", "ended"].includes(state.status.toLowerCase()) ? false : null
            : null;
  if (event === "play") playing = true;
  if (event === "pause" || event === "ended") playing = false;
  return time === null && playing === null ? null : { time, playing };
}

// Anigato has no published parent-control contract. Try its observed PLAYER_EVENT
// envelope and a conventional command envelope; exact-origin checks stay in the caller.
export function anigatoCommandMessages(command, data = {}) {
  const payload = { ...data };
  return [
    { type: "PLAYER_COMMAND", data: { event: command, command, ...payload } },
    { event: "command", command, ...payload },
  ];
}

export function anigatoRoomTarget(telemetry, receivedAt, now = performance.now()) {
  if (!telemetry || !Number.isFinite(telemetry.time)) return null;
  const serverDelta = Number(telemetry.serverTime) - Number(telemetry.updatedAt);
  const serverAge = Number.isFinite(serverDelta) ? Math.max(0, serverDelta / 1000) : 0;
  const localDelta = now - receivedAt;
  const localAge = Number.isFinite(localDelta) ? Math.max(0, localDelta / 1000) : 0;
  return Math.min(MAX_TIME, telemetry.time + (telemetry.playing === true ? serverAge + localAge : 0));
}
