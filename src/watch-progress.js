import { useEffect, useState } from "react";

const PREFIX = "ct-episode-progress-v1:";
const MAX_EPISODES = 2000;

// A bar represents a real player position, never the fact that an episode was opened.
export function progressFromMessage(event, frame, origin) {
  if (!frame || !origin || event.source !== frame.contentWindow || event.origin !== origin) return null;
  const message = event.data;
  if (!message || message.source !== "aniembed" || (message.version !== undefined && message.version !== 1) ||
      !["progress", "play", "pause", "seeked", "ended"].includes(message.name)) return null;
  const data = message.data?.state || message.data;
  if (!data || typeof data !== "object") return null;
  const time = data.time ?? data.currentTime ?? data.position;
  const duration = data.duration ?? data.durationSeconds;
  if (typeof time !== "number" || !Number.isFinite(time) || time < 0 ||
      typeof duration !== "number" || !Number.isFinite(duration) || duration <= 0 || duration > 86400) return null;
  return Math.max(0, Math.min(1, time / duration));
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

export function useEpisodeProgress({ animeId, episode, provider, special, src, frameRef }) {
  const [progress, setProgress] = useState(() => readWatchProgress(animeId, storageForProgress()));
  useEffect(() => { setProgress(readWatchProgress(animeId, storageForProgress())); }, [animeId]);
  useEffect(() => {
    if (!animeId || special || provider !== "mclaren" || !src) return undefined;
    let origin;
    try { origin = new URL(src).origin; } catch { return undefined; }
    const receive = (event) => {
      const fraction = progressFromMessage(event, frameRef.current?.querySelector("iframe"), origin);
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
  }, [animeId, episode, provider, special, src, frameRef]);
  return progress;
}
