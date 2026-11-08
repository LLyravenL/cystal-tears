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

  // Cover art for whatever is playing. The station gives us the anime title, not the artwork, so
  // one cached AniList search fills the jewel case — and the result is the anime page's own id,
  // which is what makes "open this anime" work from the music room.
  app.get(
    "/api/music/cover",
    asyncRoute(async (req, res) => {
      const q = String(req.query.q || "").replace(/\s+/g, " ").trim().slice(0, 120);
      if (!q) return res.json({ match: null });
      if (process.env.MUSIC_DEMO === "1")
        return res.json({ match: { id: null, title: { romaji: "Clannad: After Story" }, cover: "/101-cover.webp" } });
      try {
        for (const attempt of animeQueries(q)) {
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
              idMal: media.idMal || null,
              title: media.title || {},
              cover: media.coverImage?.extraLarge || media.coverImage?.large || "",
              bannerImage: media.bannerImage || "",
              seasonYear: media.seasonYear || 0,
              format: media.format || "",
              matchedQuery: attempt,
            },
          });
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
