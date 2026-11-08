// The YouTube tape — audio, not a video in a frame.
//
// The playlist is unlisted and most of its videos are other people's uploads with embedding turned
// off. That is exactly what YouTube's 105/150 means, and no URL of ours can change it: three rounds
// of trying the IFrame player and then the plain `videoseries` embed proved it. So the tape does not
// use a YouTube frame at all.
//
// The server asks a YouTube front-end (Invidious, then Piped) for the playlist, and the browser then
// plays each track's audio track through an <audio> element, fetched straight from the front-end —
// nothing is proxied and no video is ever shown. An <audio> element does not care whether the
// uploader allowed embedding.
//
// If every front-end is unreachable the tape falls back to the plain embed one last time, because a
// player that might work beats a player that certainly does not; the page says which one it is in.

export const TAPE_PLAYLIST = "PLMacr1qBzhgDH45nxFfFxh5tOpZCvlX3w";
export const TAPE_ELEMENT_ID = "ct-tape";
// Kept for the last-resort embed; nothing else uses it.
export const TAPE_HOST_ID = "ct-music-stage";
// The playlist's own page reports 379 videos; used for copy and for a random start before the list
// has loaded.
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

/** The last-resort embed, exactly the player YouTube hands out in Share → Embed. */
export function embedSrc(index = 1) {
  const safe = Math.min(TAPE_COUNT, Math.max(1, Math.round(Number(index) || 1)));
  return `https://www.youtube.com/embed/videoseries?list=${TAPE_PLAYLIST}&index=${safe}` +
    "&autoplay=1&controls=0&modestbranding=1&rel=0&playsinline=1&disablekb=1&iv_load_policy=3";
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
let mode = "audio";
let listState = "idle";
let listing = null;
let error = null;
let frame = null;
let level = 70;
let failures = 0;

function remember(issue) {
  error = issue;
  emit({ type: "error", error: issue });
}

function attach(audio) {
  if (!audio || audio.dataset.wired) return;
  audio.dataset.wired = "1";
  // Note: the failure count is only cleared by a real press of play, never by our own recovery
  // attempts — otherwise three dead tracks in a row would look like three fresh starts.
  audio.addEventListener("play", () => { playing = true; error = null; emit({ type: "state", state: 1 }); });
  audio.addEventListener("pause", () => { playing = false; emit({ type: "state", state: -1 }); });
  audio.addEventListener("ended", () => { tape.next(); });
  audio.addEventListener("timeupdate", () => emit({ type: "time", time: audio.currentTime, duration: audio.duration || 0 }));
  audio.addEventListener("error", () => {
    // A front-end that will not serve this track: try the next one, then the next track, and only
    // then give up out loud.
    if (mode !== "audio") return;
    if (hostAt + 1 < hosts.length) {
      hostAt += 1;
      load(index, { autoplay: true });
      return;
    }
    failures += 1;
    if (failures < 3 && items.length > 1) {
      tape.next();
      return;
    }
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
      items = Array.isArray(body?.items) ? body.items.filter((item) => item?.id) : [];
      hosts = Array.isArray(body?.hosts) && body.hosts.length ? body.hosts : [];
      if (!items.length) throw new Error(body?.error || "The playlist could not be read.");
      listState = "ready";
      // A random start the first time: shuffle is the point of this tape.
      if (index === 1 && items.length > 1) index = Math.floor(Math.random() * items.length) + 1;
      emit({ type: "list", count: items.length });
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
  mode = "audio";
  if (!autoplay) return true;
  try {
    await audio.play();
    return true;
  } catch (issue) {
    remember({ code: 0, gaveUp: false, message: issue?.message || "The browser blocked the tape. Press play once more." });
    return false;
  }
}

function fallbackEmbed() {
  const node = host();
  if (!node) return false;
  mode = "embed";
  node.replaceChildren();
  frame = document.createElement("iframe");
  frame.src = embedSrc(index);
  frame.title = "YouTube playlist";
  frame.allow = "autoplay; encrypted-media; picture-in-picture";
  frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
  frame.setAttribute("frameborder", "0");
  node.appendChild(frame);
  playing = true;
  emit({ type: "state", state: 1 });
  return true;
}

function unmountEmbed() {
  const node = host();
  if (node) node.replaceChildren();
  frame = null;
}

export const tape = {
  /** "audio" when the front-ends are serving it, "embed" for the last-resort frame. */
  mode: () => mode,
  ready: () => listState === "ready",
  playing: () => playing,
  state: () => (playing ? 1 : -1),
  loading: () => listState === "loading",
  count: () => items.length || TAPE_COUNT,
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
  async play() {
    if (playing && mode === "audio") return true;
    unmountEmbed();
    try {
      await loadTapeList();
    } catch (issue) {
      remember({ code: 0, gaveUp: true, message: issue?.message || "No YouTube front-end answered." });
      return fallbackEmbed();
    }
    hostAt = 0;
    failures = 0;
    return load(index, { autoplay: true });
  },
  pause() {
    element()?.pause();
    unmountEmbed();
    playing = false;
    emit({ type: "state", state: -1 });
  },
  toggle() { if (playing) tape.pause(); else tape.play(); },
  next() {
    index = (index % Math.max(1, items.length || TAPE_COUNT)) + 1;
    hostAt = 0;
    if (playing) load(index, { autoplay: true });
    emit({ type: "track", index });
  },
  previous() {
    const total = Math.max(1, items.length || TAPE_COUNT);
    index = index <= 1 ? total : index - 1;
    hostAt = 0;
    if (playing) load(index, { autoplay: true });
    emit({ type: "track", index });
  },
  shuffle() {
    const total = Math.max(1, items.length || TAPE_COUNT);
    index = Math.floor(Math.random() * total) + 1;
    hostAt = 0;
    if (playing) load(index, { autoplay: true });
    emit({ type: "track", index });
  },
  seek(seconds) {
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
  playlistUrl: `https://www.youtube.com/playlist?list=${TAPE_PLAYLIST}`,
};
