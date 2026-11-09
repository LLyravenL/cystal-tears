// listen.moe, tuned in from the page itself.
//
// Their streams are public files (a Vorbis one and an MP3 fallback), but everything about playback —
// the song that is on, the queue, the listener count — lives on a WebSocket, not on an HTTP route.
// So when this station is chosen the room opens `wss://listen.moe/gateway_v2` and reads the state
// from there: it is the same socket their own site uses, and it needs no key.
//
// The MP3 endpoint is the whole reason the station is here: older Android browsers decode MP3 and
// refuse the first station's stream, and an <audio> element given the Vorbis one just errors.

export const LISTEN_MOE_STREAMS = ["https://listen.moe/fallback", "https://listen.moe/stream"];
const GATEWAY = "wss://listen.moe/gateway_v2";
// Their artwork comes through our own origin. The CDN is refused by some older phones — the very
// ones this station is here for — and a same-origin URL is one this page already knows how to load.
const artwork = (kind, file) => (file ? `/api/music/moe-cover/${kind}/${encodeURIComponent(file)}` : "");

let socket = null;
let retry = null;
let watchdog = null;
// A socket that opens into nothing is worse than no socket: an old browser can hold a connection in
// limbo forever, and the room would sit at "tuning in" while the stream plays. Give it this long.
const CONNECT_TIMEOUT = 12000;
let state = { ready: false, title: "", artist: "", anime: "", cover: "", listeners: 0, queue: [] };
const watchers = new Set();

export function onListenMoe(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

function emit() {
  for (const fn of watchers) {
    try { fn(state); } catch { /* a broken watcher must not stop the radio */ }
  }
}

// One of their songs, in any of the shapes they send them. `sources` is the show a song was written
// for — that is where an anime name comes from when there is one, and it is simply absent for the
// J-pop songs that were never a theme. Artwork is the album cover, falling back to the artist's own
// picture, both served from their CDN.
export function listenMoeEntry(entry) {
  if (!entry || typeof entry !== "object") return null;
  const title = String(entry.title || "").trim();
  if (!title) return null;
  const artists = Array.isArray(entry.artists) ? entry.artists : [];
  const artist = artists.map((one) => one?.nameRomaji || one?.name || "").filter(Boolean).join(", ");
  const sources = Array.isArray(entry.sources) ? entry.sources : [];
  const anime = sources.map((one) => one?.nameRomaji || one?.name || "").filter(Boolean).join(", ");
  const album = Array.isArray(entry.albums) ? entry.albums[0] : null;
  const albumImage = String(album?.image || "").trim();
  const artistImage = String(artists[0]?.image || "").trim();
  const cover = albumImage ? (/^https?:/.test(albumImage) ? albumImage : artwork("covers", albumImage))
    : artistImage ? (/^https?:/.test(artistImage) ? artistImage : artwork("artists", artistImage))
      : "";
  return { title, artist, anime, cover };
}

/** A socket message, folded into the state the card reads. Pure, so the checks can call it. */
export function listenMoeMessage(message, current = state) {
  if (!message || message.op !== 1 || !message.d) return null;
  if (message.t === "TRACK_UPDATE" && message.d.song) {
    const song = listenMoeEntry(message.d.song) || { title: "", artist: "", anime: "", cover: "" };
    return {
      ...current,
      ready: true,
      title: song.title,
      artist: song.artist,
      anime: song.anime,
      cover: song.cover,
      listeners: Number(message.d.listeners) || current.listeners || 0,
    };
  }
  if (message.t === "QUEUE_UPDATE" && Array.isArray(message.d.queue)) {
    const queue = message.d.queue.slice(0, 5).map(listenMoeEntry).filter(Boolean).map((song) => ({ title: song.title, artist: song.artist }));
    return { ...current, queue };
  }
  return null;
}

export function connectListenMoe() {
  if (socket || typeof WebSocket === "undefined") return;
  try {
    socket = new WebSocket(GATEWAY);
  } catch {
    socket = null;
    return;
  }
  socket.addEventListener("open", () => {
    clearTimeout(watchdog);
    watchdog = null;
    state = { ...state, ready: true };
    emit();
  });
  socket.addEventListener("message", (event) => {
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    // Their heartbeat: an op 0 carries a number we have to give straight back, or they hang up.
    if (message?.op === 0) {
      try { socket?.send(JSON.stringify({ op: 9, d: message.d?.heartbeat })); } catch { /* it will close itself */ }
      return;
    }
    const next = listenMoeMessage(message, state);
    if (next) { state = next; emit(); }
  });
  const drop = () => {
    socket = null;
    state = { ...state, ready: false };
    emit();
    clearTimeout(watchdog);
    watchdog = null;
    clearTimeout(retry);
    retry = setTimeout(connectListenMoe, 10000);
  };
  socket.addEventListener("close", drop);
  socket.addEventListener("error", () => { try { socket?.close(); } catch { /* already gone */ } });
  // Nothing arrived and nothing failed: hang up ourselves so the retry can do its work.
  clearTimeout(watchdog);
  watchdog = setTimeout(() => { try { socket?.close(); } catch { /* already gone */ } }, CONNECT_TIMEOUT);
}

export function disconnectListenMoe() {
  clearTimeout(retry);
  clearTimeout(watchdog);
  retry = null;
  watchdog = null;
  try { socket?.close(); } catch { /* already gone */ }
  socket = null;
  state = { ...state, ready: false };
}

export const listenMoe = {
  state: () => state,
  connect: connectListenMoe,
  disconnect: disconnectListenMoe,
};
