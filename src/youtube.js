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
// There is a third thing worth knowing, and it is about length rather than permission. A song is
// four minutes and a mix is fifty: the front-ends hand the browser one long file that buffers ahead
// by very little, and a stall twenty minutes in is a stall you hear and cannot skip past. YouTube's
// own player is built for hour-long uploads, so a long track asks the frame first and keeps the
// audio path as its rescue — the reverse of the short case, where the front-end is a second quicker.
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
  // The ceiling is the list we actually hold, not the constant: a playlist is read to its end now,
  // so it is longer than the one this constant was measured on.
  const total = items.length || TAPE_COUNT;
  const safe = Math.min(total, Math.max(1, Math.round(Number(index) || 1)));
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
let playToken = 0;
let frameWon = false;
// Whether the front-end audio path is known to work on this device: null unknown, true it played,
// false it refused. Only a device that has refused gets its player booted ahead of time.
let audioOk = null;
let level = 70;
let failures = 0;
// The errors that mean "this entry will never play in a frame", not "wait a second".
const BLOCKED = new Set([2, 5, 100, 101, 105, 150]);

// A four-minute song and a fifty-minute mix are not the same stream. The front-ends hand the browser
// one long file with no idea where it might stall, and a stall twenty minutes in is a stall you hear
// and cannot skip past; YouTube's own player is built for hour-long uploads and keeps a buffer ahead
// of itself. So a long track asks the frame first and keeps the audio path as its rescue — the
// reverse of the short case, where the front-end is a full second quicker to speak.
const LONG_TRACK_SECONDS = 20 * 60;
const isLongTrack = (track) => Number(track?.seconds) > LONG_TRACK_SECONDS;

// Which path this track started on, and how many front-ends a stall has already been moved through.
let frameFirst = false;
let stallTries = 0;
// Long mixes are the ones most likely to be blocked in a frame, and the one place where trying
// twice costs the listener half a minute. A refusal is remembered per video.
const frameRefused = new Set();

// A stream can also go quiet without ever raising an error: the socket is open, the bytes have
// stopped, and nothing is reported to the page. Waiting for an error that never comes is how a
// forty-minute mix turns into four minutes of music and dead air.
const STALL_GRACE_MS = 6000;
let stallTimer = null;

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
let framePosition = { id: "", elapsed: 0, duration: 0 };
let audioTrack = "";
let audioClockTrack = "";

function mountFrame(videoId, { autoplay }) {
  const node = host();
  if (!node) return false;
  node.replaceChildren();
  frame = document.createElement("iframe");
  const id = String(videoId || "");
  framePosition = { id, elapsed: 0, duration: 0 };
  frame.src = (id && videoEmbedSrc(id, { autoplay })) || embedSrc(index);
  frame.title = "YouTube tape";
  frame.allow = "autoplay; encrypted-media; picture-in-picture";
  frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
  frame.setAttribute("frameborder", "0");
  node.appendChild(frame);
  frame.addEventListener("load", () => {
    try {
      frame?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: TAPE_HOST_ID }), "https://www.youtube.com");
      // Keep a newly loaded player at the current level, including a fade already in progress.
      command("setVolume", [Math.round(level)]);
    } catch { /* a frame that will not talk is still a frame that may play */ }
  });
  frameTrack = id;
  mode = "embed";
  return true;
}

/** The player's own command channel — the protocol its API script uses, posted by hand. */
function command(func, args = []) {
  try {
    frame?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "https://www.youtube.com");
    return true;
  } catch { return false; }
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
    if (!/^https:\/\/(www\.)?youtube(-nocookie)?\.com$/.test(event.origin) || !frame || event.source !== frame.contentWindow) return;
    let data;
    try { data = typeof event.data === "string" ? JSON.parse(event.data) : event.data; } catch { return }
    if (!data || typeof data !== "object") return;
    // Only accept timing from the current frame and current track. The embed sends partial
    // infoDelivery messages, so retain the last valid value for fields it did not include.
    if (mode === "embed" && frameTrack && frameTrack === items[index - 1]?.id &&
        (data.event === "infoDelivery" || data.event === "initialDelivery") && data.info && typeof data.info === "object") {
      const { currentTime, duration } = data.info;
      if (typeof currentTime === "number" && Number.isFinite(currentTime) && currentTime >= 0) framePosition.elapsed = currentTime;
      if (typeof duration === "number" && Number.isFinite(duration) && duration > 0) framePosition.duration = duration;
    }
    // Commands sent before the iframe is ready can be lost; reapply the current gain once ready.
    if (data.event === "onReady" || data.event === "initialDelivery") command("setVolume", [Math.round(level)]);
    // A video that has finished is reported as playerState 0 — in `infoDelivery` on the plain
    // embed, and as `onStateChange` on the older player. Either one moves the tape on, the way a
    // CD changer drops to the next disc.
    // The frame names whatever it is holding — in `initialDelivery` before it plays, in
    // `infoDelivery` after. That is a title with no request of ours at all.
    const named = typeof data.info === "object" && data.info?.videoData;
    if (named?.title) {
      const track = items.find((item) => item?.id === (named.video_id || frameTrack));
      if (track && !track.title) {
        track.title = String(named.title);
        if (named.author) track.author = String(named.author);
        emit({ type: "meta" });
      }
    }

    const reported = data.event === "infoDelivery" ? Number(data.info?.playerState)
      : (data.event === "onStateChange" ? Number(data.info) : NaN);
    if (reported === 1 && mode === "embed") {
      heardPlayback = true;
      playing = true;
      frameWon = true;
      // Whatever the audio path was doing is now the second player: stop it.
      element()?.pause();
      return;
    }
    const ended = reported === 0;
    if (ended && mode === "embed") {
      tape.next();
      return;
    }
    if (data.event !== "onError") return;
    const code = Number(data.info);
    if (!BLOCKED.has(code) || mode !== "embed") return;
    // A long track was sent to the frame on purpose, so one refusal is not bad luck to be skipped
    // past — it is the answer, and the audio path is the one that has to carry this mix. Nothing is
    // reported: the mix plays either way, and which door it came through is our business, not the
    // listener's.
    if (frameFirst) {
      frameFirst = false;
      frameRefused.add(frameTrack);
      tape.preferAudio();
      return;
    }
    failures += 1;
    remember({ code, gaveUp: false, message: `YouTube will not embed track ${index} (error ${code}).` });
    // One refusal is bad luck; two in a row means this playlist still cannot be embedded, and the
    // only honest thing left is to play the audio itself.
    if (failures < 2) { tape.next(); return; }
    tape.preferAudio();
  });
}

// How a track actually starts. Two ways to play, run in an order that gets sound out fastest:
//
//   1. The audio element, fed by a front-end. It has no player to download, so it is usually
//      speaking within half a second — on an old phone, several seconds before YouTube's player
//      has even finished arriving.
//   2. The YouTube frame, which is the guarantee. It is brought in by itself after a moment if the
//      audio path has not started, and straight away on a device where it already refused once.
//
// The button flips on the press, not on the first byte: `playing` is optimistic, and the state is
// corrected when the frame says it is really playing.
function startFrame(token, id) {
  if (token !== playToken || frameWon || mode === "audio") return;
  if (frame && frameTrack === id) {
    command("setVolume", [Math.round(level)]);
    command("playVideo");
    // A prewarmed frame that ignores the command still gets replaced, just later.
    clearTimeout(playCheck);
    playCheck = setTimeout(() => {
      if (token !== playToken || heardPlayback || mode !== "embed") return;
      mountFrame(id, { autoplay: true });
    }, 1500);
    return;
  }
  mountFrame(id, { autoplay: true });
}

/**
 * Start whatever is on the deck, by whichever path suits it: the frame for a long mix, the
 * front-end for a song.
 */
function startCurrent() {
  const track = items[index - 1];
  if (track && isLongTrack(track) && !frameRefused.has(track.id)) {
    // The audio element has to be taken out of the way first, and told this is a change of record
    // rather than the tape stopping, or the button would flicker off and on again.
    mode = "embed";
    element()?.pause();
    return startPlayback();
  }
  if (mode === "audio") return load(index, { autoplay: true });
  return startPlayback();
}

async function startPlayback() {
  const token = (playToken += 1);
  const track = items[index - 1];
  const id = track?.id || "";
  if (!id) return false;
  playing = true;
  heardPlayback = false;
  frameWon = false;
  stallTries = 0;
  // Reset here rather than only on the long path: a short track after a long one must not inherit
  // the long one's order.
  frameFirst = isLongTrack(track) && !frameRefused.has(id);
  emit({ type: "state", state: 1 });
  requestMeta(3);

  // A mix of half an hour or more: the frame carries it, and the front-ends are the fallback. The
  // audio element is stopped first — it may still be holding the previous record — and told this is
  // a change of record rather than the tape stopping.
  if (frameFirst) {
    mode = "embed";
    element()?.pause();
    startFrame(token, id);
    return true;
  }

  const audio = element();
  let frameTimer = null;
  const bringTheFrameIn = () => {
    clearTimeout(frameTimer);
    startFrame(token, id);
  };

  if (audio && audioOk !== false && hosts.length) {
    attach(audio);
    hostAt = 0;
    const url = audioSrc(hosts[0], id);
    if (audioTrack !== id || audio.getAttribute("src") !== url) { audioClockTrack = ""; audio.src = url; }
    audioTrack = id;
    Promise.resolve(audio.play()).then(() => {
      if (token !== playToken) { audio.pause(); return; }
      if (frameWon) { audio.pause(); return; }
      // The audio path won: keep it, and take the frame away before it can start talking too.
      audioOk = true;
      audioClockTrack = id;
      mode = "audio";
      clearTimeout(frameTimer);
      unmountEmbed();
      playing = true;
      emit({ type: "state", state: 1 });
    }).catch(() => {
      audioOk = false;
      bringTheFrameIn();
    });
    // No sound within a moment? The frame comes in behind it, so the wait is never open-ended.
    frameTimer = setTimeout(bringTheFrameIn, 1200);
    return true;
  }

  bringTheFrameIn();
  return true;
}

// ---------------------------------------------------------------------------------------------
// The audio rescue

function attach(audio) {
  if (!audio || audio.dataset.wired) return;
  audio.dataset.wired = "1";
  audio.addEventListener("play", () => { audioClockTrack = audioTrack; playing = true; error = null; emit({ type: "state", state: 1 }); });
  audio.addEventListener("pause", () => {
    // While the frame is the player, this element pausing is the race being called off — not the
    // tape stopping.
    if (mode === "embed") return;
    playing = false;
    emit({ type: "state", state: -1 });
  });
  audio.addEventListener("ended", () => { tape.next(); });

  // The rim reads the audio element directly, without repainting the whole page on timeupdate.
  // This event still tells the stall watcher that sound is coming out.
  audio.addEventListener("timeupdate", () => { clearTimeout(stallTimer); });

  const watchForStall = () => {
    if (mode !== "audio" || !playing) return;
    clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      if (mode !== "audio" || !playing || audio.paused) return;
      if (stallTries >= Math.min(2, hosts.length)) return; // tried enough: leave it to the error path
      stallTries += 1;
      hostAt = (hostAt + 1) % Math.max(1, hosts.length);
      resumeOn(audio, audio.currentTime);
    }, STALL_GRACE_MS);
  };
  audio.addEventListener("waiting", watchForStall);
  audio.addEventListener("stalled", watchForStall);
  audio.addEventListener("playing", () => clearTimeout(stallTimer));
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

/**
 * Pick the same track up again on a different front-end, at the point it had reached.
 *
 * A stalled stream cannot be nursed back: the connection has to be replaced. The position is put
 * back once the new one knows its own length — and if that stream will not seek, it plays from its
 * own beginning rather than staying silent, which is the better of the two failures.
 */
function resumeOn(audio, at) {
  const track = items[index - 1];
  if (!audio || !track || !hosts.length) return;
  const resume = Math.max(0, Number(at) || 0);
  const place = () => {
    audio.removeEventListener("loadedmetadata", place);
    if (resume > 1) { try { audio.currentTime = resume; } catch { /* a stream that will not seek */ } }
    Promise.resolve(audio.play()).catch(() => {});
  };
  audio.addEventListener("loadedmetadata", place);
  audioClockTrack = "";
  audioTrack = track.id;
  audio.src = audioSrc(hosts[hostAt], track.id);
  try { audio.load(); } catch { /* the element keeps the source it had */ }
}

// Enrich the fast local list without interrupting the selected track or losing playlist-only
// songs. Metadata can arrive while a song is already playing, so keep item objects and order.
async function refreshTapeList() {
  try {
    const response = await fetch("/api/music/tape", { headers: { Accept: "application/json" }, credentials: "same-origin" });
    if (!response.ok) return;
    const body = await response.json();
    if (!Array.isArray(body?.items)) return;
    const byId = new Map(items.map((item) => [item.id, item]));
    for (const incoming of body.items) {
      if (!incoming?.id || !/^[\w-]{11}$/.test(incoming.id)) continue;
      const existing = byId.get(incoming.id);
      if (existing) {
        for (const key of ["title", "author", "seconds"]) {
          if (!existing[key] && incoming[key]) existing[key] = incoming[key];
        }
      } else {
        const item = { ...incoming };
        items.push(item);
        byId.set(item.id, item);
      }
    }
    if (body.playlist) playlist = String(body.playlist);
    if (Array.isArray(body.hosts)) hosts = [...new Set([...hosts, ...body.hosts])];
    emit({ type: "list", count: items.length });
  } catch { /* local collection remains usable if the remote playlist is unavailable */ }
}

export async function loadTapeList() {
  if (listState === "ready") return items;
  if (listing) return listing;
  listState = "loading";
  listing = (async () => {
    try {
      const response = await fetch("/api/music/tape?initial=1", { headers: { Accept: "application/json" }, credentials: "same-origin" });
      const body = await response.json().catch(() => null);
      if (body?.playlist) playlist = String(body.playlist);
      items = Array.isArray(body?.items) ? body.items.filter((item) => item?.id) : [];
      hosts = Array.isArray(body?.hosts) && body.hosts.length ? body.hosts : [];
      if (!items.length) throw new Error(body?.error || "The playlist could not be read.");
      listState = "ready";
      if (index === 1 && items.length > 1) index = Math.floor(Math.random() * items.length) + 1;
      emit({ type: "list", count: items.length });
      requestMeta();
      void refreshTapeList();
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
  stallTries = 0;
  // Let the browser read ahead. On a long file that buffer is the only thing standing between a
  // slow minute on the network and a hole in the music.
  audio.preload = "auto";
  const url = audioSrc(hosts[hostAt] || "", track.id);
  if (audioTrack !== track.id || audio.getAttribute("src") !== url) { audioClockTrack = ""; audio.src = url; }
  audioTrack = track.id;
  audio.volume = Math.min(1, Math.max(0, level / 100));
  if (!autoplay) return true;
  try {
    await audio.play();
    audioClockTrack = track.id;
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
      if (!row.title && item.id) askFrontEnd(item);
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

// When our own route cannot reach YouTube — and only then — ask a front-end from the page itself:
// they answer with CORS open, so a name is still one request away. Asked once per video: the retry
// loop used to re-ask for every nameless row on every pass, which on a slow phone is a dozen
// requests in flight at once.
const frontAsked = new Set();

async function askFrontEnd(item) {
  if (!item?.id || frontAsked.has(item.id)) return false;
  frontAsked.add(item.id);
  // While a track is playing, one front-end at a time: a name is decoration, and three requests in
  // flight are three requests competing with the stream for the same connection.
  const reach = playing && mode === "audio" ? 1 : 2;
  for (const host of hosts.slice(0, reach)) {
    try {
      const response = await fetch(`${host}/api/v1/videos/${item.id}`, { signal: AbortSignal.timeout(6000) });
      if (!response.ok) continue;
      const body = await response.json().catch(() => null);
      if (body?.title) {
        item.title = String(body.title);
        item.author = String(body.author || item.author || "");
        emit({ type: "meta" });
        return true;
      }
    } catch { /* the next one gets a turn */ }
  }
  return false;
}

// A new order for the next lap. The track that just played goes to the back, so the lap is a full
// one and the same song cannot come round twice in a row.
function reshuffle() {
  if (items.length < 2) return;
  const played = items[index - 1] || null;
  const rest = items.filter((item) => item !== played);
  items = played ? [...shuffled(rest), played] : shuffled(rest);
  index = 0;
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
  // Never borrow an old audio element's clock for a different track or for the YouTube frame.
  position: () => {
    const track = items[index - 1];
    if (!track) return { elapsed: 0, duration: 0 };
    const source = mode === "audio" && audioClockTrack === track.id ? element()
      : mode === "embed" && framePosition.id === track.id ? framePosition : null;
    const elapsed = Number(mode === "audio" ? source?.currentTime : source?.elapsed);
    const reported = Number(source?.duration);
    const duration = Number.isFinite(reported) && reported > 0 ? reported : Number(track.seconds) || 0;
    return { elapsed: Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : 0, duration: Math.max(0, duration) };
  },
  time: () => tape.position().elapsed,
  duration: () => tape.position().duration,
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
    if (playing) startCurrent();
    emit({ type: "track", index });
    if (!playing) tape.prepare();
    requestMeta(4);
  },
  async play() {
    if (playing) return true;
    error = null;
    const token = playToken;
    if (!items.length) await loadTapeList().catch(() => {});
    if (token !== playToken) return false; // paused or switched sources while the list was loading
    if (!items.length) {
      remember({ code: 0, gaveUp: true, message: "The collection could not be read — try again in a minute." });
      return false;
    }
    if (mode === "audio" && !isLongTrack(items[index - 1])) {
      failures = 0;
      return load(index, { autoplay: true });
    }
    return startPlayback();
  },
  pause() {
    playToken += 1;
    clearTimeout(playCheck);
    clearTimeout(stallTimer);
    stallTries = 0;
    element()?.pause();
    unmountEmbed();
    playing = false;
    emit({ type: "state", state: -1 });
    // Boot the next frame quietly in the background, so the next press of play is not the wait.
    setTimeout(() => { if (!playing) tape.prepare(); }, 600);
  },
  /** Boot the player silently, without claiming to be playing. Called when the collection opens. */
  async prepare() {
    if (playing) return false;
    if (!items.length) await loadTapeList().catch(() => {});
    if (playing) return false;
    const track = items[index - 1];
    const id = track?.id || "";
    if (!id) return false;
    // A long mix or a device that refused the audio path can have a silent frame ready.
    if (audioOk === false || (isLongTrack(track) && !frameRefused.has(id))) {
      if (frame && frameTrack === id) return true;
      return mountFrame(id, { autoplay: false });
    }
    // Start connecting and fetching metadata while idle; never call play without the user.
    const audio = element();
    if (!audio || !hosts.length) return false;
    const url = audioSrc(hosts[0], id);
    audio.preload = "metadata";
    if (audioTrack !== id || audio.getAttribute("src") !== url) { audioClockTrack = ""; audio.src = url; }
    audioTrack = id;
    return true;
  },
  toggle() { if (playing) tape.pause(); else tape.play(); },
  next() {
    const total = Math.max(1, items.length || TAPE_COUNT);
    // A whole pass earns a new order. The reel never ends, and hearing the same sequence start over
    // from the top is how you notice a loop; reshuffling means a second lap is a different record.
    if (index >= total) reshuffle();
    index = (index % Math.max(1, items.length || TAPE_COUNT)) + 1;
    hostAt = 0;
    if (playing) startCurrent();
    emit({ type: "track", index });
    if (!playing) tape.prepare();
    requestMeta(4);
  },
  previous() {
    const total = Math.max(1, items.length || TAPE_COUNT);
    index = index <= 1 ? total : index - 1;
    hostAt = 0;
    if (playing) startCurrent();
    emit({ type: "track", index });
    if (!playing) tape.prepare();
    requestMeta(4);
  },
  shuffle() {
    const total = Math.max(1, items.length || TAPE_COUNT);
    index = Math.floor(Math.random() * total) + 1;
    hostAt = 0;
    if (playing) startCurrent();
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
    // YouTube's iframe is an independent player; changing the HTML audio element does not fade it.
    if (frame) command("setVolume", [Math.round(level)]);
  },
  level: () => level,
  error: () => error,
  get playlistUrl() { return `https://www.youtube.com/playlist?list=${playlist}`; },
};
