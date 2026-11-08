// The YouTube tape.
//
// Embedding permission is per video, set by whoever uploaded it — that is what YouTube's 105/150
// means, and no URL of ours changes it. So the tape has two ways to play, in this order:
//
//   1. The plain `videoseries` embed. It is the primary player now, because the playlist is being
//      rebuilt from videos that *do* allow embedding: for those it is the simplest, most reliable
//      thing in the world, and it plays with no third party involved at all.
//   2. Audio, taken from a YouTube front-end (Invidious, then Piped) and played through an <audio>
//      element. This is the rescue path for a playlist that still has a non-embeddable video in it:
//      an <audio> element has no idea what the uploader allowed.
//
// The embed reports itself over postMessage (no API script), so when it does refuse a track the tape
// notices and switches to audio on its own. Both paths are audio only: the frame is kept at 1%
// opacity, and the audio path never had a picture to begin with.
//
// The playlist id comes from the server (`/api/music/tape`), so swapping it for the rebuilt one is
// an environment variable — TAPE_PLAYLIST_ID — and not a rebuild.

export const DEFAULT_TAPE_PLAYLIST = "PLMacr1qBzhgDH45nxFfFxh5tOpZCvlX3w";
export const TAPE_ELEMENT_ID = "ct-tape";
export const TAPE_HOST_ID = "ct-music-stage";
// The default playlist's own page reports 379 videos; only a starting point until the list loads.
export const TAPE_COUNT = 379;

let playlist = DEFAULT_TAPE_PLAYLIST;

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

/** The plain embed, exactly the player YouTube hands out in Share → Embed. */
export function embedSrc(index = 1, list = playlist) {
  const safe = Math.min(TAPE_COUNT, Math.max(1, Math.round(Number(index) || 1)));
  return `https://www.youtube.com/embed/videoseries?list=${list}&index=${safe}` +
    "&autoplay=1&controls=0&modestbranding=1&rel=0&playsinline=1&disablekb=1&iv_load_policy=3" +
    // Only so the embed can tell us when it refuses a track; no API script is loaded.
    "&enablejsapi=1" + (typeof location !== "undefined" ? `&origin=${encodeURIComponent(location.origin)}` : "");
}

/** The embed for a single video: no playlist, so one closed video cannot take the rest with it. */
export function videoEmbedSrc(videoId, { autoplay = true } = {}) {
  const id = String(videoId || "").trim();
  if (!/^[\w-]{11}$/.test(id)) return "";
  return `https://www.youtube.com/embed/${id}?autoplay=${autoplay ? 1 : 0}&controls=0&modestbranding=1&rel=0&playsinline=1` +
    "&disablekb=1&iv_load_policy=3&enablejsapi=1" +
    (typeof location !== "undefined" ? `&origin=${encodeURIComponent(location.origin)}` : "");
}

/** One stable audio URL per track, proxied by the front-end so it neither expires nor binds to an IP. */
export function audioSrc(host, videoId, itag = 140) {
  const base = String(host || "").replace(/\/+$/, "");
  return `${base}/latest_version?id=${encodeURIComponent(videoId)}&itag=${itag}&local=true`;
}

const host = () => document.getElementById(TAPE_HOST_ID);
const element = () => document.getElementById(TAPE_ELEMENT_ID);

// Shuffle means starting anywhere: the first press of play lands somewhere in the tape.
let index = 1;
let items = [];
let hosts = [];
let hostAt = 0;
let playing = false;
let mode = "embed";
let listState = "idle";
let listing = null;
let error = null;
let frame = null;
let heardPlayback = false;
let playCheck = null;
let level = 70;
let failures = 0;
// The errors that mean "this entry will never play in a frame", not "wait a second".
const BLOCKED = new Set([2, 5, 100, 101, 105, 150]);

function remember(issue) {
  error = issue;
  emit({ type: "error", error: issue });
}

// ---------------------------------------------------------------------------------------------
// The embed

// The frame for one track. With `autoplay: false` it boots silently — the player is downloaded and
// sitting at 0:00, which is what makes pressing play feel instant instead of waiting a second and
// a half for YouTube to arrive.
let frameTrack = "";

function mountFrame(videoId, { autoplay }) {
  const node = host();
  if (!node) return false;
  node.replaceChildren();
  frame = document.createElement("iframe");
  const id = String(videoId || "");
  frame.src = (id && videoEmbedSrc(id, { autoplay })) || embedSrc(index);
  frame.title = "YouTube tape";
  frame.allow = "autoplay; encrypted-media; picture-in-picture";
  frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
  frame.setAttribute("frameborder", "0");
  node.appendChild(frame);
  frame.addEventListener("load", () => {
    try {
      frame?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: TAPE_HOST_ID }), "*");
    } catch { /* a frame that will not talk is still a frame that may play */ }
  });
  frameTrack = id;
  mode = "embed";
  return true;
}

/** The player's own command channel — the protocol its API script uses, posted by hand. */
function command(func, args = []) {
  try {
    frame?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");
    return true;
  } catch { return false; }
}

function mountEmbed() {
  const track = items[index - 1];
  const mounted = mountFrame(track?.id || "", { autoplay: true });
  if (!mounted) return false;
  playing = true;
  heardPlayback = false;
  emit({ type: "state", state: 1 });
  return true;
}

function unmountEmbed() {
  const node = host();
  if (node) node.replaceChildren();
  frame = null;
  frameTrack = "";
}

// The embed's own report, over postMessage. Nothing here loads a player script.
if (typeof window !== "undefined") {
  window.addEventListener("message", (event) => {
    if (!/^https:\/\/(www\.)?youtube(-nocookie)?\.com$/.test(event.origin)) return;
    let data;
    try { data = typeof event.data === "string" ? JSON.parse(event.data) : event.data; } catch { return }
    if (!data || typeof data !== "object") return;
    // A video that has finished is reported as playerState 0 — in `infoDelivery` on the plain
    // embed, and as `onStateChange` on the older player. Either one moves the tape on, the way a
    // CD changer drops to the next disc.
    const reported = data.event === "infoDelivery" ? Number(data.info?.playerState)
      : (data.event === "onStateChange" ? Number(data.info) : NaN);
    if (reported === 1 && mode === "embed") { heardPlayback = true; playing = true; return; }
    const ended = reported === 0;
    if (ended && mode === "embed") {
      tape.next();
      return;
    }
    if (data.event !== "onError") return;
    const code = Number(data.info);
    if (!BLOCKED.has(code) || mode !== "embed") return;
    failures += 1;
    remember({ code, gaveUp: false, message: `YouTube will not embed track ${index} (error ${code}).` });
    // One refusal is bad luck; two in a row means this playlist still cannot be embedded, and the
    // only honest thing left is to play the audio itself.
    if (failures < 2) { tape.next(); return; }
    tape.preferAudio();
  });
}

// ---------------------------------------------------------------------------------------------
// The audio rescue

function attach(audio) {
  if (!audio || audio.dataset.wired) return;
  audio.dataset.wired = "1";
  audio.addEventListener("play", () => { playing = true; error = null; emit({ type: "state", state: 1 }); });
  audio.addEventListener("pause", () => { playing = false; emit({ type: "state", state: -1 }); });
  audio.addEventListener("ended", () => { tape.next(); });
  audio.addEventListener("timeupdate", () => emit({ type: "time", time: audio.currentTime, duration: audio.duration || 0 }));
  audio.addEventListener("error", () => {
    if (mode !== "audio") return;
    if (hostAt + 1 < hosts.length) {
      hostAt += 1;
      load(index, { autoplay: true });
      return;
    }
    failures += 1;
    if (failures < 3 && items.length > 1) { tape.next(); return; }
    remember({ code: 0, gaveUp: true, message: "No YouTube front-end would play this playlist." });
    tape.pause();
  });
}

export async function loadTapeList() {
  if (listState === "ready") return items;
  if (listing) return listing;
  listState = "loading";
  listing = (async () => {
    try {
      const response = await fetch("/api/music/tape", { headers: { Accept: "application/json" }, credentials: "same-origin" });
      const body = await response.json().catch(() => null);
      if (body?.playlist) playlist = String(body.playlist);
      items = Array.isArray(body?.items) ? body.items.filter((item) => item?.id) : [];
      hosts = Array.isArray(body?.hosts) && body.hosts.length ? body.hosts : [];
      if (!items.length) throw new Error(body?.error || "The playlist could not be read.");
      listState = "ready";
      if (index === 1 && items.length > 1) index = Math.floor(Math.random() * items.length) + 1;
      emit({ type: "list", count: items.length });
      requestMeta();
      return items;
    } catch (issue) {
      listState = "failed";
      throw issue;
    } finally {
      listing = null;
    }
  })();
  return listing;
}

async function load(position, { autoplay = false } = {}) {
  const audio = element();
  const track = items[position - 1];
  if (!audio || !track) return false;
  attach(audio);
  audio.src = audioSrc(hosts[hostAt] || "", track.id);
  audio.volume = Math.min(1, Math.max(0, level / 100));
  if (!autoplay) return true;
  try {
    await audio.play();
    return true;
  } catch (issue) {
    remember({ code: 0, gaveUp: false, message: issue?.message || "The browser blocked the tape. Press play once more." });
    return false;
  }
}

async function switchToAudio() {
  if (mode === "audio") return;
  mode = "audio";
  unmountEmbed();
  playing = false;
  failures = 0;
  try {
    await loadTapeList();
  } catch (issue) {
    remember({ code: 0, gaveUp: true, message: issue?.message || "No YouTube front-end answered." });
    return;
  }
  hostAt = 0;
  await load(index, { autoplay: true });
}

// Titles are decoration: they arrive from YouTube's oEmbed endpoint a few at a time, once a month
// per video, and the tape plays perfectly well without them.
const metaAsked = new Set();
const metaTries = new Map();
let metaRetry = null;

async function requestMeta(around = 6) {
  if (!items.length) return;
  const ids = [];
  for (let i = 0; i < around; i += 1) {
    const item = items[(index + i - 1) % items.length];
    if (item?.id && !item.title && !metaAsked.has(item.id)) { metaAsked.add(item.id); ids.push(item.id); }
  }
  if (!ids.length) return;
  try {
    const response = await fetch(`/api/music/tape/meta?ids=${ids.join(",")}`, { credentials: "same-origin" });
    const body = await response.json().catch(() => null);
    let changed = false;
    let missing = false;
    for (const row of body?.results || []) {
      const item = items.find((entry) => entry.id === row.id);
      if (!item) continue;
      if (row.title) item.title = row.title;
      if (row.author) item.author = row.author;
      item.embeddable = !!row.embeddable;
      changed = true;
      if (!row.title) {
        // A name that did not arrive is worth asking for again — twice, and then leave it be.
        const tries = (metaTries.get(row.id) || 0) + 1;
        metaTries.set(row.id, tries);
        if (tries < 3) { metaAsked.delete(row.id); missing = true; }
      }
    }
    if (changed) emit({ type: "meta" });
    if (missing && !metaRetry) {
      metaRetry = setTimeout(() => { metaRetry = null; requestMeta(); }, 6000);
    }
  } catch { /* no titles today */ }
}

export const tape = {
  /** "embed" while the plain player is doing the work, "audio" once it has taken over. */
  mode: () => mode,
  /** Only the audio path knows where it is; the embed cannot tell us. */
  canSeek: () => mode === "audio",
  ready: () => listState === "ready",
  playing: () => playing,
  state: () => (playing ? 1 : -1),
  loading: () => listState === "loading",
  playlist: () => playlist,
  source: () => (playlist ? "playlist" : "list"),
  // Zero until the list is in hand: the room would rather say "loading" than invent a number.
  count: () => items.length,
  index: () => index,
  items: () => items,
  current: () => items[index - 1] || null,
  time: () => element()?.currentTime || 0,
  duration: () => {
    const audio = element();
    const seconds = Number(audio?.duration);
    if (Number.isFinite(seconds) && seconds > 0) return seconds;
    return Number(items[index - 1]?.seconds) || 0;
  },
  order: (limit = 6) => Array.from({ length: limit }, (_, i) => {
    const at = ((index + i - 1) % Math.max(1, items.length)) + 1;
    return items[at - 1] ? { ...items[at - 1], index: at } : { index: at };
  }),
  /** The tracks after this one — what a queue actually promises. */
  upNext: (limit = 3) => Array.from({ length: limit }, (_, i) => {
    const at = ((index + i) % Math.max(1, items.length)) + 1;
    return items[at - 1] ? { ...items[at - 1], index: at } : null;
  }).filter(Boolean),
  /** Straight to a track, from the queue or the up-next strip. */
  jump(position) {
    const total = Math.max(1, items.length);
    index = Math.min(total, Math.max(1, Math.round(Number(position) || 1)));
    hostAt = 0;
    if (playing) { if (mode === "audio") load(index, { autoplay: true }); else mountEmbed(); }
    emit({ type: "track", index });
    if (!playing) tape.prepare();
    requestMeta(4);
  },
  async play() {
    if (playing) return true;
    error = null;
    if (!items.length) await loadTapeList().catch(() => {});
    if (!items.length) {
      remember({ code: 0, gaveUp: true, message: "The collection could not be read — try again in a minute." });
      return false;
    }
    if (mode === "audio") {
      failures = 0;
      return load(index, { autoplay: true });
    }
    const id = items[index - 1]?.id || "";
    // A frame that is already booted for this track is told to start instead of being replaced:
    // replacing it means waiting for YouTube all over again, which is the delay this avoids.
    if (frame && frameTrack === id) {
      playing = true;
      heardPlayback = false;
      emit({ type: "state", state: 1 });
      command("playVideo");
      clearTimeout(playCheck);
      playCheck = setTimeout(() => {
        // It ignored us. Fall back to the frame that plays the moment it loads.
        if (!playing || heardPlayback || mode !== "embed") return;
        mountEmbed();
      }, 1500);
      return true;
    }
    return mountEmbed();
  },
  pause() {
    clearTimeout(playCheck);
    element()?.pause();
    unmountEmbed();
    playing = false;
    emit({ type: "state", state: -1 });
    // Boot the next frame quietly in the background, so the next press of play is not the wait.
    setTimeout(() => { if (!playing) tape.prepare(); }, 600);
  },
  /** Boot the player silently, without claiming to be playing. Called when the collection opens. */
  async prepare() {
    if (playing || mode === "audio") return false;
    if (!items.length) await loadTapeList().catch(() => {});
    // It may well have started playing while that was in flight.
    if (playing) return false;
    const id = items[index - 1]?.id || "";
    if (!items.length || !id) return false;
    if (frame && frameTrack === id) return true;
    return mountFrame(id, { autoplay: false });
  },
  toggle() { if (playing) tape.pause(); else tape.play(); },
  next() {
    index = (index % Math.max(1, items.length || TAPE_COUNT)) + 1;
    hostAt = 0;
    if (playing) { if (mode === "audio") load(index, { autoplay: true }); else mountEmbed(); }
    emit({ type: "track", index });
    if (!playing) tape.prepare();
    requestMeta(4);
  },
  previous() {
    const total = Math.max(1, items.length || TAPE_COUNT);
    index = index <= 1 ? total : index - 1;
    hostAt = 0;
    if (playing) { if (mode === "audio") load(index, { autoplay: true }); else mountEmbed(); }
    emit({ type: "track", index });
    if (!playing) tape.prepare();
    requestMeta(4);
  },
  shuffle() {
    const total = Math.max(1, items.length || TAPE_COUNT);
    index = Math.floor(Math.random() * total) + 1;
    hostAt = 0;
    if (playing) { if (mode === "audio") load(index, { autoplay: true }); else mountEmbed(); }
    else { tape.prepare(); }
    emit({ type: "track", index });
  },
  /** The escape hatch under the progress bar, and what the embed's refusals fall back to. */
  preferAudio() {
    if (mode === "audio") return tape.play();
    return switchToAudio();
  },
  seek(seconds) {
    if (mode !== "audio") return;
    const audio = element();
    if (!audio) return;
    const total = Number.isFinite(audio.duration) ? audio.duration : 0;
    if (!total) return;
    audio.currentTime = Math.min(total, Math.max(0, Number(seconds) || 0));
  },
  volume(percent) {
    level = Math.min(100, Math.max(0, Number(percent) || 0));
    const audio = element();
    if (audio) audio.volume = level / 100;
  },
  level: () => level,
  error: () => error,
  get playlistUrl() { return `https://www.youtube.com/playlist?list=${playlist}`; },
};
