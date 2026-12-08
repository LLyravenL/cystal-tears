// Music room: one live anime radio and the cover art that goes with it.
//
// R/a/dio (r-a-d.io) is a volunteer-run, DJ'd anime-music station. Its public API happens to hand
// over everything the music page needs: the full-length now-playing track, the on-air DJ's name,
// colour and avatar, a queue with real timestamps, and tags that spell out the anime the song is
// from. We cache that hard: one small station should never see a request per open tab.
//
// The stream itself is never proxied. The browser talks to them directly, so their bandwidth bill
// stays exactly what it would be without us.

import { readFileSync } from "node:fs";
import { connect as connectMoe, moeState, moeMessage, moeEntry } from "./moe-gateway.mjs";

export const RADIO_API = "https://r-a-d.io/api";
// Their API answers on both of their own hostnames. A datacenter host is sometimes refused by one
// of them and not the other, so the room asks both before it decides the station is quiet.
const RADIO_HOSTS = [RADIO_API, "https://r-a.d.io/api"];

// The second station. R/a/dio serves its stream in a way some older Android browsers will not
// decode, so the room offers one that speaks plain MP3 to everyone. From listen.moe's own docs:
//   Vorbis  https://listen.moe/stream    (best bandwidth, but a phone that only knows MP3 refuses it)
//   MP3     https://listen.moe/fallback  (128kbps, decodes anywhere)
// Their playback state is on a WebSocket, not an HTTP route, so the room reads that in the page
// itself; this route only has to name the station and hand out the streams.
export const LISTEN_MOE_STREAMS = ["https://listen.moe/fallback", "https://listen.moe/stream"];
export const LISTEN_MOE_STREAM = LISTEN_MOE_STREAMS[0];
export const RADIO_STREAM = "https://r-a-d.io/main";
export const RADIO_ATTRIBUTION = "Radio by R/a/dio · r-a-d.io";

// R/a/dio asks visitors to identify themselves; a plain "node-fetch" default gets them blocked.
const USER_AGENT = "CrystalTears/0.8 (anime watch site; +https://github.com/LLyravenL/cystal-tears)";

// "Artist - Title", and the artist may itself contain a dash ("Pile & Tokui Sora - Zurui yo").
// Everything before the *first* separator is the artist, the rest is the song.
export function splitMeta(meta) {
  // Some tracks come through with the artist missing and a leading dash where it would have been:
  // "- songbird (…)". That dash is not part of the title.
  const text = String(meta || "").replace(/\s+/g, " ").trim().replace(/^[-–—:]+\s*/, "");
  const at = text.indexOf(" - ");
  if (at < 0) return { artist: "", title: text };
  return { artist: text.slice(0, at).trim(), title: text.slice(at + 3).trim() };
}

// The station tags the anime *and* which theme it is: "valvrave the liberator ed 3". Searching that
// string finds nothing, so the trailing theme marker is dropped before we ask for cover art.
export function cleanAnimeName(text) {
  let out = String(text || "").replace(/\s+/g, " ").trim();
  out = out.replace(/\s(?:op|opening|ed|ending|ost|in|insert song|theme song|image song)\s*\d{0,2}$/i, "");
  out = out.replace(/\s(?:op|ed)-?\s*\d{1,2}$/i, "");
  out = out.replace(/[\s\-–—:]+$/, "");
  return out.trim();
}

// AniList's search is literal: a title with a stray word finds nothing. Try the name the station
// gave, then the cleaned name, then progressively shorter prefixes — the first hit wins, and every
// attempt is cached, so a repeated song costs nothing.
export function animeQueries(raw) {
  const base = String(raw || "").replace(/\s+/g, " ").trim();
  const clean = cleanAnimeName(base);
  const words = clean ? clean.split(" ") : [];
  const ladder = [base, clean];
  if (words.length > 4) ladder.push(words.slice(0, 4).join(" "));
  if (words.length > 2) ladder.push(words.slice(0, 3).join(" "));
  if (words.length > 1) ladder.push(words.slice(0, 2).join(" "));
  // "My Hero Academia Season" would match nothing useful; a prefix must end on a real word.
  const STOP = new Set(["the", "a", "an", "of", "season", "part", "movie", "and", "no", "wa", "ga"]);
  return [...new Set(ladder.filter((q) => q && q.length > 1 && !STOP.has(q.split(" ").at(-1).toLowerCase())))];
}

// AniList is the first place we look because its id opens our own title page. It is not the only
// place: MyAnimeList's public API (Jikan) indexes a lot of the small shows a radio DJ will play, and
// a MAL id is enough to open the same page through the Jikan route the site already uses.
export const JIKAN_API = "https://api.jikan.moe/v4";

export function jikanMatch(hit) {
  if (!hit || !hit.mal_id) return null;
  const cover =
    hit.images?.webp?.large_image_url ||
    hit.images?.webp?.image_url ||
    hit.images?.jpg?.large_image_url ||
    hit.images?.jpg?.image_url ||
    "";
  if (!cover) return null;
  return {
    id: hit.mal_id,
    idAniList: null,
    idMal: hit.mal_id,
    title: { english: hit.title_english || "", romaji: hit.title || "" },
    cover,
    bannerImage: "",
    seasonYear: hit.year || 0,
    format: hit.type || "",
    source: "jikan",
  };
}


// ---------------------------------------------------------------------------------------------
// The tape.
//
// The playlist is unlisted and its videos are other people's uploads, most of which refuse to be
// played inside a frame: that is what YouTube's 105/150 means, and no permalink of ours can undo it.
// So the tape is not played in an iframe at all. A YouTube front-end (Invidious, then Piped) is
// asked for the playlist, and the audio of each track is taken as audio — an <audio> element has no
// idea whether the uploader allows embedding, and never shows a video either.
//
// Nothing is proxied: the browser fetches the audio from the front-end itself, the same way it
// fetches the radio from r-a-d.io. If every front-end is down the room says so and offers the
// playlist, instead of pretending to play.

export const TAPE_PLAYLIST = "PLMacr1qBzhgDH45nxFfFxh5tOpZCvlX3w";

// The hosts /api/art may fetch from: artwork this site draws, and nothing else.
export const ART_HOSTS = new Set([
  "s4.anilist.co",
  "img.anili.st",
  "cdn.myanimelist.net",
  "media.kitsu.app",
  "media.kitsu.io",
  "image.tmdb.org",
  "i.ytimg.com",
  "static.r-a.d.io",
  "r-a.d.io",
  "media.listen.moe",
  "listen.moe",
]);

// The playlist is being rebuilt out of videos that actually allow embedding, so which one the tape
// plays is a setting, not a constant: TAPE_PLAYLIST_ID swaps it without a rebuild.
export function tapePlaylistId(env = process.env) {
  const id = String(env.TAPE_PLAYLIST_ID || "").trim();
  return /^[\w-]{10,64}$/.test(id) ? id : TAPE_PLAYLIST;
}

// YouTube's oEmbed endpoint answers 401/404 for a video that refuses to be framed, and 200 with its
// title for one that does not. No key, no scraping: one request per video tells you which half of a
// playlist can be embedded, which is exactly what rebuilding it needs.
export function oembedUrl(videoId) {
  return `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`;
}

// The tape can also be a plain list of videos kept in the repo (data/tape.json). That needs no
// playlist at all, which is the point: a playlist inherits every video's embedding setting at once,
// while a list can carry a single unembeddable video and still play the other 199.
export function tapeIds(env = process.env) {
  const fromEnv = String(env.TAPE_IDS || "").split(/[\s,]+/).map(videoIdFrom).filter(Boolean);
  if (fromEnv.length) return [...new Set(fromEnv)];
  try {
    const body = JSON.parse(readFileSync(new URL("../data/tape.json", import.meta.url), "utf8"));
    const ids = (Array.isArray(body) ? body : body.ids || []).map(videoIdFrom).filter(Boolean);
    return [...new Set(ids)];
  } catch {
    return [];
  }
}

export function oembedQuery(videoId) {
  return oembedUrl(videoId);
}

export function videoIdFrom(value) {
  const text = String(value || "").trim();
  const direct = text.match(/^[\w-]{11}$/);
  if (direct) return direct[0];
  const match = text.match(/(?:v=|youtu\.be\/|\/embed\/|\/shorts\/)([\w-]{11})/);
  return match ? match[1] : "";
}

// Public front-ends, tried in order. More than one because they are volunteer-run and one may be
// having a bad day; the order is roughly "most likely to still answer".
export const INVIDIOUS_HOSTS = [
  "https://inv.nadeko.net",
  "https://invidious.nerdvpn.de",
  "https://yewtu.be",
  "https://iv.melmac.space",
];

export const PIPED_HOSTS = [
  "https://pipedapi.kavin.rocks",
  "https://api.piped.private.coffee",
  "https://pipedapi.adminforge.de",
];

// Which front-ends to try. TAPE_HOSTS lets an operator point the tape at their own instance
// (comma-separated) without touching the code — that is the escape hatch if the public ones are
// blocked from the browser or from the server.
export function tapeHosts(env = process.env) {
  const extra = String(env.TAPE_HOSTS || "")
    .split(",")
    .map((host) => host.trim().replace(/\/+$/, ""))
    .filter((host) => /^https?:\/\/[^\s]+$/.test(host));
  return [...new Set([...extra, ...INVIDIOUS_HOSTS])];
}

// One stable URL per track, proxied by the instance so it does not expire or bind to an IP.
export function tapeAudioUrl(host, videoId, itag = 140) {
  const base = String(host || "").replace(/\/+$/, "");
  return `${base}/latest_version?id=${encodeURIComponent(videoId)}&itag=${itag}&local=true`;
}

export function tapeItemsFromInvidious(body) {
  return (body?.videos || [])
    .map((video) => ({
      id: String(video?.videoId || ""),
      title: String(video?.title || "").slice(0, 140),
      author: String(video?.author || "").slice(0, 120),
      seconds: Number(video?.lengthSeconds) || 0,
    }))
    .filter((video) => /^[\w-]{11}$/.test(video.id));
}

export function tapeItemsFromPiped(body) {
  return (body?.relatedStreams || [])
    .map((video) => ({
      id: String(video?.url || "").replace(/^.*[?&]v=/, "").slice(0, 11),
      title: String(video?.title || "").slice(0, 140),
      author: String(video?.uploader || "").slice(0, 120),
      seconds: Number(video?.duration) || 0,
    }))
    .filter((video) => /^[\w-]{11}$/.test(video.id));
}

// Twelve pages of two hundred is far more than any club playlist; the ceiling is there so a runaway
// or hostile playlist cannot hold the room hostage, not because anyone will reach it.
export const TAPE_MAX_TRACKS = 2000;
export const TAPE_MAX_PAGES = 12;
// A whole playlist is read in one go and then cached for six hours, so the first visitor may wait a
// few seconds for a second and third page. Not indefinitely: past this the list is what it is.
const TAPE_PAGE_BUDGET_MS = 20000;

/**
 * The tape as a whole: every track of the playlist, in the playlist's order, plus anything the repo's
 * own list knows about that the playlist no longer returns.
 *
 * The list in `data/tape.json` was built from a single page of this playlist — two hundred of them —
 * and then taken as the whole tape, which is why the room kept saying two hundred while the playlist
 * had three hundred and seventy. The union is the tape: no track is lost either way.
 */
export function mergeTapeList(items = [], ids = []) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const id = String(item?.id || "");
    if (!/^[\w-]{11}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(item);
  }
  for (const value of ids) {
    const id = String(value || "").trim();
    if (!/^[\w-]{11}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({ id });
  }
  return out;
}

/**
 * Add the tracks of one page to the list, skipping any video already in it.
 *
 * Pure on purpose: an instance that ignores `page` answers with the same two hundred every time, and
 * the only thing that stops that from becoming an endless loop is remembering what has been seen.
 */
export function addTapeItems(all = [], page = [], seen = new Set(), limit = TAPE_MAX_TRACKS) {
  for (const item of page) {
    if (all.length >= limit) break;
    const id = String(item?.id || "");
    if (!/^[\w-]{11}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    all.push(item);
  }
  return all;
}

const UA = { Accept: "application/json", "User-Agent": USER_AGENT };

// One oEmbed answer per video, cached for a month: the title, who made it, and — because YouTube
// answers 401/404 for anything the owner has closed to frames — whether it can be embedded at all.
async function oembedAnswer(videoId, cached) {
  return cached("music-oembed-" + videoId, 30 * 86400000, async () => {
    let embeddable = true;
    let status = 0;
    try {
      const r = await fetch(oembedUrl(videoId), {
        headers: { Accept: "application/json", "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(7000),
      });
      if (r.ok) {
        const body = await r.json().catch(() => null);
        return { embeddable: true, title: body?.title || "", author: body?.author_name || "" };
      }
      embeddable = false;
      status = r.status;
    } catch {
      // YouTube unreachable (a blocked egress, a bad minute): the title is still worth chasing
      // somewhere else rather than leaving the room with nothing to print.
      embeddable = false;
    }
    const named = await titleFromFrontEnd(videoId);
    return { embeddable, status, title: named?.title || "", author: named?.author || "" };
  });
}

// A title, when YouTube's own answer is out of reach: ask the front-ends we already use for audio.
// Two of them, not all of them, because nobody should wait on a list of mirrors to see a song name.
async function titleFromFrontEnd(videoId) {
  for (const host of tapeHosts().slice(0, 2)) {
    try {
      const r = await fetch(`${host}/api/v1/videos/${videoId}`, {
        headers: { Accept: "application/json", "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(6000),
      });
      if (r.ok) {
        const body = await r.json().catch(() => null);
        if (body?.title) return { title: String(body.title), author: String(body.author || "") };
      }
    } catch { /* the next one gets a turn */ }
  }
  return null;
}

/**
 * Every video in a playlist, not just the first pageful.
 *
 * Invidious pages with `?page=`, Piped with the `nextpage` token it hands back, and both stop on
 * their own: a page that adds nothing new — an instance that ignored the number, or the last page —
 * ends the walk rather than being asked again.
 */
async function resolveTape(listId) {
  const invidious = tapeHosts();
  const started = Date.now();
  const outOfTime = () => Date.now() - started > TAPE_PAGE_BUDGET_MS;
  for (const host of invidious) {
    try {
      const items = [];
      const seen = new Set();
      for (let page = 1; page <= TAPE_MAX_PAGES && !outOfTime() && items.length < TAPE_MAX_TRACKS; page += 1) {
        const r = await fetch(`${host}/api/v1/playlists/${listId}${page > 1 ? `?page=${page}` : ""}`, { headers: UA, signal: AbortSignal.timeout(9000) });
        if (!r.ok) break;
        const body = await r.json().catch(() => null);
        const before = items.length;
        addTapeItems(items, tapeItemsFromInvidious(body), seen);
        if (items.length === before) break; // the last page, or an instance that ignores `page`
        const total = Number(body?.videoCount) || 0;
        if (total && items.length >= total) break;
      }
      if (items.length) return { host, source: "invidious", hosts: [host, ...invidious.filter((h) => h !== host)], count: items.length, items };
    } catch { /* the next front-end gets a turn */ }
  }
  for (const host of PIPED_HOSTS) {
    try {
      const items = [];
      const seen = new Set();
      let token = "";
      for (let page = 1; page <= TAPE_MAX_PAGES && !outOfTime() && items.length < TAPE_MAX_TRACKS; page += 1) {
        const r = await fetch(`${host}/playlists/${listId}${token ? `?nextpage=${encodeURIComponent(token)}` : ""}`, { headers: UA, signal: AbortSignal.timeout(9000) });
        if (!r.ok) break;
        const body = await r.json().catch(() => null);
        const before = items.length;
        addTapeItems(items, tapeItemsFromPiped(body), seen);
        if (items.length === before) break;
        token = String(body?.nextpage || "");
        if (!token) break;
      }
      // Piped lists the playlist but is not a media host here: the audio still comes from Invidious,
      // whose URL for a track is stable and proxied.
      if (items.length) return { host: invidious[0], source: "piped", hosts: invidious, count: items.length, items };
    } catch { /* the next front-end gets a turn */ }
  }
  throw new Error("No YouTube front-end answered for the playlist.");
}

// Demo mode has no network: five real track ids from the playlist so the room still has something
// to lay out.
const DEMO_TAPE = {
  host: INVIDIOUS_HOSTS[0],
  source: "demo",
  hosts: INVIDIOUS_HOSTS,
  count: 2,
  items: [
    { id: "wPgZaUGK4kU", title: "Demo track one", author: "demo", seconds: 240 },
    { id: "dQw4w9WgXcQ", title: "Demo track two", author: "demo", seconds: 213 },
  ],
};

const stamp = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n * 1000 : 0;
};

// The station answers with seconds; the page works in milliseconds so a running progress ring can
// be computed from the response without a second request per second.
export function normalizeRadio(body = {}) {
  const main = body?.main && typeof body.main === "object" ? body.main : {};
  const now = splitMeta(main.np);
  const startedAt = stamp(main.start_time);
  const endsAt = stamp(main.end_time);
  const fetchedAt = stamp(main.current) || startedAt;
  const dj = main.dj && typeof main.dj === "object" ? main.dj : {};
  const enter = (item) => ({ ...splitMeta(item?.meta), at: stamp(item?.timestamp) });
  const anime = (Array.isArray(main.tags) ? main.tags : []).map((t) => String(t)).join(" ").trim();
  return {
    station: "R/a/dio",
    stream: RADIO_STREAM,
    title: now.title,
    artist: now.artist,
    // The station tags the current anime one word at a time, so joining them back gives the title
    // we can look up for cover art. ("Ore", "ga", "Suki"… → "Ore ga Suki na no wa Imouto…")
    anime,
    // What we actually search for, and what the page prints next to "Anime".
    animeName: cleanAnimeName(anime),
    listeners: Number(main.listeners) || 0,
    startedAt,
    endsAt,
    fetchedAt,
    dj: {
      name: String(dj.djname || main.djname || "").slice(0, 60),
      image: String(dj.djimage || "").slice(0, 120),
      // "51 155 185" → the page tints the glass with the DJ's own colour.
      color: String(dj.djcolor || "").slice(0, 40),
    },
    queue: (Array.isArray(main.queue) ? main.queue : []).slice(0, 8).map(enter),
    lastPlayed: (Array.isArray(main.lp) ? main.lp : []).slice(0, 5).map(enter),
  };
}

// The station, plus whichever song its gateway has most recently announced. The socket lives on
// this server (see moe-gateway.mjs): the page fetches this route like any other, which is the one
// thing that works on every browser we have met.
export function listenMoeStation(fetchedAt = Date.now()) {
  connectMoe();
  const moe = moeState();
  return {
    station: "listen.moe",
    stream: LISTEN_MOE_STREAM,
    streams: [...LISTEN_MOE_STREAMS],
    title: moe.title,
    artist: moe.artist,
    anime: moe.anime,
    animeName: moe.anime,
    listeners: moe.listeners,
    cover: moe.cover,
    startedAt: moe.startedAt || 0,
    endsAt: moe.endsAt || 0,
    fetchedAt,
    // When the gateway last spoke, so the page can tell a live song from a remembered one.
    announcedAt: moe.at || 0,
    onAir: !!moe.ready && !!moe.title,
    dj: { name: "listen.moe", image: "", color: "" },
    queue: moe.queue,
    socket: true,
  };
}

// How long the current track has been playing, at the moment the station answered.
export function elapsedOf(radio) {
  if (!radio?.startedAt || !radio?.fetchedAt) return 0;
  return Math.max(0, radio.fetchedAt - radio.startedAt);
}

// A canned answer for previews on a machine that cannot reach the station (a sandbox, a demo).
// It is opt-in, it says so on the page, and it is never a fallback: with MUSIC_DEMO unset the route
// behaves exactly as it does in production.
const DEMO = {
  main: {
    np: "Lia - Toki wo Kizamu Uta",
    listeners: 128,
    current: Math.floor(Date.now() / 1000),
    start_time: Math.floor(Date.now() / 1000) - 96,
    end_time: Math.floor(Date.now() / 1000) + 174,
    djname: "AFK",
    dj: { djname: "Hanyuu-sama", djimage: "", djcolor: "51 155 185" },
    queue: [
      { meta: "Ceui - Madoromi no Rakuen", timestamp: Math.floor(Date.now() / 1000) + 174 },
      { meta: "JAM Project - The everlasting", timestamp: Math.floor(Date.now() / 1000) + 420 },
    ],
    lp: [{ meta: "Purely Monster - Secret Story", timestamp: Math.floor(Date.now() / 1000) - 96 }],
    tags: ["Clannad", "After", "Story"],
  },
};

const TAPE_CHECK_PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Tape check — which videos can be embedded</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; padding: 28px; font: 14px/1.55 ui-sans-serif, system-ui, -apple-system, sans-serif;
         color: #3c3b30; background: #f4f2ea; }
  h1 { font-size: 18px; letter-spacing: -0.01em; margin: 0 0 4px; }
  p.lede { margin: 0 0 18px; color: #7d7f70; font-size: 12.5px; max-width: 62ch; }
  textarea { width: 100%; min-height: 140px; padding: 12px 14px; border-radius: 14px; resize: vertical;
             border: 1px solid rgba(60,59,48,.16); background: #fff; font: 12.5px/1.6 ui-monospace, monospace; }
  button { margin-top: 10px; padding: 10px 18px; border: 0; border-radius: 999px; cursor: pointer;
           font-weight: 700; letter-spacing: .04em; color: #fff; background: linear-gradient(160deg,#8fb496,#5d8267); }
  button:disabled { opacity: .5; cursor: default; }
  ul { list-style: none; margin: 18px 0 0; padding: 0; display: grid; gap: 6px; }
  li { display: flex; gap: 10px; align-items: baseline; padding: 8px 12px; border-radius: 12px;
       background: #fff; border: 1px solid rgba(60,59,48,.08); font-size: 12.5px; }
  .yes { color: #3f6f52; font-weight: 700; }
  .no { color: #9a5b3c; font-weight: 700; }
  code { font: 12px ui-monospace, monospace; color: #4e6b56; }
  .summary { margin-top: 14px; font-size: 12.5px; }
  textarea.out { min-height: 70px; margin-top: 8px; }
</style></head>
<body>
  <h1>Which of these videos can be embedded?</h1>
  <p class="lede">Paste YouTube links or ids, one per line. A video that answers oEmbed is one the tape can play in its frame;
  the others are the ones that make YouTube return 105/150. Build the new playlist out of the <span class="yes">yes</span> rows and set
  <code>TAPE_PLAYLIST_ID</code> to its id.</p>
  <textarea id="in" placeholder="https://www.youtube.com/watch?v=...&#10;https://youtu.be/..."></textarea>
  <button id="go">Check</button>
  <div id="out"></div>
<script>
  const input = document.getElementById("in");
  const out = document.getElementById("out");
  const go = document.getElementById("go");
  go.addEventListener("click", async () => {
    // Newlines and commas both separate; the server pulls the id out of each link anyway.
    const ids = input.value.replace(/,/g, " ").split(" ").filter(Boolean).join(",");
    if (!ids) return;
    go.disabled = true; out.textContent = "Checking…";
    try {
      const r = await fetch("/api/music/tape/check?ids=" + encodeURIComponent(ids), { credentials: "same-origin" });
      const data = await r.json();
      if (!data.results) { out.textContent = data.note || data.error || "Nothing came back."; return; }
      const yes = data.results.filter((x) => x.embeddable);
      out.innerHTML = "";
      const list = document.createElement("ul");
      for (const row of data.results) {
        const li = document.createElement("li");
        li.innerHTML = '<span class="' + (row.embeddable ? "yes" : "no") + '">' + (row.embeddable ? "yes" : "no") + "</span>"
          + "<span><code>" + row.id + "</code> " + (row.title || row.error || (row.status ? "HTTP " + row.status : "")) + "</span>";
        list.appendChild(li);
      }
      const summary = document.createElement("p");
      summary.className = "summary";
      summary.textContent = yes.length + " of " + data.results.length + " can be embedded.";
      const box = document.createElement("textarea");
      box.className = "out"; box.readOnly = true;
      box.value = yes.map((x) => x.id).join("\\n");
      out.appendChild(list); out.appendChild(summary); out.appendChild(box);
    } catch (e) {
      out.textContent = "The check failed: " + e.message;
    } finally {
      go.disabled = false;
    }
  });
</script>
</body></html>`;

export function installMusic(app, { cached, anilist, asyncRoute, log = () => {} } = {}) {
  // Now playing. Cached for 12 s: a track lasts minutes, and a busy page should cost the station
  // one request per track rather than one per tab.
  app.get(
    "/api/music/radio",
    asyncRoute(async (req, res) => {
      res.set("Cache-Control", "no-store, max-age=0");
      const wanted = String(req.query.station || "").toLowerCase().replace(/[^a-z.]/g, "");
      if (wanted === "listenmoe" || wanted === "listen.moe") return res.json(listenMoeStation());
      if (process.env.MUSIC_DEMO === "1") {
        const demo = normalizeRadio({ main: { ...DEMO.main, current: Date.now() / 1000 } });
        return res.json({ ...demo, demo: true });
      }
      const data = await cached("music-radio-r-a-dio", 3000, async () => {
        let refused = null;
        for (const host of RADIO_HOSTS) {
          try {
            const r = await fetch(host, {
              headers: { Accept: "application/json", "User-Agent": USER_AGENT },
              signal: AbortSignal.timeout(9000),
            });
            if (!r.ok) {
              refused = Object.assign(new Error("The radio is quiet right now."), { status: 502 });
              continue;
            }
            const body = await r.json().catch(() => null);
            if (!body?.main) {
              refused = Object.assign(new Error("The radio sent an unreadable answer."), { status: 502 });
              continue;
            }
            return normalizeRadio(body);
          } catch (error) {
            refused = error;
          }
        }
        throw refused || Object.assign(new Error("The radio is quiet right now."), { status: 502 });
      });
      res.json(data);
    }),
  );

  // listen.moe's artwork, served from our origin. Their CDN is unreachable on some older phones —
  // the same phones this station exists for — so the picture takes the same route the page does:
  // through us, and cached for a day.
  app.get(
    "/api/music/moe-cover/:kind/:file",
    asyncRoute(async (req, res) => {
      const kind = String(req.params.kind || "").toLowerCase();
      const file = String(req.params.file || "");
      // Their filenames are not tidy — spaces, plus signs, commas, apostrophes. What is refused is a
      // path that could walk out of the folder; the rest is passed through encoded.
      const clean = /^[^/\\?#\u0000-\u001f]{1,140}$/.test(file) && !file.includes("..");
      if (!/^(covers|artists)$/.test(kind) || !clean || !/\.(jpe?g|png|webp|gif)$/i.test(file))
        return res.status(400).json({ error: "Invalid image." });
      const image = await cached(`music-moe-${kind}-${file}`, 86400000, async () => {
        const r = await fetch(`https://cdn.listen.moe/${kind}/${encodeURIComponent(file)}`, {
          headers: { "User-Agent": USER_AGENT, Accept: "image/*" },
          signal: AbortSignal.timeout(9000),
        });
        if (!r.ok) throw Object.assign(new Error("Image unavailable."), { status: 404 });
        return Buffer.from(await r.arrayBuffer());
      });
      const type = /\.png$/i.test(file) ? "image/png" : /\.webp$/i.test(file) ? "image/webp" : /\.gif$/i.test(file) ? "image/gif" : "image/jpeg";
      res.set("Content-Type", type).set("Cache-Control", "public, max-age=86400").send(image);
    }),
  );

  // The DJ's avatar lives on their origin; serving it through us keeps the page free of a second
  // origin that could change its rules, and lets it be cached for a day.
  app.get(
    "/api/music/dj-image/:file",
    asyncRoute(async (req, res) => {
      const file = String(req.params.file || "");
      if (!/^[0-9a-z-]{1,80}\.png$/i.test(file))
        return res.status(400).json({ error: "Invalid image." });
      const image = await cached("music-dj-image-" + file, 86400000, async () => {
        const r = await fetch(`${RADIO_API}/dj-image/${encodeURIComponent(file)}`, {
          headers: { "User-Agent": USER_AGENT },
          signal: AbortSignal.timeout(9000),
        });
        if (!r.ok) throw Object.assign(new Error("Image unavailable."), { status: 404 });
        return Buffer.from(await r.arrayBuffer());
      });
      res.set("Content-Type", "image/png").set("Cache-Control", "public, max-age=86400").send(image);
    }),
  );

  // The playlist, as a list of tracks the page can actually play.
  app.get(
    "/api/music/tape",
    asyncRoute(async (req, res) => {
      const listId = tapePlaylistId();
      if (process.env.MUSIC_DEMO === "1") return res.json({ ...DEMO_TAPE, playlist: listId });
      // A list kept in the repo needs no playlist, no front-end and no network: it is just the
      // tracks, and every one of them is played on its own.
      const ids = tapeIds();
      // The stored IDs are enough to start immediately. The client asks for the full remote
      // playlist separately, so a slow mirror never delays the first press of play.
      if (req.query?.initial === "1" && ids.length) {
        return res.json({ source: "list", playlist: listId, count: ids.length,
          items: ids.map((id) => ({ id })), hosts: tapeHosts(), audio: true });
      }
      try {
        // The key carries the version: an answer cached before the playlist was read to its end has
        // two hundred tracks in it, but `cached` is handed an already merged answer, so the merge
        // lives here, outside it.
        const list = await cached("music-tape-2-" + listId, 6 * 3600000, () => resolveTape(listId));
        const items = ids.length ? mergeTapeList(list.items, ids) : list.items;
        return res.json({ ...list, items, count: items.length, playlist: listId, audio: true });
      } catch (error) {
        // A list kept in the repo needs no playlist, no front-end and no network: it is just the
        // tracks, and every one of them is played on its own.
        if (ids.length) {
          return res.json({
            source: "list",
            playlist: null,
            count: ids.length,
            items: ids.map((id) => ({ id })),
            hosts: tapeHosts(),
            audio: true,
          });
        }
        log(`music tape lookup failed: ${error.message}`);
        res.json({ playlist: listId, items: [], hosts: tapeHosts(), count: 0, error: "No YouTube front-end answered. The playlist is still on YouTube." });
      }
    }),
  );

  // Artwork on this site's own origin.
  //
  // Two problems, one door. Old Android WebViews load the site and then fail on direct HTTPS calls
  // to the hosts that hold the pictures; and a page of a hundred cards asks those same hosts for a
  // hundred pictures at once, which is what earns a 429 and leaves holes in the grid. Fetching here
  // instead means one request per picture per server, retried when it is refused, kept in memory
  // for the next visitor, and handed over with a month-long cache so a browser asks once.
  const artMemory = new Map();
  // Enough for a few screens of posters: a picture served from here is instant the second time,
  // and this is the path a phone takes when the CDN will not answer it.
  const ART_MEMORY_LIMIT = 400;
  let artInFlight = 0;
  const artWaiting = [];

  const rememberArt = (key, entry) => {
    artMemory.delete(key);
    artMemory.set(key, entry);
    while (artMemory.size > ART_MEMORY_LIMIT) artMemory.delete(artMemory.keys().next().value);
  };

  // Six upstream pictures at a time. A burst of cards is a queue here, not a burst at AniList.
  const withArtSlot = async (work) => {
    if (artInFlight >= 6) await new Promise((resolve) => artWaiting.push(resolve));
    artInFlight += 1;
    try {
      return await work();
    } finally {
      artInFlight -= 1;
      const next = artWaiting.shift();
      if (next) next();
    }
  };

  const fetchArt = async (url) => {
    let last = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const answer = await fetch(url, {
          headers: { Accept: "image/*", "User-Agent": USER_AGENT, Referer: `${url.protocol}//${url.hostname}/` },
          // The Kitsu CDN is allowlisted, not arbitrary redirect targets.
          redirect: url.hostname === "media.kitsu.app" || url.hostname === "media.kitsu.io" ? "error" : "follow",
          signal: AbortSignal.timeout(12000),
        });
        // A refused or throttled picture is worth asking for again; a missing one is not.
        if (answer.ok) {
          const type = String(answer.headers.get("content-type") || "");
          if (!/^image\//i.test(type)) return { status: 502 };
          const body = Buffer.from(await answer.arrayBuffer());
          if (body.length > 8 * 1024 * 1024) return { status: 413 };
          return { status: 200, type, body };
        }
        last = answer.status;
        if (answer.status !== 429 && answer.status < 500) return { status: 502 };
        const after = Number(answer.headers.get("retry-after"));
        const wait = Number.isFinite(after) && after > 0 ? Math.min(after * 1000, 2000) : 300 * 2 ** attempt;
        await new Promise((done) => setTimeout(done, wait));
      } catch {
        last = 0;
        await new Promise((done) => setTimeout(done, 300 * 2 ** attempt));
      }
    }
    // 429 is passed on as 429: the page's own retry is what should happen next, not a silent hole.
    return { status: last === 429 ? 429 : 504 };
  };

  app.get(
    "/api/art",
    asyncRoute(async (req, res) => {
      const raw = String(req.query.u || "");
      let url;
      try {
        url = new URL(raw);
      } catch {
        return res.status(400).json({ error: "Send ?u= a full image address." });
      }
      // Never a general-purpose proxy: only the hosts this site draws from, and only pictures.
      if (!/^https?:$/.test(url.protocol) || !ART_HOSTS.has(url.hostname.toLowerCase())) {
        return res.status(403).json({ error: "That host is not artwork this site uses." });
      }
      const key = url.toString();
      const hit = artMemory.get(key);
      if (hit) {
        rememberArt(key, hit);
        res.set("Content-Type", hit.type);
        res.set("Cache-Control", "public, max-age=2592000, immutable");
        res.set("X-Art-Cache", "hit");
        return res.end(hit.body);
      }
      const answer = await withArtSlot(() => fetchArt(url));
      if (answer.status !== 200) return res.status(answer.status).end();
      rememberArt(key, { type: answer.type, body: answer.body });
      res.set("Content-Type", answer.type);
      res.set("Cache-Control", "public, max-age=2592000, immutable");
      res.set("X-Art-Cache", "miss");
      res.end(answer.body);
    }),
  );

  // Which front-ends can actually be reached from where this is deployed. One URL, no guessing:
  // open it when the tape says it could not play, and it names every host it tried and what it said.
  app.get(
    "/api/music/tape/health",
    asyncRoute(async (_req, res) => {
      const listId = tapePlaylistId();
      const checked = await Promise.all(
        tapeHosts().map(async (host) => {
          const started = Date.now();
          try {
            const r = await fetch(`${host}/api/v1/playlists/${listId}`, {
              headers: UA,
              signal: AbortSignal.timeout(6000),
            });
            const body = r.ok ? await r.json().catch(() => null) : null;
            const items = tapeItemsFromInvidious(body);
            return {
              host,
              ok: r.ok && items.length > 0,
              status: r.status,
              items: items.length,
              ms: Date.now() - started,
              error: !r.ok ? `HTTP ${r.status}` : items.length ? null : "the answer had no playable videos",
            };
          } catch (error) {
            return { host, ok: false, ms: Date.now() - started, error: error.message };
          }
        }),
      );
      res.json({ playlist: listId, mode: "audio-front-ends", checkedAt: Date.now(), hosts: checked });
    }),
  );

  // Titles for the tracks on screen. One oEmbed request per video, answered once a month after that;
  // ?ids= is capped so a curious client cannot make this expensive.
  app.get(
    "/api/music/tape/meta",
    asyncRoute(async (req, res) => {
      const ids = [...new Set(String(req.query.ids || "").split(/[\s,]+/).map(videoIdFrom).filter(Boolean))].slice(0, 30);
      if (!ids.length) return res.json({ results: [] });
      const results = await Promise.all(
        ids.map(async (id) => {
          try {
            return { id, ...(await oembedAnswer(id, cached)) };
          } catch (error) {
            return { id, embeddable: false, title: "", author: "", error: error.message };
          }
        }),
      );
      res.json({ results });
    }),
  );

  // Which videos in a list can actually be embedded? One oEmbed request each, cached for a month:
  // the answer never changes for a given upload. This is the tool for rebuilding the tape.
  app.get(
    "/api/music/tape/check",
    asyncRoute(async (req, res) => {
      const raw = String(req.query.ids || req.query.links || "");
      const ids = [...new Set(raw.split(/[\s,]+/).map(videoIdFrom).filter(Boolean))].slice(0, 200);
      if (!ids.length) return res.json({ playlist: tapePlaylistId(), results: [], note: "Send ?ids= one or more YouTube links or ids." });
      const results = await Promise.all(
        ids.map(async (id) => {
          try {
            return { id, ...(await oembedAnswer(id, cached)) };
          } catch (error) {
            return { id, embeddable: false, title: "", author: "", error: error.message };
          }
        }),
      );
      res.json({
        playlist: tapePlaylistId(),
        results,
        embeddable: results.filter((r) => r.embeddable).map((r) => r.id),
      });
    }),
  );

  // A one-page helper for rebuilding the playlist: paste links, get back the ones that can be
  // embedded. Served by the API so it needs no build step and no route in the app.
  // Served under /api as well, because that is the path the Vercel front proxies to this server.
  app.get(
    ["/tape-check", "/api/music/tape/tool"],
    (_req, res) => {
      res.type("html").send(TAPE_CHECK_PAGE);
    },
  );

  // Cover art for whatever is playing. The station gives us the anime title, not the artwork, so
  // one cached AniList search fills the jewel case — and the result is the anime page's own id,
  // which is what makes "open this anime" work from the music room.
  app.get(
    "/api/music/cover",
    asyncRoute(async (req, res) => {
      const q = String(req.query.q || "").replace(/\s+/g, " ").trim().slice(0, 120);
      if (!q) return res.json({ match: null });
      if (process.env.MUSIC_DEMO === "1")
        return res.json({
          match: {
            id: 101, idAniList: 101, idMal: 101, title: { romaji: "Clannad: After Story" },
            cover: "/101-cover.webp", bannerImage: "/101-banner.webp", seasonYear: 2008, format: "TV", source: "demo",
          },
        });
      try {
        const ladder = animeQueries(q);
        for (const attempt of ladder) {
          // Cache the answer, not the reply. An AniList that is rate-limiting answers with an empty
          // shape, and caching that for a week is how a show lost its artwork until someone
          // happened to reload at the right moment.
          const media = await cached("music-cover-" + attempt.toLowerCase(), 7 * 86400000, async () => {
            const data = await anilist(
              `query ($q: String) {
                Page(page: 1, perPage: 3) {
                  media(search: $q, type: ANIME, sort: SEARCH_MATCH) {
                    id idMal title { english romaji } coverImage { extraLarge large } bannerImage seasonYear format
                  }
                }
              }`,
              { q: attempt },
            );
            const list = data?.Page?.media;
            // A reply without the shape we asked for is a failure, not a show without artwork.
            if (!Array.isArray(list)) throw new Error("AniList did not answer.");
            return list[0] || null;
          });
          if (!media) continue;
          return res.json({
            match: {
              id: media.id,
              idAniList: media.id,
              idMal: media.idMal || null,
              title: media.title || {},
              cover: media.coverImage?.extraLarge || media.coverImage?.large || "",
              bannerImage: media.bannerImage || "",
              seasonYear: media.seasonYear || 0,
              format: media.format || "",
              matchedQuery: attempt,
              source: "anilist",
            },
          });
        }

        // AniList found nothing: ask MyAnimeList through Jikan before giving up on the artwork.
        for (const attempt of ladder) {
          // Same rule for MyAnimeList: a refused or empty answer is a failure, and a failure must
          // never be remembered for a week as "this show has no picture".
          const body = await cached("music-jikan-" + attempt.toLowerCase(), 7 * 86400000, async () => {
            const r = await fetch(
              `${JIKAN_API}/anime?q=${encodeURIComponent(attempt)}&limit=3&sfw`,
              { headers: { Accept: "application/json", "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(9000) },
            );
            if (!r.ok) throw new Error(`MyAnimeList answered ${r.status}.`);
            const parsed = await r.json().catch(() => null);
            if (!parsed) throw new Error("MyAnimeList answered nothing.");
            return parsed;
          }).catch(() => null);
          const match = jikanMatch((body?.data || [])[0]);
          if (match) return res.json({ match: { ...match, matchedQuery: attempt } });
        }
        res.json({ match: null });
      } catch (error) {
        // Artwork is decoration: a busy or unhappy AniList must never break the radio. It is told
        // apart from a show that has no picture, though — the page asks again when a lookup fails.
        log(`music cover lookup failed: ${error.message}`);
        res.json({ match: null, error: error.message || "lookup failed" });
      }
    }),
  );
}
