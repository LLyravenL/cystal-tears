import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play, Pause, SkipBack, SkipForward, Shuffle, Repeat, Volume2, VolumeX,
  Radio as RadioIcon, ExternalLink, Music as MusicIcon, AlertCircle, Disc3,
} from "lucide-react";
import { apiJson } from "./network.js";
import {
  STATIONS, clockText, remainingText, inMinutes, livePosition, djColor, cut, tapeThumb,
} from "./music.js";
import { radio } from "./radio.js";
import { tape, ensureTape, onTapeEvent, TAPE_HOST_ID } from "./youtube.js";
import "./music.css";

const clamp01 = (value) => Math.min(1, Math.max(0, Number(value) || 0));

// 72 hairline ticks around the disc, like the track marks on a jewel case tray.
const TICKS = Array.from({ length: 72 }, (_, i) => i * 5);

function Rim({ fraction, interactive }) {
  const circumference = 2 * Math.PI * 94;
  return (
    <svg className={`mr-rim${interactive ? " is-live" : ""}`} viewBox="0 0 200 200" aria-hidden="true">
      {TICKS.map((angle, i) => {
        const major = i % 6 === 0;
        const inner = major ? 84 : 88;
        const rad = ((angle - 90) * Math.PI) / 180;
        return (
          <line
            key={angle}
            className={major ? "mr-tick is-major" : "mr-tick"}
            x1={100 + inner * Math.cos(rad)}
            y1={100 + inner * Math.sin(rad)}
            x2={100 + 93 * Math.cos(rad)}
            y2={100 + 93 * Math.sin(rad)}
          />
        );
      })}
      <circle className="mr-rim-track" cx="100" cy="100" r="94" />
      <circle
        className="mr-rim-fill"
        cx="100"
        cy="100"
        r="94"
        strokeDasharray={`${fraction * circumference} ${circumference}`}
      />
      <circle
        className="mr-rim-cap"
        cx={100 + 94 * Math.cos((fraction * 360 - 90) * (Math.PI / 180))}
        cy={100 + 94 * Math.sin((fraction * 360 - 90) * (Math.PI / 180))}
        r="3.2"
      />
    </svg>
  );
}

export default function MusicPage({ onOpenAnime }) {
  const [source, setSource] = useState("live");
  const [now, setNow] = useState(() => Date.now());
  const [station, setStation] = useState(null);
  const [stationError, setStationError] = useState("");
  const [cover, setCover] = useState(null);
  const [tapeError, setTapeError] = useState("");
  const [volume, setVolume] = useState(70);
  const [dragFraction, setDragFraction] = useState(null);
  const disc = useRef(null);
  const dragging = useRef(false);

  const isLive = source === "live";

  // One clock for the whole page: the disc ring, the elapsed time and the queue countdown all read
  // from it, so nothing drifts apart.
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
      setStationError(error?.message || "The radio is quiet right now.");
    }
  }, []);

  useEffect(() => {
    let cancel = false;
    loadStation();
    const timer = setInterval(() => { if (!cancel) loadStation(); }, 20000);
    return () => { cancel = true; clearInterval(timer); };
  }, [loadStation]);

  // Cover art for the anime the station says is playing — the jewel case should hold the show,
  // not a placeholder. Cached for a week on the server, so a song costs one lookup the first time.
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
    if (event.type === "error") setTapeError("YouTube could not play that video. Try the next one.");
    if (event.type === "state" && event.state === 1) setTapeError("");
  }), []);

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
      if (!tape.ready()) await ensureTape(document.getElementById(TAPE_HOST_ID));
      tape.toggle();
      setTapeError("");
    } catch (error) {
      setTapeError(error?.message || "YouTube could not start.");
    }
  }, [isLive]);

  const position = useMemo(
    () => (isLive ? livePosition(station, now) : { elapsed: tape.time(), duration: tape.duration() }),
    [isLive, station, now],
  );
  const fraction = dragFraction ?? (position.duration ? clamp01(position.elapsed / position.duration) : 0);
  const playing = isLive ? radio.playing() : tape.playing();

  // On the disc's rim, the angle *is* the position. Only the tape can be scrubbed: a live stream
  // has nowhere to seek to, so the same gesture is disabled rather than faked.
  const scrubFrom = useCallback((event) => {
    if (isLive || !position.duration || !disc.current) return;
    const box = disc.current.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const angle = (Math.atan2(event.clientY - cy, event.clientX - cx) * 180) / Math.PI;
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
  const onDiscKey = (event) => {
    if (isLive || !position.duration) return;
    if (event.key === "ArrowRight") { tape.seek(position.elapsed + 10); event.preventDefault(); }
    if (event.key === "ArrowLeft") { tape.seek(position.elapsed - 10); event.preventDefault(); }
  };

  const track = isLive
    ? { title: cut(station?.title, 90), artist: cut(station?.artist, 60) }
    : { title: cut(tape.current()?.title, 90), artist: cut(tape.current()?.author, 60) };
  const art = isLive ? cover?.cover || "" : tapeThumb(tape.current()?.id);
  const tint = djColor(station?.dj?.color) || "rgb(126 168 150)";
  const queue = isLive
    ? (station?.queue || []).slice(0, 5)
    : (tape.order() || []).slice(0, 5).map((id, index) => ({ id, index }));
  const notice = isLive ? stationError : tapeError;

  return (
    <section className="mr-room" style={{ "--mr-tint": tint }} aria-label="Music room">
      <header className="mr-top">
        <div className="mr-title">
          <p>A SMALL ROOM FOR SOUND</p>
          <h1>Music</h1>
        </div>
        <div className="mr-switch" role="tablist" aria-label="Music source">
          {STATIONS.map((item) => {
            const active = source === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`mr-switch-tab${active ? " is-on" : ""}`}
                onClick={() => switchTo(item.id)}
              >
                <span className="mr-lamp" aria-hidden="true" />
                <span className="mr-switch-label">{item.label}</span>
                <small>{item.detail}</small>
              </button>
            );
          })}
        </div>
      </header>

      <div className="mr-deck">
        <div className="mr-stage">
          <div
            className={`mr-disc-wrap${isLive ? "" : " is-scrubbable"}`}
            ref={disc}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onKeyDown={onDiscKey}
            role={isLive ? undefined : "slider"}
            tabIndex={isLive ? -1 : 0}
            aria-label={isLive ? undefined : "Scrub through the track around the disc"}
            aria-valuemin={0}
            aria-valuemax={Math.round(position.duration)}
            aria-valuenow={Math.round(position.elapsed)}
          >
            <div className={`mr-disc${playing ? " is-spinning" : ""}`}>
              <span className="mr-disc-grooves" aria-hidden="true" />
              <span className="mr-disc-sheen" aria-hidden="true" />
              <span className="mr-disc-label" aria-hidden="true">
                {isLive && station?.dj?.image
                  ? <img src={`/api/music/dj-image/${station.dj.image}`} alt="" />
                  : <Disc3 size={26} />}
              </span>
              <span className="mr-disc-hole" aria-hidden="true" />
            </div>
            <Rim fraction={fraction} interactive={!isLive} />
          </div>

          <figure className="mr-sleeve">
            {art
              ? <img src={art} alt="" />
              : <div className="mr-sleeve-empty"><MusicIcon size={30} /></div>}
            <span className="mr-obi" aria-hidden="true">
              {isLive ? "LIVE" : "TAPE"} · {cut(station?.anime || track.title || "CRYSTAL TEARS", 48)}
            </span>
            <figcaption className="mr-sleeve-foot">
              <span>{isLive ? "R/a/dio" : "My playlist"}</span>
              {isLive ? <span>{station?.listeners ? `${station.listeners} listening` : "on air"}</span> : <span>shuffled</span>}
            </figcaption>
          </figure>
        </div>

        <div className="mr-panel">
          <p className="mr-kicker">
            {isLive
              ? <><span className={`mr-onair${playing ? " is-on" : ""}`} aria-hidden="true" /> ON AIR{station?.dj?.name ? ` · ${cut(station.dj.name, 28)}` : ""}{station?.demo ? " · DEMO" : ""}</>
              : <>MY TAPE · SHUFFLE</>}
          </p>
          <h2>{track.title || (isLive ? "Tuning in…" : "Press play to start")}</h2>
          <p className="mr-artist">{track.artist || (isLive ? "The station is quiet." : "Your playlist, in a random order.")}</p>

          <dl className="mr-plate">
            <div>
              <dt>{isLive ? "Anime" : "Playing"}</dt>
              <dd>{isLive ? cut(station?.anime, 44) || "—" : tape.current()?.title ? "YouTube playlist" : "—"}</dd>
            </div>
            <div>
              <dt>{isLive ? "DJ" : "Order"}</dt>
              <dd>{isLive ? cut(station?.dj?.name, 28) || "auto" : "random · looping"}</dd>
            </div>
            <div>
              <dt>Position</dt>
              <dd>{clockText(position.elapsed)} / {position.duration ? clockText(position.duration) : "live"}</dd>
            </div>
          </dl>

          <div className="mr-transport">
            <button type="button" className="mr-glyph" aria-label="Shuffle" title={isLive ? "The station mixes for you" : "Shuffle is on"} disabled={isLive}>
              <Shuffle size={17} />
            </button>
            <button type="button" className="mr-glyph" aria-label="Previous track" onClick={() => !isLive && tape.previous()} disabled={isLive}>
              <SkipBack size={18} />
            </button>
            <button type="button" className="mr-play" aria-label={playing ? "Pause" : "Play"} onClick={togglePlay}>
              {playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}
            </button>
            <button type="button" className="mr-glyph" aria-label="Next track" onClick={() => !isLive && tape.next()} disabled={isLive}>
              <SkipForward size={18} />
            </button>
            <button type="button" className="mr-glyph" aria-label="Loop" disabled={isLive}>
              <Repeat size={17} />
            </button>
          </div>

          <div className="mr-line">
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

          <div className="mr-volume">
            <button type="button" className="mr-glyph" aria-label={volume ? "Mute" : "Unmute"} onClick={() => setVolume(volume ? 0 : 70)}>
              {volume ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>
            <input
              type="range" min="0" max="100" value={volume}
              aria-label="Volume" onChange={(event) => setVolume(Number(event.target.value))}
            />
          </div>

          {notice && <p className="mr-notice" role="status"><AlertCircle size={15} /> {notice}</p>}
        </div>
      </div>

      <div className="mr-tray">
        <div className="mr-tray-head">
          <h3>{isLive ? (playing ? "Next on air" : "Coming up on air") : "Coming up"}</h3>
          <span>{isLive ? "mixed live by the station" : "shuffled from your playlist"}</span>
        </div>
        <ol>
          {queue.length === 0 && <li className="mr-tray-empty">{isLive ? "Waiting for the station…" : "Press play to load your playlist."}</li>}
          {queue.map((item, index) => (
            <li key={(item.id || item.title || "row") + index}>
              <span className="mr-tray-index">{String(index + 1).padStart(2, "0")}</span>
              {isLive ? (
                <>
                  <span className="mr-tray-name"><strong>{cut(item.title, 64)}</strong><small>{cut(item.artist, 48)}</small></span>
                  <span className="mr-tray-when">{inMinutes(item.at, now)}</span>
                </>
              ) : (
                <>
                  <img className="mr-tray-thumb" src={tapeThumb(item.id)} alt="" loading="lazy" />
                  <span className="mr-tray-name"><strong>YouTube track</strong><small>{item.id}</small></span>
                </>
              )}
            </li>
          ))}
        </ol>
      </div>

      <footer className="mr-foot">
        {isLive && cover && onOpenAnime && (
          <button type="button" className="mr-open" onClick={() => onOpenAnime(cover)}>
            <ExternalLink size={15} /> Open {cut(cover.title?.english || cover.title?.romaji, 34) || "the anime"}
          </button>
        )}
        <p>
          {isLive
            ? <>Full-length tracks, mixed live by a human. Radio by <a href="https://r-a-d.io" target="_blank" rel="noreferrer noopener">R/a/dio</a>.</>
            : <>Your own YouTube playlist, shuffled and looping. Playback follows you across pages.</>}
        </p>
        <p className="mr-hint">{isLive ? <><RadioIcon size={13} /> Live radio cannot be scrubbed or skipped — that is the DJ's job.</> : <><Disc3 size={13} /> Drag around the disc's rim to scrub.</>}</p>
      </footer>
    </section>
  );
}
