// Music room: one live anime radio and the cover art that goes with it.
//
// R/a/dio (r-a-d.io) is a volunteer-run, DJ'd anime-music station. Its public API happens to hand
// over everything the music page needs: the full-length now-playing track, the on-air DJ's name,
// colour and avatar, a queue with real timestamps, and tags that spell out the anime the song is
// from. We cache that hard: one small station should never see a request per open tab.
//
// The stream itself is never proxied. The browser talks to them directly, so their bandwidth bill
// stays exactly what it would be without us.

export const RADIO_API = "https://r-a-d.io/api";
export const RADIO_STREAM = "https://r-a-d.io/main";
export const RADIO_ATTRIBUTION = "Radio by R/a/dio · r-a-d.io";

// R/a/dio asks visitors to identify themselves; a plain "node-fetch" default gets them blocked.
const USER_AGENT = "CrystalTears/0.8 (anime watch site; +https://github.com/LLyravenL/cystal-tears)";

// "Artist - Title", and the artist may itself contain a dash ("Pile & Tokui Sora - Zurui yo").
// Everything before the *first* separator is the artist, the rest is the song.
export function splitMeta(meta) {
  const text = String(meta || "").replace(/\s+/g, " ").trim();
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

const UA = { Accept: "application/json", "User-Agent": USER_AGENT };

async function resolveTape() {
  const invidious = tapeHosts();
  for (const host of invidious) {
    try {
      const r = await fetch(`${host}/api/v1/playlists/${TAPE_PLAYLIST}`, { headers: UA, signal: AbortSignal.timeout(9000) });
      if (!r.ok) continue;
      const items = tapeItemsFromInvidious(await r.json());
      if (items.length) return { host, source: "invidious", hosts: [host, ...invidious.filter((h) => h !== host)], count: items.length, items };
    } catch { /* the next front-end gets a turn */ }
  }
  for (const host of PIPED_HOSTS) {
    try {
      const r = await fetch(`${host}/playlists/${TAPE_PLAYLIST}`, { headers: UA, signal: AbortSignal.timeout(9000) });
      if (!r.ok) continue;
      const items = tapeItemsFromPiped(await r.json());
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

export function installMusic(app, { cached, anilist, asyncRoute, log = () => {} } = {}) {
  // Now playing. Cached for 12 s: a track lasts minutes, and a busy page should cost the station
  // one request per track rather than one per tab.
  app.get(
    "/api/music/radio",
    asyncRoute(async (_req, res) => {
      if (process.env.MUSIC_DEMO === "1") {
        const demo = normalizeRadio({ main: { ...DEMO.main, current: Date.now() / 1000 } });
        return res.json({ ...demo, demo: true });
      }
      const data = await cached("music-radio-r-a-dio", 12000, async () => {
        const r = await fetch(RADIO_API, {
          headers: { Accept: "application/json", "User-Agent": USER_AGENT },
          signal: AbortSignal.timeout(9000),
        });
        if (!r.ok) throw Object.assign(new Error("The radio is quiet right now."), { status: 502 });
        const body = await r.json().catch(() => null);
        if (!body?.main) throw Object.assign(new Error("The radio sent an unreadable answer."), { status: 502 });
        return normalizeRadio(body);
      });
      res.json(data);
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
    asyncRoute(async (_req, res) => {
      if (process.env.MUSIC_DEMO === "1") return res.json(DEMO_TAPE);
      try {
        const list = await cached("music-tape-" + TAPE_PLAYLIST, 6 * 3600000, resolveTape);
        res.json({ ...list, audio: true });
      } catch (error) {
        log(`music tape lookup failed: ${error.message}`);
        res.json({ items: [], hosts: tapeHosts(), count: 0, error: "No YouTube front-end answered. The playlist is still on YouTube." });
      }
    }),
  );

  // Which front-ends can actually be reached from where this is deployed. One URL, no guessing:
  // open it when the tape says it could not play, and it names every host it tried and what it said.
  app.get(
    "/api/music/tape/health",
    asyncRoute(async (_req, res) => {
      const checked = await Promise.all(
        tapeHosts().map(async (host) => {
          const started = Date.now();
          try {
            const r = await fetch(`${host}/api/v1/playlists/${TAPE_PLAYLIST}`, {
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
      res.json({ playlist: TAPE_PLAYLIST, checkedAt: Date.now(), hosts: checked });
    }),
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
          const data = await cached("music-cover-" + attempt.toLowerCase(), 7 * 86400000, () =>
            anilist(
              `query ($q: String) {
                Page(page: 1, perPage: 3) {
                  media(search: $q, type: ANIME, sort: SEARCH_MATCH) {
                    id idMal title { english romaji } coverImage { extraLarge large } bannerImage seasonYear format
                  }
                }
              }`,
              { q: attempt },
            ),
          );
          const media = data?.Page?.media?.[0] || null;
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
          const body = await cached("music-jikan-" + attempt.toLowerCase(), 7 * 86400000, async () => {
            const r = await fetch(
              `${JIKAN_API}/anime?q=${encodeURIComponent(attempt)}&limit=3&sfw`,
              { headers: { Accept: "application/json", "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(9000) },
            );
            if (!r.ok) return null;
            return r.json().catch(() => null);
          });
          const match = jikanMatch((body?.data || [])[0]);
          if (match) return res.json({ match: { ...match, matchedQuery: attempt } });
        }
        res.json({ match: null });
      } catch (error) {
        // Artwork is decoration: a busy or unhappy AniList must never break the radio.
        log(`music cover lookup failed: ${error.message}`);
        res.json({ match: null });
      }
    }),
  );
}
