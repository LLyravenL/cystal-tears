// One YouTube player for the whole site.
//
// The IFrame player is created once, inside a node React never touches, because a player that gets
// unmounted when you leave the Music page stops the music when you go Home.
//
// The playlist is shuffled *here* rather than with player.setShuffle(), which is a deprecated hint
// that some builds ignore — and a playlist that quietly plays in the order the uploader chose is
// not a shuffle. We own the order, we own the cursor, and a video that refuses to be embedded is
// skipped instead of stalling the whole queue.

export const TAPE_PLAYLIST = "PLMacr1qBzhgDH45nxFfFxh5tOpZCvlX3w";
export const TAPE_HOST_ID = "ct-music-stage";

let apiPromise = null;
let player = null;
let ready = null;
let order = [];
let cursor = 0;
let started = false;
let skips = 0;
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
    script.onerror = () => reject(new Error("YouTube could not be loaded — an extension or the network may be blocking it."));
    document.head.appendChild(script);
  });
  return apiPromise;
}

// The reasons a video cannot play in an embed. 101 and 150 are "the uploader does not allow it",
// which is exactly the case that used to leave the player silent forever.
const SKIPPABLE = new Set([2, 5, 100, 101, 150]);

const playAt = (index) => {
  if (!player || !order.length) return;
  cursor = (index + order.length) % order.length;
  player.loadVideoById(order[cursor]);
};

// The playlist is cued as soon as the player exists, so the first press of play has somewhere to go.
function adoptOrder(created) {
  let list = [];
  try { list = created.getPlaylist?.() || []; } catch { list = []; }
  order = shuffled(list.filter(Boolean));
  cursor = 0;
  started = false;
  emit({ type: "order", count: order.length });
}

export function ensureTape(host) {
  if (player) return Promise.resolve(player);
  if (ready) return ready;
  if (!host) return Promise.reject(new Error("The music stage is not ready."));
  ready = (async () => {
    const YT = await loadApi();
    player = await new Promise((resolve, reject) => {
      let created = null;
      const timeout = setTimeout(() => reject(new Error("YouTube did not answer in time. Try again.")), 20000);
      created = new YT.Player(host, {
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
            // One unplayable video must not end the night: move on, but do not loop forever.
            if (SKIPPABLE.has(event.data) && skips < 8) {
              skips += 1;
              setTimeout(() => playAt(cursor + 1), 400);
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
  ready: () => !!player,
  count: () => order.length,
  index: () => (order.length ? cursor + 1 : 0),
  playing: () => player?.getPlayerState?.() === 1,
  state: () => player?.getPlayerState?.() ?? -1,
  time: () => Number(player?.getCurrentTime?.() || 0),
  duration: () => Number(player?.getDuration?.() || 0),
  current,
  // What is coming, in our shuffled order, starting after whatever is playing now.
  order: (limit = 6) => (order.length ? Array.from({ length: Math.min(limit, order.length) }, (_, i) => order[(cursor + i) % order.length]) : []),
  play: () => {
    if (!player) return;
    if (!order.length) { adoptOrder(player); }
    if (!started && order.length) {
      started = true;
      playAt(cursor);
      return;
    }
    started = true;
    player.playVideo();
  },
  pause: () => player?.pauseVideo?.(),
  toggle: () => {
    if (player?.getPlayerState?.() === 1) tape.pause();
    else tape.play();
  },
  next: () => { skips = 0; playAt(cursor + 1); },
  previous: () => { skips = 0; playAt(cursor - 1); },
  seek: (seconds) => {
    const total = Number(player?.getDuration?.() || 0);
    if (!total) return;
    player.seekTo(Math.min(Math.max(0, Number(seconds) || 0), total - 0.5), true);
  },
  volume: (percent) => player?.setVolume?.(Math.min(100, Math.max(0, Math.round(Number(percent) || 0)))),
  playlistUrl: `https://www.youtube.com/playlist?list=${TAPE_PLAYLIST}`,
};
