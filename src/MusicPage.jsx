import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play, Pause, SkipBack, SkipForward, Shuffle, Repeat, Volume2, VolumeX,
  Radio as RadioIcon, Music as MusicIcon, Disc3, AlertCircle,
} from "lucide-react";
import { apiJson } from "./network.js";
import {
  clockText, remainingText, inMinutes, livePosition, djColor, cut, tapeThumb,
} from "./music.js";
import { radio } from "./radio.js";
import { tape, ensureTape, onTapeEvent, useFallback } from "./youtube.js";
import "./music.css";

const clamp01 = (value) => Math.min(1, Math.max(0, Number(value) || 0));

// 72 hairline ticks around the disc, the way a jewel case tray is printed.
const TICKS = Array.from({ length: 72 }, (_, i) => i * 5);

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

export default function MusicPage({ onHome, onOpenAnime }) {
  const [source, setSource] = useState("live");
  const [now, setNow] = useState(() => Date.now());
  const [station, setStation] = useState(null);
  const [stationError, setStationError] = useState("");
  const [cover, setCover] = useState(null);
  const [tapeError, setTapeError] = useState("");
  const [volume, setVolume] = useState(70);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const [dragFraction, setDragFraction] = useState(null);
  const [fallback, setFallback] = useState(false);
  const disc = useRef(null);
  const dragging = useRef(false);
  const volumeBox = useRef(null);

  const isLive = source === "live";

  // One clock for the page: the ring, the elapsed time and the queue countdowns all read from it.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  const loadStation = useCallback(async () => {
    try {
      const data = await apiJson("/api/music/radio", { timeout: 12000 });
      setStation({ ...data, receivedAt: Date.now() });
      setStationError("");
    } catch (error) {
      setStationError(error?.message || "The station is quiet right now.");
    }
  }, []);

  useEffect(() => {
    let cancel = false;
    loadStation();
    const timer = setInterval(() => { if (!cancel) loadStation(); }, 20000);
    return () => { cancel = true; clearInterval(timer); };
  }, [loadStation]);

  // The jewel case should hold the anime, not a placeholder: one cached AniList search per track.
  useEffect(() => {
    const title = station?.anime;
    if (!title) { setCover(null); return undefined; }
    let cancel = false;
    apiJson(`/api/music/cover?q=${encodeURIComponent(title)}`, { timeout: 15000 })
      .then((data) => { if (!cancel) setCover(data?.match || null); })
      .catch(() => { if (!cancel) setCover(null); });
    return () => { cancel = true; };
  }, [station?.anime]);

  useEffect(() => { tape.volume(volume); radio.volume(volume); }, [volume]);

  useEffect(() => onTapeEvent((event) => {
    if (event.type === "mode") setFallback(event.mode === "fallback");
    if (event.type === "exhausted") {
      // The script player cannot manage this playlist: hand over to the plain embed rather than
      // leaving the page silent.
      if (useFallback()) setFallback(true);
    }
    if (event.type === "error") {
      setTapeError(event.skippable
        ? `Skipped a video YouTube will not embed (${event.code}).`
        : `YouTube stopped with error ${event.code}. Try the next track.`);
    }
    if (event.type === "state" && event.state === 1) setTapeError("");
  }), []);

  // A volume slider that opens only when asked for, and closes when you look elsewhere.
  useEffect(() => {
    if (!volumeOpen) return undefined;
    const close = (event) => {
      if (volumeBox.current && !volumeBox.current.contains(event.target)) setVolumeOpen(false);
    };
    const escape = (event) => { if (event.key === "Escape") setVolumeOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [volumeOpen]);

  const switchTo = useCallback((next) => {
    setSource(next);
    if (next === "live") { tape.pause(); setTapeError(""); }
    else radio.pause();
  }, []);

  const togglePlay = useCallback(async () => {
    if (isLive) {
      try {
        if (radio.playing()) radio.pause();
        else await radio.play();
      } catch {
        setStationError("The browser blocked the radio. Press play once more.");
      }
      return;
    }
    try {
      if (tape.mode() === "fallback") { tape.toggle(); return; }
      if (!tape.ready()) await ensureTape();
      tape.toggle();
      setTapeError("");
    } catch (error) {
      // The API player refused to start: the plain `videoseries` embed needs no script at all, so
      // fall back to it and say what that costs (no skipping).
      if (useFallback()) {
        setFallback(true);
        setTapeError("Simple player: it can start and stop, but YouTube's script player did not load for skipping.");
      } else {
        setTapeError(error?.message || "YouTube could not start.");
      }
    }
  }, [isLive]);

  const position = useMemo(
    () => (isLive ? livePosition(station, now) : { elapsed: tape.time(), duration: tape.duration() }),
    [isLive, station, now],
  );
  const fraction = dragFraction ?? (position.duration ? clamp01(position.elapsed / position.duration) : 0);
  const playing = isLive ? radio.playing() : tape.playing();

  // The rim *is* the position, so dragging around it is the seek gesture. On a live stream it stays
  // a read-only ring: there is nowhere to seek to, and a fake one would be a lie.
  const scrubFrom = useCallback((event) => {
    if (isLive || !position.duration || !disc.current) return;
    const box = disc.current.getBoundingClientRect();
    const angle = (Math.atan2(event.clientY - (box.top + box.height / 2), event.clientX - (box.left + box.width / 2)) * 180) / Math.PI;
    setDragFraction(((angle + 90 + 360) % 360) / 360);
  }, [isLive, position.duration]);

  const onPointerDown = (event) => {
    if (isLive || !position.duration) return;
    dragging.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    scrubFrom(event);
  };
  const onPointerMove = (event) => { if (dragging.current) scrubFrom(event); };
  const endDrag = (event) => {
    if (!dragging.current) return;
    dragging.current = false;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    if (dragFraction !== null && position.duration) tape.seek(dragFraction * position.duration);
    setDragFraction(null);
  };

  const video = isLive ? null : tape.current();
  const title = isLive ? cut(station?.title, 90) : cut(video?.title, 90);
  const artist = isLive ? cut(station?.artist, 60) : cut(video?.author, 60);
  const art = isLive ? cover?.cover || "" : tapeThumb(video?.id);
  const tint = djColor(station?.dj?.color) || "rgb(120 152 128)";
  const queue = isLive
    ? (station?.queue || []).slice(0, 4)
    : tape.order(4).map((id, i) => ({ id, index: i }));
  const notice = isLive ? "" : tapeError;

  const rows = isLive
    ? [
        ["Anime", cut(station?.anime, 46) || "—"],
        ["DJ", cut(station?.dj?.name, 28) || "Auto DJ"],
        ["Listeners", station?.listeners ? `${station.listeners} listening` : "—"],
      ]
    : [
        ["Playlist", "early 2000s/2010s"],
        ["Order", tape.count() ? `shuffled · ${tape.count()} tracks` : "not loaded"],
        ["Position", tape.index() ? `${tape.index()} / ${tape.count()}` : "—"],
      ];

  return (
    <section className="mr-room" style={{ "--mr-tint": tint }} aria-label="Music room">
      {/* This page carries its own rail: the site's sidebar fades away while you are in here. */}
      <aside className="mr-rail" aria-label="Music navigation">
        <button type="button" className="mr-rail-brand" onClick={onHome} aria-label="Leave the sound room — back to the site">
          <img src="/site-icon.jpg" alt="" />
        </button>
        <nav>
          <button type="button" className={`mr-rail-btn${isLive ? " is-on" : ""}`} onClick={() => switchTo("live")} aria-label="Live radio" title="Live radio">
            <RadioIcon size={18} />
          </button>
          <button type="button" className={`mr-rail-btn${!isLive ? " is-on" : ""}`} onClick={() => switchTo("tape")} aria-label="My playlist" title="My playlist">
            <MusicIcon size={18} />
          </button>
        </nav>
        <span className="mr-rail-mark" aria-hidden="true">SOUND ROOM</span>
      </aside>

      <div className="mr-page">
        <header className="mr-top">
          <div className="mr-tabs" role="tablist" aria-label="Music source">
            <button type="button" role="tab" aria-selected={isLive} className={`mr-tab${isLive ? " is-on" : ""}`} onClick={() => switchTo("live")}>
              <span className="mr-lamp" aria-hidden="true" /> Live Radio
            </button>
            <button type="button" role="tab" aria-selected={!isLive} className={`mr-tab${!isLive ? " is-on" : ""}`} onClick={() => switchTo("tape")}>
              <span className="mr-lamp" aria-hidden="true" /> Playlist
            </button>
          </div>
          <p className="mr-top-note">
            {isLive
              ? (station?.listeners ? `${station.listeners} listening · R/a/dio` : "R/a/dio · on air")
              : "your playlist · shuffled"}
          </p>
        </header>

        <div className="mr-band">
          <div
            className={`mr-vinyl${isLive ? "" : " is-scrubbable"}`}
            ref={disc}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            role={isLive ? undefined : "slider"}
            tabIndex={isLive ? -1 : 0}
            aria-label={isLive ? undefined : "Scrub through the track"}
            aria-valuemin={0}
            aria-valuemax={Math.round(position.duration)}
            aria-valuenow={Math.round(position.elapsed)}
            onKeyDown={(event) => {
              if (isLive || !position.duration) return;
              if (event.key === "ArrowRight") { tape.seek(position.elapsed + 10); event.preventDefault(); }
              if (event.key === "ArrowLeft") { tape.seek(position.elapsed - 10); event.preventDefault(); }
            }}
          >
            <div className={`mr-disc${playing ? " is-spinning" : ""}`}>
              <span className="mr-disc-sheen" aria-hidden="true" />
              <span className="mr-disc-grooves" aria-hidden="true" />
              <span className="mr-disc-label" aria-hidden="true">
                {isLive && station?.dj?.image
                  ? <img src={`/api/music/dj-image/${station.dj.image}`} alt="" />
                  : <Disc3 size={24} />}
              </span>
              <span className="mr-disc-hole" aria-hidden="true" />
            </div>
            <Rim fraction={fraction} />
          </div>

          <figure className="mr-sleeve">
            {art ? <img src={art} alt="" /> : <span className="mr-sleeve-empty"><MusicIcon size={28} /></span>}
            <figcaption>
              {isLive ? cut(cover?.title?.english || cover?.title?.romaji || station?.anime || "cover art", 40) : "YouTube artwork"}
            </figcaption>
          </figure>

          <div className="mr-card">
            <h1 className="mr-track">{title || (isLive ? "Tuning in…" : "Press play to start")}</h1>
            <p className="mr-artist">{artist || (isLive ? "the station is quiet" : "your playlist, in a random order")}</p>

            <dl className="mr-plate">
              {rows.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>

            <div className="mr-transport">
              {/* A live station has nothing to skip: no buttons rather than dead ones. */}
              {!isLive && !fallback && (
                <button type="button" className="mr-glyph" aria-label="Shuffle" title="Shuffled" disabled>
                  <Shuffle size={16} />
                </button>
              )}
              {!isLive && !fallback && (
                <button type="button" className="mr-glyph" aria-label="Previous track" onClick={() => tape.previous()}>
                  <SkipBack size={17} />
                </button>
              )}
              <button type="button" className="mr-play" aria-label={playing ? "Pause" : "Play"} onClick={togglePlay}>
                {playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
              </button>
              {!isLive && !fallback && (
                <button type="button" className="mr-glyph" aria-label="Next track" onClick={() => tape.next()}>
                  <SkipForward size={17} />
                </button>
              )}
              {!isLive && !fallback && (
                <button type="button" className="mr-glyph" aria-label="Repeat" title="Looping" disabled>
                  <Repeat size={16} />
                </button>
              )}
              <div className="mr-volume" ref={volumeBox}>
                <button
                  type="button"
                  className="mr-glyph"
                  aria-expanded={volumeOpen}
                  aria-label={volume ? "Volume" : "Muted — set the volume"}
                  onClick={() => setVolumeOpen((open) => !open)}
                >
                  {volume ? <Volume2 size={16} /> : <VolumeX size={16} />}
                </button>
                <div className={`mr-vol-pop${volumeOpen ? " is-open" : ""}`} aria-hidden={!volumeOpen}>
                  <input
                    type="range" min="0" max="100" value={volume}
                    aria-label="Volume" tabIndex={volumeOpen ? 0 : -1}
                    onChange={(event) => setVolume(Number(event.target.value))}
                  />
                </div>
              </div>
            </div>

            <div className="mr-progress">
              <span>{clockText(position.elapsed)}</span>
              <div
                className={`mr-bar${isLive ? " is-live" : ""}`}
                onPointerDown={(event) => {
                  if (isLive || !position.duration) return;
                  const box = event.currentTarget.getBoundingClientRect();
                  tape.seek(((event.clientX - box.left) / box.width) * position.duration);
                }}
              >
                <i style={{ width: `${fraction * 100}%` }} />
              </div>
              <span>{position.duration ? remainingText(position.duration - position.elapsed) : "live"}</span>
            </div>

            {notice && <p className="mr-notice" role="status"><AlertCircle size={14} /> {notice}</p>}
          </div>

          <span className="mr-vertical" aria-hidden="true">音楽室 · MUSIC ROOM</span>
        </div>

        <ol className="mr-queue">
          {queue.length === 0 && (
            <li className="mr-queue-empty">
              {isLive ? "Waiting for the station…" : "Press play to load your playlist."}
            </li>
          )}
          {queue.map((item, index) => (
            <li key={(item.id || item.title || "row") + index}>
              {isLive ? (
                <span className="mr-queue-thumb mr-queue-thumb-art" aria-hidden="true">
                  {art ? <img src={art} alt="" /> : <MusicIcon size={15} />}
                </span>
              ) : (
                <img className="mr-queue-thumb" src={tapeThumb(item.id)} alt="" loading="lazy" />
              )}
              <span className="mr-queue-name">
                <strong>{isLive ? cut(item.title, 64) || "—" : "Next in your shuffle"}</strong>
                <small>{isLive ? cut(item.artist, 48) : item.id}</small>
              </span>
              <span className="mr-queue-when">{isLive ? inMinutes(item.at, now) : `#${index + 1}`}</span>
            </li>
          ))}
        </ol>

        <footer className="mr-foot">
          {isLive && cover && onOpenAnime && cover.id && (
            <button type="button" className="mr-open" onClick={() => onOpenAnime(cover)}>
              Open {cut(cover.title?.english || cover.title?.romaji, 30) || "the anime"}
            </button>
          )}
          <p>
            {isLive
              ? <>Full-length tracks, mixed live by a human. Radio by <a href="https://r-a-d.io" target="_blank" rel="noreferrer noopener">R/a/dio</a>.</>
              : <>Your YouTube playlist, shuffled here and looping. <a href={tape.playlistUrl} target="_blank" rel="noreferrer noopener">Open on YouTube</a>.</>}
          </p>
          <p className="mr-hint">
            {isLive ? "Live radio cannot be skipped — that is the DJ's job." : "Drag around the disc's rim to scrub."}
          </p>
        </footer>
      </div>
    </section>
  );
}
