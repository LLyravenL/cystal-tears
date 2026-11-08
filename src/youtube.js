// The YouTube tape.
//
// The script player (IFrame API) gives seek, volume and events, but it is the part that keeps
// refusing to play here (the embed reports 105/150 and stops). So the plain `videoseries` embed —
// the exact player YouTube hands you in Share → Embed — is now the *primary* path: it needs no
// script, it starts on a click, and with controls=0 it is audio only.
//
// The plain embed has no API, so the page drives it the way a CD player would: every track is a
// fresh embed with `&index=N`. That gives real randomness (start anywhere in 379 tracks) and working
// next/previous/shuffle; what it cannot give is a scrub bar, and the page says so instead of
// drawing a dead slider.

export const TAPE_PLAYLIST = "PLMacr1qBzhgDH45nxFfFxh5tOpZCvlX3w";
export const TAPE_HOST_ID = "ct-music-stage";
// The playlist's own page reports 379 videos. It is only used to pick a random start, so a stale
// number is harmless: YouTube clamps an index past the end.
export const TAPE_COUNT = 379;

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

export function embedSrc(index = 1, origin) {
  const safe = Math.min(TAPE_COUNT, Math.max(1, Math.round(Number(index) || 1)));
  const from = origin || (typeof location !== "undefined" ? location.origin : "");
  return `https://www.youtube.com/embed/videoseries?list=${TAPE_PLAYLIST}&index=${safe}` +
    "&autoplay=1&controls=0&modestbranding=1&rel=0&playsinline=1&disablekb=1&iv_load_policy=3" +
    // enablejsapi only asks the plain embed to *talk* over postMessage; no script player is loaded.
    // It is how the tape hears "this one is blocked" (105/150) and steps to the next track.
    "&enablejsapi=1" + (from ? `&origin=${encodeURIComponent(from)}` : "");
}

// The errors that mean "this entry will never play in a frame", not "wait a second".
const BLOCKED = new Set([2, 5, 100, 101, 105, 150]);
// Three dead entries in a row means the playlist itself is closed to embeds, and no amount of
// skipping will change that. Then we stop, and say so with a link instead of pretending.
const GIVE_UP_AFTER = 3;

const host = () => document.getElementById(TAPE_HOST_ID);

// Shuffle means starting anywhere: the first press of play lands somewhere in the 379 tracks.
let index = Math.floor(Math.random() * TAPE_COUNT) + 1;
let playing = false;
let frame = null;
let blocked = 0;
let error = null;
let listening = false;
// The embed has no volume property we can read, so the tape keeps the number itself and pushes it
// into the frame with the player's own command. That is what lets the room fade out on the way home.
let level = 70;

function command(func, args) {
  try {
    frame?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");
  } catch { /* a frame that will not listen is still a frame that may play at the old volume */ }
}

function applyVolume() {
  command("setVolume", [Math.round(level)]);
}

function remember(issue) {
  error = issue;
  emit({ type: "error", error: issue });
}

function mount(src) {
  const node = host();
  if (!node) return false;
  node.replaceChildren();
  frame = document.createElement("iframe");
  frame.src = src;
  frame.title = "YouTube playlist";
  frame.allow = "autoplay; encrypted-media; picture-in-picture";
  frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
  frame.setAttribute("frameborder", "0");
  node.appendChild(frame);
  // The embed only starts posting events once someone says "listening" to it.
  frame.addEventListener("load", () => {
    listening = false;
    try {
      frame?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: TAPE_HOST_ID }), "*");
      listening = true;
      applyVolume();
    } catch { /* a frame that will not talk is still a frame that may play */ }
  });
  return true;
}

function unmount() {
  const node = host();
  if (node) node.replaceChildren();
  frame = null;
}

// The tape hears the embed over postMessage. When YouTube says a track cannot be embedded there
// (105, 150, 101 — the owner's setting, or a region), the tape does what a CD changer does: skips
// to the next track on its own, up to three times, and then tells the truth instead of looping.
if (typeof window !== "undefined") {
  window.addEventListener("message", (event) => {
    if (!/^https:\/\/(www\.)?youtube(-nocookie)?\.com$/.test(event.origin)) return;
    let data;
    try { data = typeof event.data === "string" ? JSON.parse(event.data) : event.data; } catch { return }
    if (!data || typeof data !== "object") return;
    if (data.event === "onStateChange") {
      playing = data.info === 1 || data.info === 3;
      emit({ type: "state", state: data.info });
      return;
    }
    if (data.event !== "onError") return;
    const code = Number(data.info);
    if (!BLOCKED.has(code)) return;
    blocked += 1;
    if (blocked < GIVE_UP_AFTER && tape.playing()) {
      remember({ code, gaveUp: false });
      tape.next();
      return;
    }
    remember({ code, gaveUp: true });
    // Leave the tape one track on, so a second press of play is not the same dead entry again.
    index = (index % TAPE_COUNT) + 1;
    unmount();
    playing = false;
    emit({ type: "state", state: -1 });
  });
}

export const tape = {
  mode: () => "embed",
  ready: () => true,
  playing: () => playing,
  state: () => (playing ? 1 : -1),
  // A plain embed cannot report its position, so the page shows "live" instead of inventing one.
  time: () => 0,
  duration: () => 0,
  count: () => TAPE_COUNT,
  index: () => index,
  current: () => null,
  order: (limit = 6) => Array.from({ length: limit }, (_, i) => ({ index: ((index + i - 1) % TAPE_COUNT) + 1 })),
  play: () => {
    if (playing && frame) return;
    error = null;
    blocked = 0;
    playing = mount(embedSrc(index));
    emit({ type: "state", state: playing ? 1 : -1 });
  },
  pause: () => {
    unmount();
    playing = false;
    emit({ type: "state", state: -1 });
  },
  toggle: () => { if (playing) tape.pause(); else tape.play(); },
  next: () => { index = (index % TAPE_COUNT) + 1; playing = mount(embedSrc(index)); },
  previous: () => { index = index <= 1 ? TAPE_COUNT : index - 1; playing = mount(embedSrc(index)); },
  shuffle: () => {
    index = Math.floor(Math.random() * TAPE_COUNT) + 1;
    playing = mount(embedSrc(index));
  },
  // What YouTube refused, if it refused: null, or { code, gaveUp }.
  error: () => error,
  listening: () => listening,
  // The fader works for the tape too, through the player's own command channel.
  volume: (percent) => {
    level = Math.min(100, Math.max(0, Number(percent) || 0));
    applyVolume();
  },
  level: () => level,
  seek: () => {},
  playlistUrl: `https://www.youtube.com/playlist?list=${TAPE_PLAYLIST}`,
};
