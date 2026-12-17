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

// The embedded player can be served from a host other than the one in its URL.
const ANIPM_ORIGINS = ["https://ani.pm", "https://anipm.pk", "https://ani.nz"];

const PLAYER_EVENTS = new Set(["time", "timeupdate", "progress", "play", "pause", "seeked", "ended"]);

// AniGato does not publish a payload schema, so accept the common player-event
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

// Pagani's player posts its own `{ns:'anipm.player', v:1, event:'timeupdate', data:{currentTime,
// duration}}` beats once a second while the video plays, which is a better progress signal than
// every other server here offers. Read that shape directly.
function anipmProgress(message) {
  if (!message || typeof message !== "object") return null;
  if (message.ns !== "anipm.player" || (message.v !== undefined && message.v !== 1)) return null;
  const state = message.event === "timeupdate" ? message.data : null;
  if (!state) return null;
  return fractionFromState({ time: state.currentTime, duration: state.duration });
}

// Koenigsegg posts `{type:"aniembed:timeupdate", currentTime, duration}` while it plays.
function anixoProgress(message) {
  if (!message || typeof message !== "object") return null;
  const named = (typeof message.type === "string" && message.type === "aniembed:timeupdate")
    || (message.source === "jwplayer" && message.event === "timeupdate");
  if (!named) return null;
  return fractionFromState({ time: message.currentTime ?? message.time, duration: message.duration });
}

// The player writes its own progress into the same event bus the framed players post on, so one hook
// feeds every bar: a fallback player is not a special case downstream.
export const PROGRESS_EVENT = "ct:episode-progress";

export function announceEpisodeProgress(animeId, episode, fraction) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PROGRESS_EVENT, { detail: { animeId, episode, fraction } }));
}

// A bar represents a real player position, never the fact that an episode was opened.
const ANIXO_HOSTS = ["https://anixo.buzz", "https://www.anixo.buzz", "https://anixo.online", "https://player.anixo.online"];

export function progressFromMessage(event, frame, origin, protocol = "aniembed") {
  if (protocol === "anixo") {
    // Frame when we have it, exact host when we do not: messages arrive before React commits the
    // card's iframe, and dropping those means the very first progress report is always lost.
    const fromFrame = frame ? event.source === frame.contentWindow : false;
    const fromHost = ANIXO_HOSTS.includes(String(event.origin || "").toLowerCase());
    if (!fromFrame && !(fromHost && !frame)) return null;
  } else if (protocol === "anipm") {
    // Pagani's player lives in a frame of its own choosing and can redirect to another host, and
    // its messages name their own namespace, so the origin list plus that namespace identify it.
    if (!ANIPM_ORIGINS.includes(String(event.origin || "").toLowerCase())) return null;
  } else if (!origin || !frame || event.source !== frame.contentWindow || event.origin !== origin) {
    return null;
  }
  const message = messageData(event.data);
  // Hennessey's embed publishes no schema we could read, so its messages go through the same tolerant
  // reader as AniGato. The frame and origin checks above still decide whose message counts.
  if (protocol === "anigato" || protocol === "playapi") return anigatoProgress(message);
  if (protocol === "anipm") return anipmProgress(message);
  if (protocol === "anixo") return anixoProgress(message);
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

// A player we drive ourselves has no frame to listen to, so it hands its position over directly. This
// is the same record the framed players write, kept in one place so a fallback title feeds the same
// bars as everything else.
export function recordEpisodeProgress(animeId, episode, fraction, storage) {
  const store = storage === undefined ? storageForProgress() : storage;
  if (!animeId || !store) return;
  const number = Number(episode);
  if (!Number.isInteger(number) || number < 1 || number > MAX_EPISODES) return;
  // Only a real number is a position: `null` would have coerced to 0 and wiped a bar.
  if (typeof fraction !== "number") return;
  const value = fraction;
  if (!Number.isFinite(value) || value < 0 || value > 1) return;
  try {
    const current = JSON.parse(store.getItem(PREFIX + animeId) || "{}");
    const merged = current && typeof current === "object" && !Array.isArray(current) ? current : {};
    merged[number] = value;
    store.setItem(PREFIX + animeId, JSON.stringify(merged));
  } catch { /* storage is optional */ }
}

function storageForProgress() {
  try { return window.localStorage; } catch { return null; }
}

export function useEpisodeProgress({ animeId, episode, protocol, special, src, frameRef }) {
  const [progress, setProgress] = useState(() => readWatchProgress(animeId, storageForProgress()));
  useEffect(() => { setProgress(readWatchProgress(animeId, storageForProgress())); }, [animeId]);
  useEffect(() => {
    if (!animeId || !protocol) return undefined;
    // An SDK player (Pagani) mounts into our own element rather than an iframe we hold, and it has
    // no `src` of ours at all — the watch page leaves `src` empty for those servers. It identifies
    // itself by its own message namespace, so it needs no frame and no origin from us.
    // Players that are not a frame of ours: they post their own messages, or report by event.
    const isSdk = protocol === "anipm" || protocol === "anixo" || protocol === "parts";
    let origin = "";
    if (!isSdk) {
      if (!src) return undefined;
      try { origin = new URL(src).origin; } catch { return undefined; }
    }
    // Koenigsegg is a normal iframe, so its frame is found in the player card. It may not exist on
    // the first render, so it is looked up per message instead of once when the effect runs.
    const frameOf = () => (isSdk ? null : frameRef.current?.querySelector("iframe") || null);
    const receive = (event) => {
      const fraction = progressFromMessage(event, frameOf(), origin, protocol);
      if (fraction === null || !Number.isInteger(episode) || episode < 1 || episode > MAX_EPISODES) return;
      setProgress((previous) => {
        if (previous[episode] === fraction) return previous;
        const next = { ...previous, [episode]: fraction };
        try { storageForProgress()?.setItem(PREFIX + animeId, JSON.stringify(next)); } catch { /* storage is optional */ }
        return next;
      });
    };
    // A player of ours (the part player, the Porsche screen share) reports on this event instead of
    // through a frame. Same record, same bars.
    const receiveOwn = (event) => {
      const detail = event?.detail;
      // Only this page's own reports, whoever made them: two pages in two tabs must not cross-feed.
      if (!detail || String(detail.animeId) !== String(animeId)) return;
      const fraction = Number(detail.fraction);
      if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) return;
      const number = Number(detail.episode);
      if (!Number.isInteger(number) || number < 1) return;
      recordEpisodeProgress(animeId, number, fraction, storageForProgress());
      setProgress((previous) => (previous[number] === fraction ? previous : { ...previous, [number]: fraction }));
    };
    window.addEventListener("message", receive);
    window.addEventListener(PROGRESS_EVENT, receiveOwn);
    return () => {
      window.removeEventListener("message", receive);
      window.removeEventListener(PROGRESS_EVENT, receiveOwn);
    };
  }, [animeId, episode, protocol, special, src, frameRef]);
  return progress;
}
