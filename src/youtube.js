// One YouTube player for the whole site.
//
// The IFrame player is created once, in a host element that lives outside the page views, because
// a player that gets unmounted when you leave the Music page stops the music when you go Home.
// Everything here is deliberately imperative: React only reads the snapshot it polls.

export const TAPE_PLAYLIST = "PLMacr1qBzhgDH45nxFfFxh5tOpZCvlX3w";
export const TAPE_HOST_ID = "ct-music-stage";

let apiPromise = null;
let player = null;
let starting = null;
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

function loadApi() {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try { previous?.(); } catch { /* someone else's callback, not our problem */ }
      resolve(window.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => reject(new Error("YouTube could not be loaded. Check the connection and try again."));
    document.head.appendChild(script);
  });
  return apiPromise;
}

// Creates the player inside whatever host element the app keeps mounted. Safe to call repeatedly.
export function ensureTape(host) {
  if (player) return Promise.resolve(player);
  if (starting) return starting;
  if (!host) return Promise.reject(new Error("The music stage is not ready."));
  starting = (async () => {
    const YT = await loadApi();
    player = await new Promise((resolve, reject) => {
      const created = new YT.Player(host, {
        height: "180",
        width: "320",
        playerVars: {
          listType: "playlist",
          list: TAPE_PLAYLIST,
          loop: 1,
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
        },
        events: {
          onReady: () => {
            // A personal playlist on shuffle is what was asked for: every open starts somewhere
            // else. YouTube remembers the order, so it stays stable while the page is open.
            try { created.setShuffle(true); } catch { /* older builds ignore it */ }
            try { created.setLoop(true); } catch { /* the loop playerVar covers this */ }
            resolve(created);
          },
          onStateChange: (event) => emit({ type: "state", state: event.data }),
          onError: (event) => emit({ type: "error", code: event.data }),
        },
      });
    });
    return player;
  })().catch((error) => {
    starting = null;
    player = null;
    throw error;
  });
  return starting;
}

export const tape = {
  ready: () => !!player,
  playing: () => player?.getPlayerState?.() === 1,
  state: () => player?.getPlayerState?.() ?? -1,
  time: () => Number(player?.getCurrentTime?.() || 0),
  duration: () => Number(player?.getDuration?.() || 0),
  current: () => {
    const data = player?.getVideoData?.();
    if (!data?.video_id) return null;
    return { id: data.video_id, title: String(data.title || ""), author: String(data.author || "") };
  },
  order: () => (player?.getPlaylist?.() || []).map(String),
  toggle: () => {
    if (!player) return;
    if (player.getPlayerState?.() === 1) player.pauseVideo();
    else player.playVideo();
  },
  play: () => player?.playVideo?.(),
  pause: () => player?.pauseVideo?.(),
  next: () => player?.nextVideo?.(),
  previous: () => player?.previousVideo?.(),
  seek: (seconds) => {
    const total = Number(player?.getDuration?.() || 0);
    if (!total) return;
    player.seekTo(Math.min(Math.max(0, Number(seconds) || 0), total - 0.5), true);
  },
  volume: (percent) => player?.setVolume?.(Math.min(100, Math.max(0, Math.round(Number(percent) || 0)))),
};
