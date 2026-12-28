import { useEffect, useRef, useState } from "react";

const PREFIX = "ct-episode-progress-v1:";

const MAX_EPISODES = 2000;

function messageData(value) {
  if (typeof value === "string") {
    try { return JSON.parse(value); } catch { return null; }
  }
  return value && typeof value === "object" ? value : null;
}

// One player beat, kept whole: the fraction feeds the progress bars, and the seconds are what
// "resume where I left off" needs when the episode is opened again.
function detailFromState(data) {
  if (!data || typeof data !== "object") return null;
  const time = data.time ?? data.currentTime ?? data.position;
  const duration = data.duration ?? data.durationSeconds;
  if (typeof time !== "number" || !Number.isFinite(time) || time < 0 ||
      typeof duration !== "number" || !Number.isFinite(duration) || duration <= 0 || duration > 86400) return null;
  return { fraction: Math.max(0, Math.min(1, time / duration)), time, duration };
}

function fractionFromState(data) {
  return detailFromState(data)?.fraction ?? null;
}

// The embedded player can be served from a host other than the one in its URL.
const ANIPM_ORIGINS = ["https://ani.pm", "https://anipm.pk", "https://ani.nz"];

const PLAYER_EVENTS = new Set(["time", "timeupdate", "progress", "play", "pause", "seeked", "ended"]);

// AniGato does not publish a payload schema, so accept the common player-event
// envelopes while still requiring the exact iframe origin and source.
function anigatoDetail(message) {
  if (!message || typeof message !== "object") return null;
  if (message.type === "watching-log") return detailFromState(message);
  if (message.type === "PLAYER_EVENT") {
    const data = message.data;
    if (!data || !PLAYER_EVENTS.has(String(data.event || "").toLowerCase())) return null;
    return detailFromState(data);
  }
  const event = String(message.event ?? message.name ?? message.type ?? "").toLowerCase();
  if (!PLAYER_EVENTS.has(event)) return null;
  return detailFromState(message.data?.state || message.data || message);
}

// Pagani's player posts its own `{ns:'anipm.player', v:1, event:'timeupdate', data:{currentTime,
// duration}}` beats once a second while the video plays, which is a better progress signal than
// every other server here offers. Read that shape directly.
function anipmDetail(message) {
  if (!message || typeof message !== "object") return null;
  if (message.ns !== "anipm.player" || (message.v !== undefined && message.v !== 1)) return null;
  const state = message.event === "timeupdate" ? message.data : null;
  if (!state) return null;
  return detailFromState({ time: state.currentTime, duration: state.duration });
}

// Koenigsegg posts `{type:"aniembed:timeupdate", currentTime, duration}` while it plays.
function anixoDetail(message) {
  if (!message || typeof message !== "object") return null;
  const named = (typeof message.type === "string" && message.type === "aniembed:timeupdate")
    || (message.source === "jwplayer" && message.event === "timeupdate");
  if (!named) return null;
  return detailFromState({ time: message.currentTime ?? message.time, duration: message.duration });
}

// AniLink posts {type:"anilink-player:progress", payload:{position, duration}} events from its iframe.
function anilinkDetail(message) {
  if (!message || typeof message !== "object") return null;
  if (typeof message.type !== "string" || !message.type.startsWith("anilink-player:")) return null;
  const p = message.payload;
  if (!p || typeof p !== "object" || Array.isArray(p)) return null;
  return detailFromState({ time: p.position, duration: p.duration });
}

// The Bugatti player posts JSON text with a timestamp and a duration (in seconds) while it plays.
function vidstuckDetail(message) {
  if (!message || typeof message !== "object") return null;
  // What the player actually sends (seen on a device): { type: "VIDEO_PROGRESS", payload: { currentTime, duration, ... } }.
  if (message.type === "VIDEO_PROGRESS") {
    const payload = message.payload && typeof message.payload === "object" ? message.payload : null;
    return detailFromState({ time: payload?.currentTime, duration: payload?.duration });
  }
  if (!["movie", "tv", "anime"].includes(message.type)) return null;
  const fromTime = detailFromState({ time: message.timestamp, duration: message.duration });
  if (fromTime !== null) return fromTime;
  // The docs also list `progress` as a percentage. Used only when the time fields are missing.
  const percent = Number(message.progress);
  if (typeof message.progress === "number" && Number.isFinite(percent) && percent >= 0 && percent <= 100) return { fraction: percent / 100, time: null, duration: null };
  return null;
}

// The Ferrari player posts `{type:"vidrift:progress", currentTime, duration}` about every 5 seconds.
function vidriftDetail(message) {
  if (!message || typeof message !== "object" || message.type !== "vidrift:progress") return null;
  return detailFromState({ time: message.currentTime, duration: message.duration });
}

// AniKino's embed posts `{source:"anikino-embed", event, currentTime, duration}` beats while it
// plays (timeupdate at most every 5 seconds, plus play/pause/ended). The envelope plus its own
// origin identify it; both are checked in progressDetailFromMessage below.
const ANIKINO_HOSTS = ["https://anikino.net", "https://www.anikino.net"];
const ANIKINO_EVENTS = new Set(["play", "pause", "ended", "timeupdate"]);

function anikinoDetail(message) {
  if (!message || typeof message !== "object" || message.source !== "anikino-embed") return null;
  if (!ANIKINO_EVENTS.has(message.event)) return null;
  return detailFromState({ time: message.currentTime, duration: message.duration });
}

// Autoplay moves to the next episode once a player reports this share of the current one as watched.
// Set near the very end (98%) so it fires once the episode is essentially finished, not during the credits.
export const AUTO_NEXT_AT = 0.98;

// True only on the report that carries the episode across the line, so a bar that was already past it
// (saved from an earlier watch) does not skip the episode on open.
export const AUTO_NEXT_CHOICES = [0.8, 0.85, 0.9, 0.95, 0.98, 0.99];

// The threshold a user saved, kept to a safe range: below 50% would skip episodes, and above 99.5%
// may never be reached on a player that reports slightly short durations.
export function autoNextThreshold(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(0.995, Math.max(0.5, number)) : AUTO_NEXT_AT;
}

export function crossedAutoNext(previous, now, threshold = AUTO_NEXT_AT) {
  return typeof previous === "number" && typeof now === "number" && previous < threshold && now >= threshold;
}

// Autoplay no longer counts percentages: the saved choice picks how many seconds before the
// end the next episode opens (99% is the last 2 seconds, 98% the last 3, 97% the last 4, and
// so on down: seconds-left = (1 - threshold) * 100 + 1). Seconds need a duration, so a player
// that only ever reports a fraction still crosses by the percentage rule above as a fallback.
export function autoNextSecondsLeft(threshold) {
  return Math.round(((1 - autoNextThreshold(threshold)) * 100 + 1) * 1000) / 1000;
}

export function crossedAutoNextSeconds(previousRemaining, nowRemaining, threshold = AUTO_NEXT_AT) {
  const trigger = autoNextSecondsLeft(threshold);
  return typeof previousRemaining === "number" && typeof nowRemaining === "number"
    && previousRemaining > trigger && nowRemaining <= trigger;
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

export function progressDetailFromMessage(event, frame, origin, protocol = "aniembed") {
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
  } else if (protocol === "anikino") {
    // AniKino's player posts from its own origin (sent with targetOrigin "*", so the origin is the
    // sender's real one); the origin plus the documented envelope identify it.
    if (!ANIKINO_HOSTS.includes(String(event.origin || "").toLowerCase())) return null;
  } else if (protocol === "anipm") {
    // Pagani's player lives in a frame of its own choosing and can redirect to another host, and
    // its messages name their own namespace, so the origin list plus that namespace identify it.
    if (!ANIPM_ORIGINS.includes(String(event.origin || "").toLowerCase())) return null;
  } else if (!origin || !frame || event.source !== frame.contentWindow || event.origin !== origin) {
    return null;
  }
  const message = messageData(event.data);
  if (protocol === "anigato") return anigatoDetail(message);
  if (protocol === "anipm") return anipmDetail(message);
  if (protocol === "anixo") return anixoDetail(message);
  if (protocol === "anilink") return anilinkDetail(message);
  if (protocol === "vidrift") return vidriftDetail(message);
  if (protocol === "anikino") return anikinoDetail(message);
  if (protocol === "vidstuck") return vidstuckDetail(message);
  if (protocol !== "aniembed" || !message || message.source !== "aniembed" ||
      (message.version !== undefined && message.version !== 1) ||
      !PLAYER_EVENTS.has(message.name)) return null;
  return detailFromState(message.data?.state || message.data);
}

// The fraction of the episode a beat reports. The detail reader above carries the seconds too.
export function progressFromMessage(event, frame, origin, protocol = "aniembed") {
  return progressDetailFromMessage(event, frame, origin, protocol)?.fraction ?? null;
}

// Hennessey's embed (documented by its provider) posts `{type:"MEDIA_DATA", data: store}` after it
// saves progress. The store is keyed by title id and holds `show_progress[s<season>e<episode>]` with
// `progress: {watched, duration}` per episode. Only the embed's own origin and frame count, and only
// season 1 is read, because our ids are per season.
const PLAYAPI_ORIGINS = ["https://playapi.cyou", "https://anime.playapi.cyou"];

export function playapiEpisodeDetails(event, frame, animeId) {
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
    const detail = row.progress && typeof row.progress === "object"
      ? detailFromState({ time: row.progress.watched, duration: row.progress.duration })
      : null;
    if (!Number.isInteger(number) || number < 1 || detail === null) continue;
    found[number] = detail;
  }
  return Object.keys(found).length ? found : null;
}

export function playapiEpisodeProgress(event, frame, animeId) {
  const details = playapiEpisodeDetails(event, frame, animeId);
  if (!details) return null;
  const found = {};
  for (const [number, detail] of Object.entries(details)) found[number] = detail.fraction;
  return found;
}

export function readWatchProgress(id, storage) {
  if (!id || !storage) return {};
  try {
    const value = JSON.parse(storage.getItem(PREFIX + id) || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    // Entries are either a bare fraction (the original format) or { f, t }: the fraction plus the
    // position in seconds, which is what resume needs. Both read as a plain fraction here.
    return Object.fromEntries(Object.entries(value).flatMap(([episode, entry]) => {
      const fraction = typeof entry === "number" ? entry : entry && typeof entry === "object" ? entry.f : null;
      return /^\d+$/.test(episode) && Number(episode) > 0 && Number(episode) <= MAX_EPISODES &&
        typeof fraction === "number" && Number.isFinite(fraction) && fraction >= 0 && fraction <= 1
        ? [[episode, fraction]] : [];
    }));
  } catch { return {}; }
}

// The last reported position of each episode, in seconds. Only entries recorded with their seconds
// have one; older fraction-only entries simply never resume.
export function readWatchTimes(id, storage) {
  if (!id || !storage) return {};
  try {
    const value = JSON.parse(storage.getItem(PREFIX + id) || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).flatMap(([episode, entry]) => {
      const time = entry && typeof entry === "object" ? entry.t : null;
      return /^\d+$/.test(episode) && Number(episode) > 0 && Number(episode) <= MAX_EPISODES &&
        typeof time === "number" && Number.isFinite(time) && time >= 0 && time <= 86400
        ? [[episode, time]] : [];
    }));
  } catch { return {}; }
}

// Where playback resumes from when an episode is opened again: the saved position, unless the
// episode was barely started (a few seconds in is the player loading, not a place to return to) or
// essentially finished (better the start, or the next episode, than the last minute again).
export function resumeSecondsFor(id, episode, storage) {
  const store = storage === undefined ? storageForProgress() : storage;
  const number = Number(episode);
  if (!id || !store || !Number.isInteger(number) || number < 1) return 0;
  const time = readWatchTimes(id, store)[number];
  if (!Number.isFinite(time) || time < 15) return 0;
  const fraction = readWatchProgress(id, store)[number];
  if (typeof fraction === "number" && fraction >= 0.95) return 0;
  return Math.floor(time);
}

// A player we drive ourselves has no frame to listen to, so it hands its position over directly. This
// is the same record the framed players write, kept in one place so a fallback title feeds the same
// bars as everything else.
export function recordEpisodeProgress(animeId, episode, fraction, storage, seconds) {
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
    // Keep the seconds beside the fraction when the reporter knows them, so reopening the episode
    // resumes there. A report without seconds keeps whatever position was already saved.
    const previous = merged[number] && typeof merged[number] === "object" ? merged[number].t : null;
    const time = typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0 && seconds <= 86400 ? seconds : previous;
    merged[number] = typeof time === "number" ? { f: value, t: time } : value;
    store.setItem(PREFIX + animeId, JSON.stringify(merged));
  } catch { /* storage is optional */ }
}

function storageForProgress() {
  try { return window.localStorage; } catch { return null; }
}

// Fractions are what the bars show; the seconds ride along in the same record for resume.
function persistProgress(animeId, fractions, times) {
  try {
    const stored = {};
    for (const [episode, fraction] of Object.entries(fractions)) {
      const time = times?.[episode];
      stored[episode] = Number.isFinite(time) ? { f: fraction, t: time } : fraction;
    }
    storageForProgress()?.setItem(PREFIX + animeId, JSON.stringify(stored));
  } catch { /* storage is optional */ }
}

export function useEpisodeProgress({ animeId, episode, protocol, special, src, frameRef }) {
  const [progress, setProgress] = useState(() => readWatchProgress(animeId, storageForProgress()));
  const [remainingSeconds, setRemainingSeconds] = useState({});
  const timesRef = useRef(undefined);
  if (timesRef.current === undefined) timesRef.current = readWatchTimes(animeId, storageForProgress());
  useEffect(() => { setProgress(readWatchProgress(animeId, storageForProgress())); }, [animeId]);
  useEffect(() => { setProgress(readWatchProgress(animeId, storageForProgress())); }, [animeId]);
  useEffect(() => { timesRef.current = readWatchTimes(animeId, storageForProgress()); setRemainingSeconds({}); }, [animeId]);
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
        const details = playapiEpisodeDetails(event, frameOf(), animeId);
        if (!details) return;
        for (const [key, detail] of Object.entries(details)) {
          if (Number(key) <= MAX_EPISODES && Number.isFinite(detail.time)) timesRef.current[key] = detail.time;
        }
        const leftUpdates = {};
        for (const [key, detail] of Object.entries(details)) {
          if (Number(key) <= MAX_EPISODES && Number.isFinite(detail.time) && Number.isFinite(detail.duration)) leftUpdates[key] = Math.max(0, detail.duration - detail.time);
        }
        if (Object.keys(leftUpdates).length) setRemainingSeconds((previous) => ({ ...previous, ...leftUpdates }));
        setProgress((previous) => {
          const next = { ...previous };
          for (const [key, detail] of Object.entries(details)) {
            if (Number(key) <= MAX_EPISODES) next[key] = detail.fraction;
          }
          if (Object.keys(next).every((key) => previous[key] === next[key])) return previous;
          persistProgress(animeId, next, timesRef.current);
          return next;
        });
        return;
      }
      const detail = progressDetailFromMessage(event, frameOf(), origin, protocol);
      if (!detail || !Number.isInteger(episode) || episode < 1 || episode > MAX_EPISODES) return;
      if (Number.isFinite(detail.time)) timesRef.current[episode] = detail.time;
      if (Number.isFinite(detail.time) && Number.isFinite(detail.duration)) {
        const left = Math.max(0, detail.duration - detail.time);
        setRemainingSeconds((previous) => (previous[episode] === left ? previous : { ...previous, [episode]: left }));
      }
      setProgress((previous) => {
        if (previous[episode] === detail.fraction) return previous;
        const next = { ...previous, [episode]: detail.fraction };
        persistProgress(animeId, next, timesRef.current);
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
      const seconds = Number(detail.seconds);
      const duration = Number(detail.duration);
      if (Number.isFinite(seconds) && Number.isFinite(duration) && duration > 0) {
        const left = Math.max(0, duration - seconds);
        setRemainingSeconds((previous) => (previous[number] === left ? previous : { ...previous, [number]: left }));
      }
    };
    window.addEventListener("message", receive);
    window.addEventListener(PROGRESS_EVENT, receiveOwn);
    return () => {
      window.removeEventListener("message", receive);
      window.removeEventListener(PROGRESS_EVENT, receiveOwn);
    };
  }, [animeId, episode, protocol, special, src, frameRef]);
  return { fractions: progress, remainingSeconds };
}

const RESUME_FALLBACK_ORIGINS = { aniembed: "https://plyr.animex.one", anixo: "https://anixo.buzz", vidrift: "https://embed.vidrift.net" };
// A seek sent before the player has loaded its media is silently dropped by some players
// (Koenigsegg announced ready before it could seek, so the one-shot version never landed and the
// episode restarted). So the seek is repeated until the player reports it is at the saved position,
// with a cap on attempts and on how long after opening the episode it keeps trying. Once the player
// is there — or anywhere ahead of it, because the viewer seeked — it never seeks again this visit.
const RESUME_MAX_ATTEMPTS = 20;
const RESUME_WINDOW_MS = 60000;
const RESUME_RETRY_MS = 1200;
const RESUME_TOLERANCE = 6;

// "Resume where I left off" for the players that take a seek command instead of a start parameter:
// Porsche (AniEmbed `seek`), Koenigsegg (anixo `seek`) and Ferrari (VidRift `resume`). The seek
// answers the player's ready and play beats, is retried whenever a progress beat still reports the
// start of the episode, and goes to the origin the player actually answers from (an embed can be
// served from a host other than its URL). The mount key changes with the episode, provider and
// audio, which is exactly when the frame remounts.
export function usePlayerResume({ protocol, seconds, frameRef, enabled = true, mountKey = "" }) {
  useEffect(() => {
    if (!enabled || !seconds || !(protocol in RESUME_FALLBACK_ORIGINS)) return undefined;
    const startedAt = Date.now();
    let attempts = 0;
    let lastSentAt = 0;
    let arrived = false;
    let lastOrigin = RESUME_FALLBACK_ORIGINS[protocol];
    let retryTimer = null;
    const exhausted = () => arrived || attempts >= RESUME_MAX_ATTEMPTS || Date.now() - startedAt > RESUME_WINDOW_MS;
    const send = (origin) => {
      if (exhausted() || Date.now() - lastSentAt < RESUME_RETRY_MS) return;
      const frame = frameRef?.current?.querySelector("iframe") || null;
      if (!frame?.contentWindow) return;
      try {
        if (protocol === "aniembed") frame.contentWindow.postMessage({ source: "aniembed", version: 1, type: "command", name: "seek", requestId: `ct-resume-${seconds}`, data: { time: seconds } }, origin);
        else if (protocol === "anixo") frame.contentWindow.postMessage({ command: "seek", time: seconds }, origin);
        else frame.contentWindow.postMessage({ type: "vidrift:resume", currentTime: seconds }, origin);
      } catch { return; }
      attempts += 1;
      lastSentAt = Date.now();
      if (origin) lastOrigin = origin;
    };
    const onMessage = (event) => {
      const frame = frameRef?.current?.querySelector("iframe") || null;
      if (!frame || event.source !== frame.contentWindow) return;
      if (event.origin) lastOrigin = event.origin;
      // A progress beat says where the player really is: still near the start means the seek did
      // not land (or has not been sent yet), so ask again; at or past the saved position, done.
      const detail = progressDetailFromMessage(event, frame, protocol === "aniembed" ? "https://plyr.animex.one" : "", protocol);
      if (detail && Number.isFinite(detail.time)) {
        if (detail.time >= seconds - RESUME_TOLERANCE) arrived = true;
        else send(event.origin || lastOrigin);
        return;
      }
      const data = messageData(event.data);
      if (!data) return;
      if (protocol === "aniembed" && event.origin === "https://plyr.animex.one" && data.source === "aniembed" && (data.name === "ready" || data.name === "play")) send(event.origin);
      else if (protocol === "anixo" && ANIXO_HOSTS.includes(String(event.origin || "").toLowerCase()) &&
        (data.type === "aniembed:ready" || data.type === "aniembed:play" || (data.source === "jwplayer" && (data.event === "ready" || data.event === "play")))) send(event.origin);
      else if (protocol === "vidrift" && event.origin === "https://embed.vidrift.net" &&
        typeof data.type === "string" && data.type.startsWith("vidrift:")) send(event.origin);
    };
    window.addEventListener("message", onMessage);
    // Backstop for a player that never beats: keep asking the origin it was last heard from.
    retryTimer = setInterval(() => {
      if (exhausted()) clearInterval(retryTimer);
      else send(lastOrigin);
    }, 4000);
    return () => {
      window.removeEventListener("message", onMessage);
      if (retryTimer) clearInterval(retryTimer);
    };
  }, [protocol, seconds, enabled, mountKey, frameRef]);
}
