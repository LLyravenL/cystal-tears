// listen.moe's song data, read by the server instead of the browser.
//
// Their playback state lives on a WebSocket and nowhere else. The page used to open that socket
// itself, and on some phones — the older ones this station exists for — it simply never delivered:
// the stream played, the card stayed at "tuning in". So the server keeps one socket warm and hands
// the answer out over plain HTTP, which the page already knows how to fetch.
//
// Node 22 has a WebSocket in its standard library, so this needs no dependency.

const GATEWAY = "wss://listen.moe/gateway_v2";
// No message for this long and the socket is considered dead even if it never said so.
const SILENCE_LIMIT = 75000;

const state = {
  ready: false,
  title: "",
  artist: "",
  anime: "",
  cover: "",
  listeners: 0,
  queue: [],
  at: 0,
};

let socket = null;
let retry = null;
let silence = null;
let started = false;

const artwork = (kind, file) => (file ? `/api/music/moe-cover/${kind}/${encodeURIComponent(file)}` : "");

/** One of their songs, in any of the shapes they send them. */
export function moeEntry(entry) {
  const song = entry?.song && typeof entry.song === "object" ? entry.song : entry;
  if (!song || typeof song !== "object") return null;
  const title = String(song.title || "").trim();
  if (!title) return null;
  const artists = Array.isArray(song.artists) ? song.artists : [];
  const artist = artists.map((one) => one?.nameRomaji || one?.name || "").filter(Boolean).join(", ");
  // `sources` is the show a song was written for: absent for the J-pop that never was a theme.
  const sources = Array.isArray(song.sources) ? song.sources : [];
  const anime = sources.map((one) => one?.nameRomaji || one?.name || "").filter(Boolean).join(", ");
  const albumImage = String((Array.isArray(song.albums) ? song.albums[0] : null)?.image || "").trim();
  const artistImage = String(artists[0]?.image || "").trim();
  const cover = albumImage
    ? /^https?:/.test(albumImage) ? albumImage : artwork("covers", albumImage)
    : artistImage
      ? /^https?:/.test(artistImage) ? artistImage : artwork("artists", artistImage)
      : "";
  return { title, artist, anime, cover };
}

/** A socket message folded into the state the route serves. Pure, so the checks can call it. */
export function moeMessage(message, current = state) {
  if (!message || message.op !== 1 || !message.d) return null;
  if (message.t === "TRACK_UPDATE" && message.d.song) {
    const song = moeEntry(message.d.song) || { title: "", artist: "", anime: "", cover: "" };
    return {
      ...current,
      ready: true,
      title: song.title,
      artist: song.artist,
      anime: song.anime,
      cover: song.cover,
      listeners: Number(message.d.listeners) || current.listeners || 0,
      at: Date.now(),
    };
  }
  if (message.t === "QUEUE_UPDATE" && Array.isArray(message.d.queue)) {
    const queue = message.d.queue
      .slice(0, 5)
      .map(moeEntry)
      .filter(Boolean)
      .map((song) => ({ title: song.title, artist: song.artist }));
    return { ...current, queue, at: Date.now() };
  }
  return null;
}

export function moeState() {
  return { ...state, queue: [...state.queue] };
}

function apply(next) {
  if (!next) return;
  Object.assign(state, next);
}

function scheduleRetry() {
  clearTimeout(retry);
  retry = setTimeout(connect, 10000);
  // A quiet room should never keep a process alive on its own.
  retry.unref?.();
}

/** Open (or keep open) the one socket the server holds for everybody. */
export function connect() {
  if (started) return;
  started = true;
  open();
}

function open() {
  clearTimeout(retry);
  if (typeof WebSocket === "undefined") return; // no socket in this runtime: the route stays empty
  try {
    socket = new WebSocket(GATEWAY);
  } catch {
    socket = null;
    scheduleRetry();
    return;
  }

  const touch = () => {
    clearTimeout(silence);
    silence = setTimeout(() => { try { socket?.close(); } catch { /* already gone */ } }, SILENCE_LIMIT);
    silence.unref?.();
  };
  touch();

  socket.addEventListener("open", () => {
    state.ready = true;
    touch();
  });

  socket.addEventListener("message", (event) => {
    touch();
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    // Their heartbeat: an op 0 carries a number we have to give straight back, or they hang up.
    if (message?.op === 0) {
      try { socket?.send(JSON.stringify({ op: 9, d: message.d?.heartbeat })); } catch { /* it will close */ }
      return;
    }
    apply(moeMessage(message));
  });

  const drop = () => {
    socket = null;
    state.ready = false;
    clearTimeout(silence);
    scheduleRetry();
  };
  socket.addEventListener("close", drop);
  socket.addEventListener("error", () => { try { socket?.close(); } catch { /* already gone */ } });
}
