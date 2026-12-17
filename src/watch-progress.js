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
  if (protocol === "anigato") return anigatoProgress(message);
  if (protocol === "anipm") return anipmProgress(message);
  if (protocol === "anixo") return anixoProgress(message);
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

// Debug readout, only when the page URL has `?progressdebug=1`. It lists every message the window
// receives while a Hennessey episode is open, from any origin, so the real format can be read on a
// device without a console. Nothing here changes what is saved.
// The site strips the query string when it moves between pages, so the flag is read once, when the
// page loads, and kept for this tab. `?progressdebug=0` turns it off again.
const PROGRESS_DEBUG_KEY = "ct-progressdebug";
function progressDebugOn() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("progressdebug") === "1") window.sessionStorage.setItem(PROGRESS_DEBUG_KEY, "1");
    if (params.get("progressdebug") === "0") window.sessionStorage.removeItem(PROGRESS_DEBUG_KEY);
    return window.sessionStorage.getItem(PROGRESS_DEBUG_KEY) === "1";
  } catch { return false; }
}
const PROGRESS_DEBUG = typeof window !== "undefined" && progressDebugOn();

// Guessed requests for the embed's playback position. Each is sent to the player frame only, and any
// reply shows in the readout. Nothing here is saved.
const PROBE_MESSAGES = [
  { type: "playapi:getState" },
  { type: "playapi:getTime" },
  { type: "playapi:time" },
  { type: "playapi:requestState" },
  { type: "playapi:command", action: "getTime" },
  { type: "playapi:command", command: "getState" },
];
const PLAYAPI_ORIGIN = "https://anime.playapi.cyou";

function useProgressDebugPanel(enabled, frameOf) {
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return undefined;
    const panel = document.createElement("div");
    panel.id = "ct-progress-debug";
    panel.setAttribute("style", "position:fixed;left:8px;bottom:8px;z-index:99999;max-width:92vw;max-height:40vh;overflow:auto;background:rgba(0,0,0,.85);color:#9f9;font:11px/1.35 monospace;padding:6px 8px;border-radius:6px;user-select:text;white-space:pre-wrap");
    panel.textContent = "progress debug: waiting for messages...";
    document.body.appendChild(panel);
    const lines = [];
    const show = (event) => {
      let text;
      try { text = typeof event.data === "string" ? event.data : JSON.stringify(event.data); } catch { text = String(event.data); }
      const line = `${new Date().toLocaleTimeString()} ${event.origin || "(no origin)"}\n${String(text).slice(0, 400)}`;
      lines.unshift(line);
      lines.length = Math.min(lines.length, 8);
      panel.textContent = lines.join("\n\n");
    };
    window.addEventListener("message", show);
    const probe = () => {
      const target = frameOf?.()?.contentWindow;
      if (!target) return;
      for (const message of PROBE_MESSAGES) {
        try { target.postMessage(message, PLAYAPI_ORIGIN); } catch { /* the frame may not be ready yet */ }
      }
    };
    const timer = window.setInterval(probe, 5000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("message", show);
      panel.remove();
    };
  }, [enabled, frameOf]);
}

export function useEpisodeProgress({ animeId, episode, protocol, special, src, frameRef }) {
  const frameOfDebug = () => (frameRef?.current?.querySelector("iframe") || null);
  useProgressDebugPanel(PROGRESS_DEBUG && protocol === "playapi", frameOfDebug);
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
