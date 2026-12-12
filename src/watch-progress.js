import { useEffect, useState } from "react";

const PREFIX = "ct-episode-progress-v1:";
const MAX_EPISODES = 2000;

function messageData(value) {
  if (typeof value === "string") {
    try { return JSON.parse(value); } catch { return null; }
  }
  return value && typeof value === "object" ? value : null;
}

function fractionFromState(data) {
  if (!data || typeof data !== "object") return null;
  const time = data.time ?? data.currentTime ?? data.position;
  const duration = data.duration ?? data.durationSeconds;
  if (typeof time !== "number" || !Number.isFinite(time) || time < 0 ||
      typeof duration !== "number" || !Number.isFinite(duration) || duration <= 0 || duration > 86400) return null;
  return Math.max(0, Math.min(1, time / duration));
}

const PLAYER_EVENTS = new Set(["time", "timeupdate", "progress", "play", "pause", "seeked", "ended"]);

// This source does not publish a payload schema, so accept the common player-event
// envelopes while still requiring the exact iframe origin and source.
function anigatoProgress(message) {
  if (!message || typeof message !== "object") return null;
  if (message.type === "watching-log") return fractionFromState(message);
  if (message.type === "PLAYER_EVENT") {
    const data = message.data;
    if (!data || !PLAYER_EVENTS.has(String(data.event || "").toLowerCase())) return null;
    return fractionFromState(data);
  }
  const event = String(message.event ?? message.name ?? message.type ?? "").toLowerCase();
  if (!PLAYER_EVENTS.has(event)) return null;
  return fractionFromState(message.data?.state || message.data || message);
}

// A bar represents a real player position, never the fact that an episode was opened.
export function progressFromMessage(event, frame, origin, protocol = "aniembed") {
  if (!frame || !origin || event.source !== frame.contentWindow || event.origin !== origin) return null;
  const message = messageData(event.data);
  if (protocol === "anigato") return anigatoProgress(message);
  if (protocol !== "aniembed" || !message || message.source !== "aniembed" ||
      (message.version !== undefined && message.version !== 1) ||
      !PLAYER_EVENTS.has(message.name)) return null;
  return fractionFromState(message.data?.state || message.data);
}

export function readWatchProgress(id, storage) {
  if (!id || !storage) return {};
  try {
    const value = JSON.parse(storage.getItem(PREFIX + id) || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([episode, fraction]) =>
      /^\d+$/.test(episode) && Number(episode) > 0 && Number(episode) <= MAX_EPISODES &&
      typeof fraction === "number" && Number.isFinite(fraction) && fraction >= 0 && fraction <= 1));
  } catch { return {}; }
}

function storageForProgress() {
  try { return window.localStorage; } catch { return null; }
}

export function useEpisodeProgress({ animeId, episode, protocol, special, src, frameRef }) {
  const [progress, setProgress] = useState(() => readWatchProgress(animeId, storageForProgress()));
  useEffect(() => { setProgress(readWatchProgress(animeId, storageForProgress())); }, [animeId]);
  useEffect(() => {
    if (!animeId || special || !protocol || !src) return undefined;
    let origin;
    try { origin = new URL(src).origin; } catch { return undefined; }
    const receive = (event) => {
      const fraction = progressFromMessage(event, frameRef.current?.querySelector("iframe"), origin, protocol);
      if (fraction === null || !Number.isInteger(episode) || episode < 1 || episode > MAX_EPISODES) return;
      setProgress((previous) => {
        if (previous[episode] === fraction) return previous;
        const next = { ...previous, [episode]: fraction };
        try { storageForProgress()?.setItem(PREFIX + animeId, JSON.stringify(next)); } catch { /* storage is optional */ }
        return next;
      });
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [animeId, episode, protocol, special, src, frameRef]);
  return progress;
}
