import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play, Pause, SkipBack, SkipForward, Shuffle, Volume2, VolumeX,
  Radio as RadioIcon, Music as MusicIcon, Disc3, AlertCircle, X, ArrowUpRight,
} from "lucide-react";
import { apiJson } from "./network.js";
import { clockText, remainingText, inMinutes, livePosition, djColor, cut } from "./music.js";
import { radio } from "./radio.js";
import { tape, onTapeEvent, TAPE_COUNT } from "./youtube.js";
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

export default function MusicPage({ onClose, onOpenAnime, onSearch }) {
  const [source, setSource] = useState("live");
  const [now, setNow] = useState(() => Date.now());
  const [station, setStation] = useState(null);
  const [stationError, setStationError] = useState("");
  const [cover, setCover] = useState(null);
  const [volume, setVolume] = useState(70);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const volumeBox = useRef(null);
  const isLive = source === "live";

  // One clock for the page: the ring, the elapsed time and the queue countdowns all read from it.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const escape = (event) => { if (event.key === "Escape") onClose?.(); };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [onClose]);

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

  // The jewel case should hold the anime, not a placeholder. The server cleans the station's tag
  // ("valvrave the liberator ed 3" → "valvrave the liberator") and walks a ladder of shorter
  // queries, so a song with a name but no art still finds its show.
  useEffect(() => {
    const title = station?.animeName || station?.anime;
    if (!title) { setCover(null); return undefined; }
    let cancel = false;
    apiJson(`/api/music/cover?q=${encodeURIComponent(title)}`, { timeout: 20000 })
      .then((data) => { if (!cancel) setCover(data?.match || null); })
      .catch(() => { if (!cancel) setCover(null); });
    return () => { cancel = true; };
  }, [station?.animeName, station?.anime]);

  // One fader for both sources: the radio is a real element, the tape takes the player's own command.
  useEffect(() => { radio.volume(volume); tape.volume(volume); }, [volume]);

  // Close the fader when the pointer goes elsewhere.
  useEffect(() => {
    if (!volumeOpen) return undefined;
    const close = (event) => {
      if (volumeBox.current && !volumeBox.current.contains(event.target)) setVolumeOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [volumeOpen]);

  useEffect(() => onTapeEvent(() => { /* state changes are read from tape.* on the tick */ }), []);

  const switchTo = useCallback((next) => {
    setSource(next);
    if (next === "live") tape.pause();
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
    if (!tape.playing()) tape.play();
    else tape.pause();
  }, [isLive]);

  const position = useMemo(
    () => (isLive ? livePosition(station, now) : { elapsed: 0, duration: 0 }),
    [isLive, station, now],
  );
  const fraction = position.duration ? clamp01(position.elapsed / position.duration) : 0;
  const playing = isLive ? radio.playing() : tape.playing();

  const animeName = cut(station?.animeName || station?.anime, 46);
  const art = isLive ? cover?.cover || "" : "";
  const tint = djColor(station?.dj?.color) || "rgb(120 152 128)";
  const canOpenAnime = !!cover?.id && !!onOpenAnime;
  // No AniList match? The name is still a way out of the room: hand it to the site's own search.
  const canSearchAnime = !canOpenAnime && !!animeName && !!onSearch;
  const queue = isLive ? (station?.queue || []).slice(0, 4) : tape.order(4);
  const tapeError = isLive ? null : tape.error();
  const notice = isLive ? stationError : "";

  const rows = isLive
    ? [
        ["Anime", animeName || "—"],
        ["DJ", cut(station?.dj?.name, 28) || "Auto DJ"],
        ["Listeners", station?.listeners ? `${station.listeners} listening` : "—"],
      ]
    : [
        ["Playlist", "early 2000s/2010s"],
        ["Tracks", `${TAPE_COUNT} · shuffled`],
        ["Playing", `track ${tape.index()} of ${TAPE_COUNT}`],
      ];

  return (
    <section className="mr-room" role="dialog" aria-modal="true" aria-label="Sound room" style={{ "--mr-tint": tint }}>
      <div className="mr-shell">
        <aside className="mr-rail" aria-label="Sound room navigation">
          <button type="button" className="mr-rail-brand" onClick={onClose} aria-label="Leave the sound room">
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
                : `your playlist · ${TAPE_COUNT} tracks, shuffled`}
            </p>
            <button type="button" className="mr-close" onClick={onClose} aria-label="Close the sound room">
              <X size={17} />
            </button>
          </header>

          <div className="mr-band">
            <div className="mr-vinyl">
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
              <figcaption>{isLive ? animeName || "cover art" : "YouTube playlist"}</figcaption>
            </figure>

            <div className="mr-card">
              <h1 className="mr-track">
                {isLive ? (cut(station?.title, 90) || "Tuning in…") : "Your YouTube tape"}
              </h1>
              <p className="mr-artist">
                {isLive
                  ? (cut(station?.artist, 60) || "the station is quiet")
                  : "shuffled here, starting anywhere in the list"}
              </p>

              <dl className="mr-plate">
                {rows.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>
                      {label === "Anime" && canOpenAnime ? (
                        <button type="button" className="mr-anime-link" onClick={() => onOpenAnime(cover)}>
                          {value} <ArrowUpRight size={13} />
                        </button>
                      ) : label === "Anime" && canSearchAnime ? (
                        <button type="button" className="mr-anime-link" title="Search this anime" onClick={() => onSearch(station.animeName || station.anime)}>
                          {value} <ArrowUpRight size={13} />
                        </button>
                      ) : value}
                    </dd>
                  </div>
                ))}
              </dl>

              <div className="mr-transport">
                <button type="button" className="mr-glyph" aria-label="Shuffle" title="Start somewhere else" onClick={() => !isLive && tape.shuffle()} disabled={isLive}>
                  <Shuffle size={16} />
                </button>
                <button type="button" className="mr-glyph" aria-label="Previous track" onClick={() => !isLive && tape.previous()} disabled={isLive}>
                  <SkipBack size={17} />
                </button>
                <button type="button" className="mr-play" aria-label={playing ? "Pause" : "Play"} onClick={togglePlay}>
                  {playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
                </button>
                <button type="button" className="mr-glyph" aria-label="Next track" onClick={() => !isLive && tape.next()} disabled={isLive}>
                  <SkipForward size={17} />
                </button>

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

              <div className={`mr-progress${isLive ? "" : " is-blind"}`}>
                <span>{isLive ? clockText(position.elapsed) : "—:—"}</span>
                <div className="mr-bar is-live"><i style={{ width: `${fraction * 100}%` }} /></div>
                <span>{isLive ? (position.duration ? remainingText(position.duration - position.elapsed) : "live") : "no position"}</span>
              </div>

              {notice && <p className="mr-notice" role="status"><AlertCircle size={14} /> {notice}</p>}
              {tapeError && (
                <p className="mr-notice" role="status">
                  <AlertCircle size={14} />
                  {tapeError.gaveUp
                    ? <>YouTube refuses this one in a frame (error {tapeError.code}). <a href={tape.playlistUrl} target="_blank" rel="noreferrer noopener">Play it on YouTube</a>.</>
                    : <>Track {tape.index()} will not embed (error {tapeError.code}) — skipping on.</>}
                </p>
              )}
              {!isLive && <p className="mr-note">YouTube's simple player has no seek bar, so the tape plays whole tracks. Blocked entries are skipped for you.</p>}
            </div>
          </div>

          <section className="mr-queue" aria-label="Queue">
            <header className="mr-queue-head">
              <h2>Queue</h2>
              <span>{isLive ? "next on air, mixed live by the station" : `next in your shuffled tape · ${TAPE_COUNT} tracks`}</span>
            </header>
            <ol>
              {queue.length === 0 && <li className="mr-queue-empty">{isLive ? "Waiting for the station…" : "Nothing loaded."}</li>}
              {queue.map((item, i) => (
                <li key={(item.id || item.index || "row") + i}>
                  <span className="mr-queue-thumb mr-queue-thumb-art" aria-hidden="true">
                    {isLive && art ? <img src={art} alt="" /> : <MusicIcon size={15} />}
                  </span>
                  <span className="mr-queue-name">
                    <strong>{isLive ? (cut(item.title, 64) || "—") : `Track ${item.index}`}</strong>
                    <small>{isLive ? cut(item.artist, 48) : "from your playlist"}</small>
                  </span>
                  <span className="mr-queue-when">{isLive ? inMinutes(item.at, now) : `#${i + 1}`}</span>
                </li>
              ))}
            </ol>
          </section>

          <footer className="mr-foot">
            <p>
              {isLive
                ? <>Full-length tracks, mixed live by a human. Radio by <a href="https://r-a-d.io" target="_blank" rel="noreferrer noopener">R/a/dio</a>.</>
                : <>Audio only, from your playlist. <a href={tape.playlistUrl} target="_blank" rel="noreferrer noopener">Open on YouTube</a>.</>}
            </p>
            <p className="mr-hint">{isLive ? "Live radio has nothing to seek — that is the DJ's job." : "Shuffle starts somewhere new; skip moves one track."}</p>
          </footer>
        </div>
      </div>
    </section>
  );
}
