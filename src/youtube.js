// One YouTube player for the whole site, with a plain-iframe fallback.
//
// Two lessons are baked in here, both learned the hard way:
//
// 1. The IFrame API *replaces* the element it is given, so it must live inside a node React never
//    touches — otherwise the player is detached on the next render and goes silent.
// 2. A player parked off-screen can be refused playback outright. The host is therefore kept
//    inside the viewport and hidden by clipping, not by position.
//
// If the script player cannot start at all, we fall back to the plain `videoseries` embed — the
// one YouTube hands you in "Share → Embed". It plays the playlist with no API, so it can start and
// stop but not skip; the page says so rather than pretending.

export const TAPE_PLAYLIST = "PLMacr1qBzhgDH45nxFfFxh5tOpZCvlX3w";
export const TAPE_HOST_ID = "ct-music-stage";

// The exact embed YouTube gives you for a playlist, minus the video chrome: audio only.
export const TAPE_FALLBACK_SRC =
  `https://www.youtube.com/embed/videoseries?list=${TAPE_PLAYLIST}` +
  "&autoplay=1&controls=0&modestbranding=1&rel=0&playsinline=1&disablekb=1";

let apiPromise = null;
let player = null;
let ready = null;
let order = [];
let cursor = 0;
let started = false;
let skips = 0;
let mode = "api";
let fallbackFrame = null;
let fallbackPlaying = false;
const listeners = new Set();

export function onTapeEvent(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(event) {
  for (const fn of listeners) {
    try { fn(event); } catch { /* a broken listener must not stop the music */ }
  }
}

// Exported for the checks: a real shuffle, not a sorted-by-luck one.
export function shuffled(list, random = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function loadApi() {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try { previous?.(); } catch { /* someone else's callback */ }
      resolve(window.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => reject(new Error("YouTube's player script could not load."));
    document.head.appendChild(script);
  });
  return apiPromise;
}

const SKIPPABLE = new Set([2, 5, 100, 101, 150]);
const host = () => document.getElementById(TAPE_HOST_ID);

const playAt = (index) => {
  if (!player || !order.length) return;
  cursor = (index + order.length) % order.length;
  player.loadVideoById(order[cursor]);
};

function adoptOrder(created) {
  let list = [];
  try { list = created.getPlaylist?.() || []; } catch { list = []; }
  order = shuffled(list.filter(Boolean));
  cursor = 0;
  started = false;
  emit({ type: "order", count: order.length });
}

/* ---------- the plain-embed fallback ---------- */

export function useFallback() {
  const mount = host();
  if (!mount) return false;
  mode = "fallback";
  mount.innerHTML = "";
  const frame = document.createElement("iframe");
  frame.src = TAPE_FALLBACK_SRC;
  frame.title = "YouTube playlist (simple player)";
  frame.allow = "autoplay; encrypted-media; picture-in-picture";
  frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
  frame.setAttribute("frameborder", "0");
  mount.appendChild(frame);
  fallbackFrame = frame;
  fallbackPlaying = true;
  emit({ type: "mode", mode });
  return true;
}

export function stopFallback() {
  if (fallbackFrame?.parentNode) fallbackFrame.parentNode.removeChild(fallbackFrame);
  fallbackFrame = null;
  fallbackPlaying = false;
  emit({ type: "state", state: -1, video: null });
}

/* ---------- the script player ---------- */

export function ensureTape() {
  if (player) return Promise.resolve(player);
  if (ready) return ready;
  const mount = host();
  if (!mount) return Promise.reject(new Error("The music stage is not ready."));
  ready = (async () => {
    const YT = await loadApi();
    player = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("YouTube's player did not start.")), 9000);
      const created = new YT.Player(mount, {
        height: "180",
        width: "320",
        playerVars: {
          listType: "playlist",
          list: TAPE_PLAYLIST,
          loop: 1,
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            clearTimeout(timeout);
            adoptOrder(created);
            resolve(created);
          },
          onStateChange: (event) => emit({ type: "state", state: event.data, video: current() }),
          onError: (event) => {
            emit({ type: "error", code: event.data, skippable: SKIPPABLE.has(event.data) });
            if (SKIPPABLE.has(event.data) && skips < 8) {
              skips += 1;
              setTimeout(() => playAt(cursor + 1), 400);
            } else if (!SKIPPABLE.has(event.data)) {
              emit({ type: "exhausted", code: event.data });
            }
          },
        },
      });
    });
    return player;
  })().catch((error) => {
    ready = null;
    player = null;
    throw error;
  });
  return ready;
}

function current() {
  const data = player?.getVideoData?.();
  if (!data?.video_id) return null;
  return { id: data.video_id, title: String(data.title || ""), author: String(data.author || "") };
}

export const tape = {
  mode: () => mode,
  status: () => {
    if (mode === "fallback") return fallbackPlaying ? 1 : -1;
    return player?.getPlayerState?.() ?? -1;
  },
  ready: () => !!player || mode === "fallback",
  count: () => order.length,
  index: () => (order.length ? cursor + 1 : 0),
  playing: () => (mode === "fallback" ? fallbackPlaying : player?.getPlayerState?.() === 1),
  time: () => (mode === "fallback" ? 0 : Number(player?.getCurrentTime?.() || 0)),
  duration: () => (mode === "fallback" ? 0 : Number(player?.getDuration?.() || 0)),
  current,
  order: (limit = 6) => (order.length ? Array.from({ length: Math.min(limit, order.length) }, (_, i) => order[(cursor + i) % order.length]) : []),
  play: () => {
    if (mode === "fallback") { useFallback(); return; }
    if (!player) return;
    if (!order.length) adoptOrder(player);
    if (!order.length) {
      // An unlisted playlist can answer with no order before it is cued; let YouTube drive rather
      // than doing nothing at all, which is what silence looked like before.
      started = true;
      player.playVideo();
      return;
    }
    if (!started) {
      started = true;
      playAt(cursor);
      return;
    }
    started = true;
    player.playVideo();
  },
  pause: () => {
    if (mode === "fallback") { stopFallback(); return; }
    player?.pauseVideo?.();
  },
  toggle: () => {
    if (tape.playing()) tape.pause();
    else tape.play();
  },
  next: () => {
    if (mode === "fallback") return;
    skips = 0;
    playAt(cursor + 1);
  },
  previous: () => {
    if (mode === "fallback") return;
    skips = 0;
    playAt(cursor - 1);
  },
  seek: (seconds) => {
    if (mode === "fallback") return;
    const total = Number(player?.getDuration?.() || 0);
    if (!total) return;
    player.seekTo(Math.min(Math.max(0, Number(seconds) || 0), total - 0.5), true);
  },
  volume: (percent) => {
    if (mode === "fallback" || !player) return;
    player.setVolume?.(Math.min(100, Math.max(0, Math.round(Number(percent) || 0))));
  },
  playlistUrl: `https://www.youtube.com/playlist?list=${TAPE_PLAYLIST}`,
};
