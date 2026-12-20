import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play, Pause, SkipBack, SkipForward, Shuffle, Volume2, VolumeX,
  Radio as RadioIcon, Music as MusicIcon, Disc3, AlertCircle, ArrowUpRight,
} from "lucide-react";
import { apiJson } from "./network.js";
import { clockText, remainingText, livePosition, djColor, cut, thumbSrc, THUMB_FILES } from "./music.js";
import { radio, defaultStation, oldAndroid } from "./radio.js";
import { LISTEN_MOE_STREAMS } from "./listenmoe.js";
import { RADIO_STREAM } from "./music.js";
import { tape, onTapeEvent, loadTapeList } from "./youtube.js";
import { tvMode } from "./tv.js";
import { artChain, artProxy } from "./art.js";
import { mountRoomDecor, unmountRoomDecor } from "./christmas-decor.js";
import { fetchTMDbArtwork } from "./catalogue.js";
import "./music.css";

const clamp01 = (value) => Math.min(1, Math.max(0, Number(value) || 0));


// 72 hairline ticks around the disc, the way a jewel case tray is printed.
const TICKS = Array.from({ length: 72 }, (_, i) => i * 5);

// The backdrop turns over slowly: one piece of the show's art every seven seconds.
const SLIDE_MS = 11000;

// Where the station knob remembers a choice. The old key is deliberately not read: it was filled in
// by a default that used to put older phones on the second station, so a value there is not a
// choice anybody made. A real switch is remembered under this one from now on.
const STATION_KEY = "ct-music-station-2";

function Rim({ fraction }) {
  const circumference = 2 * Math.PI * 94;
  return (
    <svg className="mr-rim" viewBox="0 0 200 200" aria-hidden="true">
      {TICKS.map((angle, i) => {
        const major = i % 6 === 0;
        const rad = ((angle - 90) * Math.PI) / 180;
        return (
          <line
            key={angle}
            className={major ? "mr-tick is-major" : "mr-tick"}
            x1={100 + (major ? 84 : 88) * Math.cos(rad)}
            y1={100 + (major ? 84 : 88) * Math.sin(rad)}
            x2={100 + 93 * Math.cos(rad)}
            y2={100 + 93 * Math.sin(rad)}
          />
        );
      })}
      <circle className="mr-rim-track" cx="100" cy="100" r="94" />
      <circle
        className="mr-rim-fill"
        cx="100" cy="100" r="94"
        strokeDasharray={`${fraction * circumference} ${circumference}`}
      />
    </svg>
  );
}

// Only the ring repaints as the collection advances; the rest of the music room stays still.
function CollectionRim({ playing, trackId }) {
  const [fraction, setFraction] = useState(0);
  useEffect(() => {
    const update = () => {
      const { elapsed, duration } = tape.position();
      setFraction(duration > 0 ? clamp01(elapsed / duration) : 0);
    };
    update();
    if (!playing) return undefined;
    const timer = setInterval(update, tvMode() ? 2000 : 1000);
    return () => clearInterval(timer);
  }, [playing, trackId]);
  return <Rim fraction={fraction} />;
}

// Talking about a cross-origin stream with the Web Audio API silences it, so the room does not
// analyse anything: this is a drawn spectrum, honest about being decoration.
const BARS = Array.from({ length: 26 }, (_, i) => ({
  height: 24 + ((i * 37) % 62),
  delay: -(i * 0.13).toFixed(2),
  duration: (1.15 + ((i * 7) % 9) / 10).toFixed(2),
}));

// Cover art for a tape track is the video's own thumbnail. maxresdefault is the sharp one but only
// exists for uploads that were rendered at that size, so it walks down instead of showing a gap.
function Thumb({ id, size = "max", className = "", fallback = null }) {
  const [step, setStep] = useState(0);
  const [dead, setDead] = useState(false);
  useEffect(() => { setStep(0); setDead(false); }, [id]);
  // The sizes that exist, each followed by the same picture served from this site: a phone that
  // cannot reach the thumbnail CDN still gets the cover, and a browser that can never asks.
  const tries = useMemo(() => {
    const direct = (size === "small" ? ["small"] : THUMB_FILES).map((file) => thumbSrc(id, file)).filter(Boolean);
    return [...direct, ...direct.map((url) => artProxy(url)).filter(Boolean)];
  }, [id, size]);
  if (!id || dead || !tries.length) return fallback;
  const src = tries[Math.min(step, tries.length - 1)];
  return (
    <img
      key={`${id}:${src}`}
      className={className}
      src={src}
      alt=""
      loading={size === "small" ? "lazy" : "eager"}
      decoding="async"
      onError={() => {
        // Nothing left to try: show the room's own placeholder rather than a broken frame.
        if (step + 1 < tries.length) setStep(step + 1);
        else setDead(true);
      }}
    />
  );
}

// Only pictures that really arrive join the rotation. A slide whose image is missing leaves the room
// blank behind the case until the next one comes round — which is what "the art disappeared" looked
// like eleven seconds after the song changed.
function loadable(urls, onReady) {
  return Promise.all(urls.map((url) => new Promise((resolve) => {
    const img = new Image();
    // A picture that neither arrives nor fails — a stalled proxy, a CDN that has gone quiet — would
    // hold the whole slideshow behind it. Give it a deadline and let the next address have its turn.
    const deadline = setTimeout(() => resolve(""), 9000);
    const settle = (value) => { clearTimeout(deadline); resolve(value); };
    img.onload = () => { onReady?.(url); settle(url); };
    img.onerror = () => settle("");
    img.src = url;
  }))).then((list) => list.filter(Boolean));
}

/**
 * The artwork found for a title, for the life of the page.
 *
 * The room is mounted and unmounted as you come and go, so its state is lost each visit — and with
 * it the answer to a lookup that costs a round trip to AniList. A small map keeps the last few
 * answers, so a song heard twice shows its art immediately the second time.
 */
const coverMemory = new Map();

function coverFor(title) {
  return coverMemory.get(String(title || "").toLowerCase()) || null;
}

function rememberCover(title, match) {
  const key = String(title || "").toLowerCase();
  if (!key || !match) return;
  if (coverMemory.size > 40) coverMemory.delete(coverMemory.keys().next().value);
  coverMemory.set(key, match);
}

/**
 * One address per picture.
 *
 * A picture is listed twice — its own address, and the same picture served from this site — so that
 * whichever one the device can reach is there to try. Once both have been tried, only the first that
 * actually arrived is kept, or the slideshow would show every poster twice in a row.
 */
function onePerPicture(urls) {
  const seen = new Set();
  const out = [];
  for (const url of urls) {
    const base = url.startsWith("/api/art?u=") ? decodeURIComponent(url.slice("/api/art?u=".length)) : url;
    if (seen.has(base)) continue;
    seen.add(base);
    out.push(url);
  }
  return out;
}

// One picture, with the next one already named. Their artwork is not always where they say it is,
// so a broken image is never shown: it walks the list, then gives up into the caller's placeholder.
function Art(props) {
  return <ArtImage key={props.sources.filter(Boolean).join("|")} {...props} />;
}

function ArtImage({ sources, fallback, className = "" }) {
  const list = sources.filter(Boolean);
  const [step, setStep] = useState(0);
  const [readyFor, setReadyFor] = useState("");
  const src = list[step] || "";
  useEffect(() => {
    if (!src || readyFor === src) return undefined;
    const timer = setTimeout(() => setStep((at) => at + 1), 5000);
    return () => clearTimeout(timer);
  }, [src, readyFor]);
  if (!list.length || step >= list.length) return fallback;
  return (
    <img
      key={list[step]}
      className={className}
      src={src}
      style={{ opacity: readyFor === src ? 1 : 0 }}
      onLoad={() => setReadyFor(src)}
      alt=""
      decoding="async"
      onError={() => setStep((at) => at + 1)}
    />
  );
}

/** A stable tint per song: the same artist always looks the same, and no two rows look alike. */
function tintFor(text) {
  const value = String(text || "");
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) % 360;
  return `hsl(${hash} 30% 66%)`;
}

const Backdrop = memo(function Backdrop({ art, index, playing }) {
  // A television paints one picture, not six: the rest are layers its compositor pays for.
  const tv = tvMode();
  const active = art.length ? index % art.length : 0;
  const slides = tv ? art.slice(active, active + 1) : art;
  const hasArt = slides.length > 0;
  return (
    <div className="mr-backdrop" aria-hidden="true">
      {hasArt
        ? slides.map((url, i) => (
            <div
              key={url + i}
              className={`mr-slide${tv || i === active ? " is-on" : ""}`}
              style={{ backgroundImage: `url("${url}")` }}
            />
          ))
        : (
          <div className={`mr-visual${playing ? " is-on" : ""}`}>
            {BARS.map((bar, i) => (
              <i
                key={i}
                style={{
                  "--h": `${bar.height}%`,
                  animationDelay: `${bar.delay}s`,
                  animationDuration: `${bar.duration}s`,
                }}
              />
            ))}
          </div>
        )}
      <div className="mr-wash" />
    </div>
  );
});

// Christmas: a string of lights that follows the wave under the tabs, with bulbs on it and ornaments hanging from it.
const STRAND_H = 40;
const strandY = (p) => 12 + 6 * Math.sin((p / 100) * Math.PI * 3);
function mrStrand() {
  const colours = ["#ffd27a", "#ff6b8a", "#f3ecff", "#7fd6a8"];
  const bulbs = Array.from({ length: 17 }, (_, i) => i * 6.25);
  const hang = [["holly.png", 10], ["snowflake.png", 30], ["bell.png", 50], ["gingerbread.png", 70], ["mitten.svg", 90]];
  const pts = [];
  for (let p = 0; p <= 100; p += 2) pts.push(`${p},${strandY(p).toFixed(2)}`);
  return (
    <div className="xmas-mr-strand" aria-hidden="true">
      <svg viewBox={`0 0 100 ${STRAND_H}`} preserveAspectRatio="none"><polyline points={pts.join(" ")} /></svg>
      {bulbs.map((p, i) => (
        <span key={p} className="xmas-mr-bulb" style={{ left: `${p}%`, top: `${strandY(p).toFixed(2)}px`, background: colours[i % colours.length] }} />
      ))}
      {hang.map(([n, p]) => (
        <span key={n} className="xmas-mr-hang" style={{ left: `${p}%`, top: `${(strandY(p) + 2).toFixed(2)}px`, backgroundImage: `url(/christmas/deco/${n})` }} />
      ))}
    </div>
  );
}

// Christmas: a row of small ornaments (file names from /christmas/deco) placed inside a music room element.
function mrOrnaments(names, className) {
  return (
    <span className={`xmas-mr-row ${className}`} aria-hidden="true">
      {names.map((n) => <span key={n} className="xmas-mr-o" style={{ backgroundImage: `url(/christmas/deco/${n})` }} />)}
    </span>
  );
}

export default function MusicPage({ onClose, onOpenAnime, onSearch, avatar }) {
  // Christmas: the room gets its own ornaments, since the site's decoration layer sits under this page.
  const roomRef = useRef(null);
  useEffect(() => {
    if (document.documentElement.dataset.siteTheme !== "christmas") return undefined;
    mountRoomDecor(roomRef.current, "music");
    return () => unmountRoomDecor(roomRef.current);
  }, []);
  const [source, setSource] = useState("live");
  const [stationId, setStationId] = useState(() => {
    if (typeof localStorage === "undefined") return "rad";
    return localStorage.getItem(STATION_KEY) || defaultStation();
  });
  const stationEpoch = useRef(0);
  const [now, setNow] = useState(() => Date.now());
  const [station, setStation] = useState(null);
  const [stationError, setStationError] = useState("");
  const [cover, setCover] = useState(null);
  const [art, setArt] = useState([]);
  const [slide, setSlide] = useState(0);
  const [volume, setVolume] = useState(70);
  const [faderOpen, setFaderOpen] = useState(false);
  const isLive = source === "live";

  // The radio's clock updates its readout; the collection ring has its own isolated clock so
  // it does not repaint the entire music room on a slow phone.
  useEffect(() => {
    if (!isLive) return undefined;
    setNow(Date.now());
    // A set does not need the ring to move twice a second; four times a second less work is the
    // difference between a calm page and a stuttering one on a stick.
    const timer = setInterval(() => setNow(Date.now()), tvMode() ? 2000 : 500);
    return () => clearInterval(timer);
  }, [isLive]);

  useEffect(() => {
    const escape = (event) => { if (event.key === "Escape") onClose?.(); };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [onClose]);

  const isMoe = stationId === "listenmoe";
  const radioUrl = isMoe ? "/api/music/radio?station=listenmoe" : "/api/music/radio";
  // Which streams to offer the player, in the order it should try them.
  const streams = isMoe ? LISTEN_MOE_STREAMS : [RADIO_STREAM];

  const loadStation = useCallback(async () => {
    const epoch = stationEpoch.current;
    try {
      const data = await apiJson(`${radioUrl}${isMoe ? "&" : "?"}_=${Date.now()}`, { timeout: 12000 });
      if (epoch !== stationEpoch.current) return;
      setStation((current) => {
        if (epoch !== stationEpoch.current) return current;
        // A refresh must never empty the room: where the station's new answer has a field, it wins;
        // where it is blank (a hiccup, or listen.moe, whose song comes over its socket), the last
        // known value stays on the card.
        const merged = { ...(current || {}), ...data };
        // An answer with no song in it is a hiccup, and the last song stays on the card. An answer
        // with a *different* song is a new song: its show is whatever it says, even when what it
        // says is nothing. Keeping the old anime on that answer is how the jewel case used to sit
        // there showing the previous show's art for the whole of the next track.
        const sameTrack = !data?.title || data.title === current?.title;
        if (!sameTrack) merged.cover = data.cover || "";
        for (const key of ["title", "artist", "anime", "animeName", "cover"]) {
          if (!merged[key] && current?.[key] && sameTrack) merged[key] = current[key];
        }
        if (!Array.isArray(data.queue) && current?.queue) merged.queue = current.queue;

        return { ...merged, receivedAt: Date.now() };
      });
      setStationError("");
    } catch (error) {
      if (epoch !== stationEpoch.current) return;
      setStationError(error?.message || "The station is quiet right now.");
    }
  }, [radioUrl, isMoe]);

  // A station that has not named a track yet is asked again quickly — five seconds, not twenty.
  // Twenty was enough for a healthy station but left the room saying "tuning in" for a whole
  // interval whenever the first answer failed.
  const waiting = !station?.title || !!stationError;
  // The station says when the song ends. Asking just after that, rather than up to twenty seconds
  // later on a fixed clock, is what makes the title — and the artwork that follows it — turn over
  // with the music instead of lagging behind it.
  const endsAt = Number(station?.endsAt) || 0;
  useEffect(() => {
    // While the tape is playing the station card is not on screen. A request and a re-render every
    // ten seconds is exactly the main-thread work a long mix does not need, so the clock is stopped
    // and started again the moment the radio is asked for.
    if (!isLive) return undefined;
    let cancel = false;
    let timer = null;
    const tick = async () => {
      if (cancel) return;
      await loadStation();
      if (cancel) return;
      const due = endsAt ? Math.max(3000, Math.min(10000, endsAt - Date.now() + 1500)) : 10000;
      // Poll the shared gateway promptly; no direct socket/TLS work on old phones.
      timer = setTimeout(refresh, waiting || isMoe ? 3000 : due);
    };
    let active = false;
    const refresh = async () => {
      if (active || cancel) return;
      active = true;
      clearTimeout(timer);
      try { await tick(); } finally { active = false; }
    };
    const wake = () => { if (!document.hidden) refresh(); };
    refresh();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    window.addEventListener("focus", wake);
    return () => {
      cancel = true; clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("focus", wake);
    };
  }, [loadStation, isMoe, waiting, endsAt, isLive]);

  // The jewel case should hold the anime, not a placeholder. The server cleans the station's tag
  // ("valvrave the liberator ed 3" → "valvrave the liberator") and walks a ladder of shorter
  // queries through AniList, then MyAnimeList, so a song with a name but no art still finds its show.
  useEffect(() => {
    const title = station?.animeName || station?.anime;
    // Artwork belongs to this station/show only. Never seed the new rotation with
    // the previous station's slides while a catalogue lookup is pending.
    const epoch = stationEpoch.current;
    setArt([]);
    setSlide(0);
    setCover(null);
    if (station?.cover) {
      setArt([station.cover]);
      return undefined;
    }
    if (!title) { setArt([]); return undefined; }
    let cancel = false;

    const draw = (match) => {
      if (cancel || epoch !== stationEpoch.current) return;
      setCover(match);
      // Tried before it is shown: the slideshow is a CSS background, and a background that 404s is
      // simply a blank room. Whatever arrives — from the CDN or from this site — is what is used.
      const seed = artChain([match?.bannerImage, match?.cover], true).filter(Boolean);
      loadable(seed, (url) => { if (!cancel && epoch === stationEpoch.current) setArt((current) => onePerPicture([...current, url])); }).then((ok) => { if (!cancel && epoch === stationEpoch.current && ok.length) setArt(onePerPicture(ok)); });
      // The same slow slideshow the title page shows, but several frames of it: TMDB holds more than
      // one wide image of a show, and one frozen picture behind a player looks like a poster.
      const name = match?.title?.english || match?.title?.romaji || title;
      // One wide picture is plenty on a television: the rest are downloads and memory it cannot
      // spare, for a slideshow it will not be shown.
      if (tvMode()) return;
      fetchTMDbArtwork(name, 5)
        .then((list) => loadable(artChain(list, true)))
        .then((list) => { if (!cancel && epoch === stationEpoch.current && list.length) setArt((current) => onePerPicture([...list, ...current]).slice(0, 6)); })
        .catch(() => {});
    };

    // A title the page has already looked up needs no second answer. This is what makes coming back
    // into the room — or back to a song heard an hour ago — show its art at once instead of waiting
    // on a request that may be slow, or failing until the next song.
    const remembered = coverFor(title);
    if (remembered) { draw(remembered); return () => { cancel = true; }; }

    const ask = async () => {
      // An answer is not the same thing as an answer that arrived. The first lookup after a page
      // loads can be a busy AniList rather than a missing show, and losing the artwork for a whole
      // song over that is not something a listener can fix by waiting — so it asks again, twice.
      for (let attempt = 0; attempt < 4; attempt += 1) {
        if (cancel || epoch !== stationEpoch.current) return;
        try {
          const data = await apiJson(`/api/music/cover?q=${encodeURIComponent(title)}`, { timeout: 15000 });
          if (cancel || epoch !== stationEpoch.current) return;
          const match = data?.match || null;
          if (match) { rememberCover(title, match); draw(match); return; }
          // "Looked, and there is no such show" is an answer: nothing to retry.
          if (!data?.error) { setArt([]); return; }
        } catch { /* a failed request is the one case worth asking again */ }
        if (cancel || epoch !== stationEpoch.current) return;
        if (attempt < 3) await new Promise((done) => setTimeout(done, 1500 * 2 ** attempt));
      }
      if (!cancel && epoch === stationEpoch.current) setArt([]);
    };
    ask();

    return () => { cancel = true; };
  }, [stationId, station?.animeName, station?.anime, station?.cover]);

  // One fader for both sources: the radio is a real element, the tape takes the player's own command.
  useEffect(() => { radio.volume(volume); tape.volume(volume); }, [volume]);

  useEffect(() => {
    if (art.length < 2 || tvMode()) { setSlide(0); return undefined; }
    const timer = setInterval(() => setSlide((i) => i + 1), SLIDE_MS);
    return () => clearInterval(timer);
  }, [art.length]);

  // The collection's size is known the moment the page opens, so the count never contradicts itself.
  useEffect(() => { if (!tape.ready()) loadTapeList().catch(() => {}); }, []);

  // Every change the tape makes — a track, a play, a title arriving, the list landing — repaints the
  // card. Without this the collection looked dead: the button never flipped, the disc never turned,
  // and thumbnails only appeared if the list happened to be in hand before the first render.
  const [, repaint] = useState(0);
  useEffect(() => onTapeEvent(() => repaint((n) => n + 1)), []);

  // Boot the YouTube frame while the collection tab is open and nothing is playing, so pressing
  // play is a command rather than a wait for the player to arrive.
  useEffect(() => {
    if (isLive) return undefined;
    // A slow settle: every two seconds, and only a repaint if something actually moved. A clock that
    // repaints regardless was stutter on a slow phone for nothing; this keeps the guarantee (a
    // missed event can no longer strand the card) without the work.
    let signature = "";
    const settle = setInterval(() => {
      const track = tape.current();
      const next = `${tape.index()}/${tape.count()}/${tape.playing()}/${track?.id || ""}/${track?.title || ""}/${track?.author || ""}`;
      if (next === signature) return;
      signature = next;
      repaint((n) => n + 1);
    }, 2000);
    tape.prepare();
    const timer = setTimeout(() => { if (!tape.playing()) tape.prepare(); }, 2500);
    return () => { clearInterval(settle); clearTimeout(timer); };
  }, [isLive]);

  // Someone on a phone that will not decode the first station should not have to reload the page:
  // the switch keeps the music going, if it was going.
  const switchStation = useCallback(async (next) => {
    if (next === stationId) return;
    const wasPlaying = radio.playing();
    const epoch = ++stationEpoch.current;
    setStationId(next);
    setStation(null);
    setStationError("");
    setCover(null);
    setArt([]);
    setSlide(0);
    try { localStorage.setItem(STATION_KEY, next); } catch { /* private mode */ }
    radio.pause();
    try {
      const url = next === "listenmoe" ? "/api/music/radio?station=listenmoe" : "/api/music/radio";
      const data = await apiJson(`${url}${next === "listenmoe" ? "&" : "?"}_=${Date.now()}`, { timeout: 12000 });
      if (epoch !== stationEpoch.current) return;
      setStation({ ...data, receivedAt: Date.now() });
      setStationError("");
      if (wasPlaying) await radio.play(next === "listenmoe" ? LISTEN_MOE_STREAMS : [RADIO_STREAM]);
    } catch (issue) {
      if (epoch !== stationEpoch.current) return;
      setStationError(issue?.message || "That station did not answer.");
    }
  }, [stationId]);

  const switchTo = useCallback((next) => {
    setSource(next);
    if (next === "live") tape.pause();
    else radio.pause();
  }, []);

  const togglePlay = useCallback(async () => {
    if (isLive) {
      try {
        if (radio.playing()) radio.pause();
        else await radio.play(streams);
      } catch (issue) {
        // "Blocked" was being printed for every failure, including the ones that have nothing to do
        // with permissions.
        // An old phone will refuse this stream outright. Rather than print an error at somebody who
        // only pressed play, hand them the station that speaks MP3 — and say nothing about it.
        if (issue?.name === "NotSupportedError" && stationId !== "listenmoe" && oldAndroid()) {
          await switchStation("listenmoe");
          try { await radio.play(LISTEN_MOE_STREAMS); return; } catch { /* the notice below still applies */ }
        }
        setStationError(
          issue?.name === "NotAllowedError"
            ? "The browser blocked the radio. Press play once more."
            : issue?.name === "NotSupportedError"
              ? "This browser will not play the station's stream — try another browser or app."
              : (issue?.message || "The radio did not start."),
        );
      }
      return;
    }
    if (!tape.playing()) tape.play();
    else tape.pause();
  }, [isLive, stationId, switchStation]);

  // The radio has a textual position; the collection only shows its position around the disc.
  const position = useMemo(
    () => (isLive ? livePosition(station, now) : { elapsed: 0, duration: 0 }),
    [isLive, station, now],
  );
  const fraction = position.duration ? clamp01(position.elapsed / position.duration) : 0;
  const playing = isLive ? radio.playing() : tape.playing();

  const animeName = station?.animeName || station?.anime || "";
  const tint = djColor(station?.dj?.color) || "rgb(120 152 128)";
  const canOpenAnime = !!cover?.id && !!onOpenAnime;
  // No match at all? The name is still a way out of the room: hand it to the site's own search.
  const canSearchAnime = !canOpenAnime && !!animeName && !!onSearch;
  // Live radio may not publish a queue at all: say so instead of printing an empty shelf.
  const liveQueue = (station?.queue || []).slice(0, 4);
  // The queue is what comes after this track, never the track already on the deck.
  const queue = isLive ? liveQueue : tape.upNext(5);
  // Once the room knows a song, a failed refresh is not the visitor's problem: the card keeps the
  // last one it had (and the next attempt is five seconds away) instead of shouting about it.
  const notice = isLive && !station?.title ? stationError : "";
  const tapeError = isLive ? null : tape.error();

  const track = isLive ? null : tape.current();
  const total = isLive ? 0 : tape.count();
  // A tape track's cover art is its own thumbnail; the radio's is the show it comes from.
  const art0 = isLive ? station?.cover || cover?.cover || "" : "";
  // A new array on every render would defeat the memo inside Backdrop and repaint the whole stage
  // for nothing — which on a long mix is a whole evening of needless work.
  const backdrop = useMemo(
    () => (isLive ? art : (track?.id ? [thumbSrc(track.id)] : [])),
    [isLive, art, track],
  );
  // The label is yours when the site knows you, and the record's own art when it does not.
  const discArt = isLive
    ? (station?.dj?.image ? `/api/music/dj-image/${station.dj.image}` : station?.cover || "")
    : (avatar || thumbSrc(track?.id) || "");
  const upNext = isLive ? [] : tape.upNext(3);
  const rows = isLive
    ? [
        ["Anime", animeName || "—"],
        ["DJ", station?.dj?.name || "Auto DJ"],
        ["Listeners", station?.listeners ? `${station.listeners} listening` : "—"],
      ]
    : [
        ["Collection", `${total || "…"} tracks · shuffled`],
        ["Playing", total ? `track ${tape.index()} of ${total}` : "loading the collection"],
      ];

  return (
    <section ref={roomRef} className="mr-room" role="dialog" aria-modal="true" aria-label="Light music club" style={{ "--mr-tint": tint }}>
      <div className="mr-stage">
        <Backdrop
          art={isLive && !art.length && station?.cover ? artChain([station.cover], true) : backdrop}
          index={slide}
          playing={playing}
        />

        <div className="mr-shell">
          <aside className="mr-rail" aria-label="Light music club navigation">
            <button type="button" className="mr-rail-brand" onClick={onClose} aria-label="Leave the light music club" title="Leave the light music club">
              <img src="/site-icon.jpg" alt="" />
            </button>
            <nav>
              <button type="button" className={`mr-rail-btn${isLive ? " is-on" : ""}`} onClick={() => switchTo("live")} aria-label="Live radio" title="Live radio">
                <RadioIcon size={18} />
              </button>
              <button type="button" className={`mr-rail-btn${!isLive ? " is-on" : ""}`} onClick={() => switchTo("tape")} aria-label="The collection" title="The collection">
                <MusicIcon size={18} />
              </button>
            </nav>
            {mrOrnaments(["star.svg", "bauble.png", "candle.png"], "xmas-mr-rail-row")}
            <span className="mr-rail-mark" aria-hidden="true">Light Music Club</span>
          </aside>

          <div className="mr-page">
            <header className="mr-top">
            {mrStrand()}
              <div className="mr-tabs" role="tablist" aria-label="Music source">
                <button type="button" role="tab" aria-selected={isLive} className={`mr-tab${isLive ? " is-on" : ""}`} onClick={() => switchTo("live")}>
                  <span className="mr-lamp" aria-hidden="true" /> Live Radio
                </button>
                <button type="button" role="tab" aria-selected={!isLive} className={`mr-tab${!isLive ? " is-on" : ""}`} onClick={() => switchTo("tape")}>
                  <span className="mr-lamp" aria-hidden="true" /> Collection
                </button>
              </div>
              <p className="mr-top-note">
                {isLive
                  ? `${station?.listeners ? `${station.listeners} listening · ` : ""}${station?.station || "R/a/dio"} · on air`
                  : `${total || "…"} tracks · shuffled`}
              </p>
            </header>

            <div className="mr-band">
              {/* The disc and the sleeve are one object: a flex pair, so the sleeve laps the disc's
                  edge and the pair itself stays centred at every width. */}
              <div className="mr-pair">
              <div className="mr-vinyl">
                <div className={`mr-disc${playing ? " is-spinning" : ""}`}>
                  <span className="mr-disc-sheen" aria-hidden="true" />
                  <span className="mr-disc-grooves" aria-hidden="true" />
                  <span className="mr-disc-label" aria-hidden="true">
                    {isLive
                      ? <Art sources={artChain([station?.dj?.image ? `/api/music/dj-image/${station.dj.image}` : "", station?.cover, cover?.cover], true)} fallback={<Disc3 size={24} />} />
                      : (discArt ? <img src={discArt} alt="" /> : <Disc3 size={24} />)}
                  </span>
                  <span className="mr-disc-hole" aria-hidden="true" />
                </div>
                {isLive ? <Rim fraction={fraction} /> : <CollectionRim playing={playing} trackId={track?.id} />}
              </div>

              <figure className="mr-sleeve">
                {isLive
                  ? (
                    <Art
                      sources={artChain([station?.cover, cover?.cover], true)}
                      fallback={<span className="mr-sleeve-empty"><MusicIcon size={28} /></span>}
                    />
                  )
                  : (
                    <Thumb
                      id={track?.id}
                      fallback={<span className="mr-sleeve-empty"><MusicIcon size={28} /></span>}
                    />
                  )}
                <figcaption>{isLive ? (animeName || "cover art") : (cut(track?.title, 26) || "cover art")}</figcaption>
              </figure>
              </div>

              <div className="mr-card">
                <span className="xmas-mr-card-orn" aria-hidden="true" />
                <div>
                  <h1 className="mr-track">
                    {isLive
                      ? (station?.title || (playing ? (station?.station || "R/a/dio") : "Tuning in…"))
                      : "Curated by the editor"}
                  </h1>
                  <p className="mr-artist">
                    {isLive
                      ? (station?.artist || (playing ? "on air" : (station?.title ? (station?.station || "R/a/dio") : "the station is quiet")))
                      : "the club's collection, shuffled for everyone"}
                  </p>
                </div>

                <dl className="mr-plate">
                  {rows.map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>
                        {label === "Anime" && canOpenAnime ? (
                          <button type="button" className="mr-anime-link" onClick={() => onOpenAnime(cover)}>
                            <span className="mr-anime-name">{value}</span> <ArrowUpRight size={13} />
                          </button>
                        ) : label === "Anime" && canSearchAnime ? (
                          <button type="button" className="mr-anime-link" title="Search this anime" onClick={() => onSearch(station.animeName || station.anime)}>
                            <span className="mr-anime-name">{value}</span> <ArrowUpRight size={13} />
                          </button>
                        ) : value}
                      </dd>
                    </div>
                  ))}
                </dl>

                {/* One row, three cells of equal width either side of the middle: play sits dead
                    centre at every width, whatever stands at the edges. */}
                <div className="mr-transport">
                  <span className="mr-slot" aria-hidden="true" />
                  <div className="mr-controls">
                    {!isLive && (
                      <button type="button" className="mr-glyph" aria-label="Previous track" onClick={() => tape.previous()}>
                        <SkipBack size={17} />
                      </button>
                    )}
                    <button type="button" className="mr-play" aria-label={playing ? "Pause" : "Play"} onClick={togglePlay}>
                      {playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
                    </button>
                    {!isLive && (
                      <button type="button" className="mr-glyph" aria-label="Next track" onClick={() => tape.next()}>
                        <SkipForward size={17} />
                      </button>
                    )}
                  </div>
                  <span className="mr-slot is-end">
                    {isLive ? (
                      <button
                        type="button"
                        className="mr-glyph"
                        aria-expanded={faderOpen}
                        aria-label={volume ? "Volume" : "Muted — set the volume"}
                        onClick={() => setFaderOpen((open) => !open)}
                      >
                        {volume ? <Volume2 size={16} /> : <VolumeX size={16} />}
                      </button>
                    ) : (
                      <button type="button" className="mr-glyph" aria-label="Shuffle" title="Start somewhere else" onClick={() => tape.shuffle()}>
                        <Shuffle size={16} />
                      </button>
                    )}
                  </span>
                </div>

                {/* The fader opens as a row of its own inside the card, never as a floating panel
                    that can slip over the edge. */}
                {isLive && (
                  <label className={`mr-fader${faderOpen ? " is-open" : ""}`}>
                    <VolumeX size={13} aria-hidden="true" />
                    <input
                      type="range" min="0" max="100" value={volume}
                      aria-label="Volume" tabIndex={faderOpen ? 0 : -1}
                      onChange={(event) => setVolume(Number(event.target.value))}
                    />
                    <Volume2 size={13} aria-hidden="true" />
                  </label>
                )}

                {isLive ? (
                  <div className={`mr-progress${position.duration ? "" : " is-blind"}`}>
                    <span>{position.elapsed ? clockText(position.elapsed / 1000) : "0:00"}</span>
                    <span className="mr-bar is-live" aria-hidden="true"><i style={{ width: `${fraction * 100}%` }} /></span>
                    <span>{position.duration ? remainingText((position.duration - position.elapsed) / 1000) : "live"}</span>
                  </div>
                ) : (
                  // What is playing, centred in the card where the eye lands after the controls.
                  <div className="mr-now">
                    <strong>{cut(track?.title, 74) || (total ? `Track ${tape.index()} of ${total}` : "Loading the collection…")}</strong>
                    <span>{cut(track?.author, 54) || (track?.title ? "YouTube" : "the reel is turning")}</span>
                  </div>
                )}

                {/* A phone that will not decode one station should not have to reload the room. */}
                {isLive && (
                  <div className="mr-station">
                    <span className="mr-station-ask">Having compatibility issues?</span>
                    {mrOrnaments(["pinecone.svg", "wreath.svg", "lantern.png"], "xmas-mr-station-row")}
                    <div className="mr-knob" role="group" aria-label="Choose a station">
                      <button type="button" aria-pressed={stationId !== "listenmoe"} onClick={() => switchStation("rad")}>R/a/dio</button>
                      <button type="button" aria-pressed={stationId === "listenmoe"} onClick={() => switchStation("listenmoe")}>listen.moe</button>
                    </div>
                  </div>
                )}

                {notice && <p className="mr-notice" role="status"><AlertCircle size={14} /> {notice}</p>}
                {tapeError && (
                  <p className="mr-notice" role="status">
                    <AlertCircle size={14} />
                    {tapeError.gaveUp
                      ? <>{tapeError.message} Try again in a minute.</>
                      : <>Track {tape.index()} would not play — moving on.</>}
                  </p>
                )}
              </div>
            </div>

            <section className="mr-queue" aria-label="Queue">
              <header className="mr-queue-head">
                <h2>Queue</h2>
                {mrOrnaments(["robin.png", "bow.png", "cane.png"], "xmas-mr-queue-row")}
                <span>
                  {isLive
                    ? (isMoe ? "next in their own rotation, played in order" : "next on air, mixed live by a human DJ")
                    : `next in the collection · ${total || "…"} tracks`}
                </span>
              </header>
              <ol>
                {queue.length === 0 && (
                  <li className="mr-queue-empty">
                    {isLive
                      ? (stationError ? "The station did not answer — try again in a moment." : "No queue published yet: the station plans its own as it goes.")
                      : "Loading the collection…"}
                  </li>
                )}
                {queue.map((item, i) => {
                  const row = (
                    <>
                      <span
                        className="mr-thumb"
                        aria-hidden="true"
                        style={{ "--mr-row": tintFor(`${item.author || item.artist || ""}${item.title || ""}`) }}
                      >
                        {!isLive && item.id ? <Thumb id={item.id} size="small" /> : (isLive ? <MusicIcon size={14} /> : item.index)}
                      </span>
                      <span className="mr-queue-name">
                        {/* The collection's rows stay short on purpose: a long title pushes the
                            number on the right out of the row. */}
                        <strong>{isLive ? (item.title || "—") : `Track ${item.index}`}</strong>
                        <small>{isLive ? (item.author || item.artist || "") : ""}</small>
                      </span>
                      <span className="mr-queue-when">{isLive ? (i === 0 ? "next" : `#${i + 1}`) : `#${i + 1}`}</span>
                    </>
                  );
                  return (
                    <li key={(item.id || item.index || "row") + i}>
                      {isLive
                        ? <div className="mr-queue-row">{row}</div>
                        : (
                          <button
                            type="button"
                            className="mr-queue-row"
                            title={`Jump to ${item.title || `track ${item.index}`}`}
                            onClick={() => tape.jump(item.index)}
                          >
                            {row}
                          </button>
                        )}
                    </li>
                  );
                })}
              </ol>
            </section>

            <footer className="mr-foot">
              <p>
                {isLive ? (
                  isMoe ? (
                    <>Full-length tracks, chosen from their own library by an automatic DJ. Radio by{" "}
                      <a href="https://listen.moe" target="_blank" rel="noreferrer noopener">listen.moe</a>.
                    </>
                  ) : (
                    <>Full-length tracks, mixed live by a human DJ. Radio by{" "}
                      <a href="https://r-a.d.io" target="_blank" rel="noreferrer noopener">R/a/dio</a>.
                    </>
                  )
                ) : (
                  <>Audio only, track by track, from the club's own shelf. Curated by the editor, shuffled for everyone in the room.</>
                )}
              </p>
              <p className="mr-hint">
                {isLive
                  ? (isMoe ? "Live radio has nothing to seek — the station decides what plays next." : "Live radio has nothing to seek — that is the DJ's job.")
                  : "Tap a track to jump there; shuffle starts somewhere new."}
              </p>
            </footer>
          </div>
        </div>
      </div>
    </section>
  );
}
