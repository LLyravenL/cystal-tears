import { useEffect, useState } from "react";

const PREFIX = "ct-episode-progress-v1:";

// Read once, when the page first loads: navigation inside the app removes the query string.
const PROGRESS_DEBUG = (() => {
  try {
    const flag = new URLSearchParams(window.location.search).get("progressdebug");
    if (flag === "1") sessionStorage.setItem("ct-progressdebug", "1");
    if (flag === "0") sessionStorage.removeItem("ct-progressdebug");
    return sessionStorage.getItem("ct-progressdebug") === "1";
  } catch { return false; }
})();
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

// Position from a Bugatti (vidstuck) player message, from its own origin only. Returns null otherwise.
export function vidstuckPosition(event) {
  if (String(event?.origin || "").toLowerCase() !== "https://vidstuck.cc") return null;
  const message = messageData(event.data);
  if (!message || typeof message !== "object") return null;
  let source;
  if (message.type === "VIDEO_PROGRESS") source = message.payload && typeof message.payload === "object" ? message.payload : null;
  else if (["movie", "tv", "anime"].includes(message.type)) source = message;
  else return null;
  if (!source) return null;
  const time = source.currentTime ?? source.timestamp;
  const duration = source.duration;
  if (typeof time !== "number" || !Number.isFinite(time) || time < 0 ||
      typeof duration !== "number" || !Number.isFinite(duration) || duration <= 0 || duration > 86400) return null;
  return { time, duration };
}

// The Bugatti player posts JSON text with a timestamp and a duration (in seconds) while it plays.
function vidstuckProgress(message) {
  if (!message || typeof message !== "object") return null;
  // What the player actually sends (seen on a device): { type: "VIDEO_PROGRESS", payload: { currentTime, duration, ... } }.
  if (message.type === "VIDEO_PROGRESS") {
    const payload = message.payload && typeof message.payload === "object" ? message.payload : null;
    return fractionFromState({ time: payload?.currentTime, duration: payload?.duration });
  }
  if (!["movie", "tv", "anime"].includes(message.type)) return null;
  const fromTime = fractionFromState({ time: message.timestamp, duration: message.duration });
  if (fromTime !== null) return fromTime;
  // The docs also list `progress` as a percentage. Used only when the time fields are missing.
  const percent = Number(message.progress);
  if (typeof message.progress === "number" && Number.isFinite(percent) && percent >= 0 && percent <= 100) return percent / 100;
  return null;
}

// The Ferrari player posts `{type:"vidrift:progress", currentTime, duration}` about every 5 seconds.
function vidriftProgress(message) {
  if (!message || typeof message !== "object" || message.type !== "vidrift:progress") return null;
  return fractionFromState({ time: message.currentTime, duration: message.duration });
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
  } else if (protocol === "vidstuck") {
    // The documented progress message is a parent-window message with no origin promise, so the
    // documented shape (content type, timestamp, duration) is what identifies it.
  } else if (protocol === "vidrift") {
    // The Ferrari player posts its own progress messages from one origin; the origin is what identifies it.
    if (String(event.origin || "").toLowerCase() !== "https://embed.vidrift.net") return null;
  } else if (protocol === "anipm") {
    // Pagani's player lives in a frame of its own choosing and can redirect to another host, and
    // its messages name their own namespace, so the origin list plus that namespace identify it.
    if (!ANIPM_ORIGINS.includes(String(event.origin || "").toLowerCase())) return null;
  } else if (!origin || !frame || event.source !== frame.contentWindow || event.origin !== origin) {
    return null;
  }
  const message = messageData(event.data);
  if (protocol === "anigato") return anigatoProgress(message);
  if (protocol === "anipm") return anipmProgress(message);
  if (protocol === "anixo") return anixoProgress(message);
  if (protocol === "vidrift") return vidriftProgress(message);
  if (protocol === "vidstuck") return vidstuckProgress(message);
  if (protocol !== "aniembed" || !message || message.source !== "aniembed" ||
      (message.version !== undefined && message.version !== 1) ||
      !PLAYER_EVENTS.has(message.name)) return null;
  return fractionFromState(message.data?.state || message.data);
}

// Hennessey's embed (documented by its provider) posts `{type:"MEDIA_DATA", data: store}` after it
// saves progress. The store is keyed by title id and holds `show_progress[s<season>e<episode>]` with
// `progress: {watched, duration}` per episode. Only the embed's own origin and frame count, and only
// season 1 is read, because our ids are per season.
const PLAYAPI_ORIGINS = ["https://playapi.cyou", "https://anime.playapi.cyou"];

export function playapiEpisodeProgress(event, frame, animeId) {
  if (!PLAYAPI_ORIGINS.includes(String(event.origin || "").toLowerCase())) return null;
  // The embed docs check only the origin, not which frame sent it. The player may sit inside another
  // frame, so the sender is not required to be our iframe.
  const message = messageData(event.data);
  if (!message || message.type !== "MEDIA_DATA") return null;
  const store = messageData(message.data);
  const entry = store && typeof store === "object" ? store[String(animeId)] : null;
  const shows = entry && typeof entry === "object" ? entry.show_progress : null;
  if (!shows || typeof shows !== "object") return null;
  const found = {};
  for (const row of Object.values(shows)) {
    if (!row || typeof row !== "object") continue;
    if (row.season !== undefined && String(row.season) !== "1") continue;
    const number = Number(row.episode);
    const fraction = row.progress && typeof row.progress === "object"
      ? fractionFromState({ time: row.progress.watched, duration: row.progress.duration })
      : null;
    if (!Number.isInteger(number) || number < 1 || fraction === null) continue;
    found[number] = fraction;
  }
  return Object.keys(found).length ? found : null;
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
  // Diagnostic for the Ferrari player only: `?progressdebug=1` shows its last raw messages on screen,
  // before any filtering, so they can be read on a device with no console. `?progressdebug=0` clears it.
  useEffect(() => {
    if (protocol !== "vidrift" || !PROGRESS_DEBUG) return undefined;
    const box = document.createElement("pre");
    box.id = "ct-progress-debug";
    box.style.cssText = "position:fixed;left:0;bottom:0;z-index:99999;max-width:100vw;max-height:35vh;overflow:auto;margin:0;padding:6px;font:11px monospace;background:#000d;color:#fff;white-space:pre-wrap;word-break:break-all";
    box.textContent = "progress debug: waiting for messages";
    document.body.appendChild(box);
    const lines = [];
    const show = (event) => {
      let raw;
      try { raw = typeof event.data === "string" ? event.data : JSON.stringify(event.data); } catch { raw = "(unreadable)"; }
      lines.push(`${event.origin || "?"} ${String(raw).slice(0, 240)}`);
      while (lines.length > 4) lines.shift();
      box.textContent = lines.join("\n");
    };
    window.addEventListener("message", show);
    return () => { window.removeEventListener("message", show); box.remove(); };
  }, [protocol]);
  useEffect(() => { setProgress(readWatchProgress(animeId, storageForProgress())); }, [animeId]);
  useEffect(() => {
    if (!animeId || !protocol) return undefined;
    // An SDK player (Pagani) mounts into our own element rather than an iframe we hold, and it has
    // no `src` of ours at all — the watch page leaves `src` empty for those servers. It identifies
    // itself by its own message namespace, so it needs no frame and no origin from us.
    // Players that are not a frame of ours: they post their own messages, or report by event.
    const isSdk = protocol === "anipm" || protocol === "anixo" || protocol === "parts" || protocol === "vidrift" || protocol === "vidstuck";
    let origin = "";
    if (!isSdk) {
      if (!src) return undefined;
      try { origin = new URL(src).origin; } catch { return undefined; }
    }
    // Koenigsegg is a normal iframe, so its frame is found in the player card. It may not exist on
    // the first render, so it is looked up per message instead of once when the effect runs.
    const frameOf = () => (isSdk ? null : frameRef.current?.querySelector("iframe") || null);
    const receive = (event) => {
      if (protocol === "playapi") {
        // The store covers every episode, so all of them are kept, not only the one on screen.
        const found = playapiEpisodeProgress(event, frameOf(), animeId);
        if (!found) return;
        setProgress((previous) => {
          const next = { ...previous };
          for (const [key, value] of Object.entries(found)) {
            if (Number(key) <= MAX_EPISODES) next[key] = value;
          }
          if (Object.keys(next).every((key) => previous[key] === next[key])) return previous;
          try { storageForProgress()?.setItem(PREFIX + animeId, JSON.stringify(next)); } catch { /* storage is optional */ }
          return next;
        });
        return;
      }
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
