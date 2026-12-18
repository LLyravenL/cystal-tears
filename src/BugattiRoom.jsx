import React, { useEffect, useRef, useState } from "react";
import { Radio } from "lucide-react";
import { fetchBugattiUrl } from "./catalogue.js";
import { vidstuckPosition } from "./watch-progress.js";

// Bugatti's player has no control commands, so the room works from what it reports:
// the host's position is read from its progress messages; a stopped position is a pause,
// a position that carries on from the paused spot is a play, and any other position is a seek.
// Guests cannot be paused from outside, so a host pause removes their player (which stops it),
// and a resume or a seek mounts the player again at the host's position with the documented
// `progress` start time.
const PUBLISH_GAP = 1100;   // ms between host position updates while playing
const STOP_AFTER = 2500;    // ms without a position report before the host counts as paused
const TOLERANCE = 3;        // s: a position this close to the expected one is normal playback
const DRIFT = 4;            // s: a guest reloads only when it is this far from the host
const RESTART_GAP = 6000;   // ms between guest reloads

function withStart(url, seconds) {
  const start = Math.floor(seconds);
  if (!(start >= 1)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}progress=${start}`;
}

export default function BugattiRoom({ selection, isHost, telemetry, onTelemetry }) {
  const [base, setBase] = useState(null);
  const [paused, setPaused] = useState(false);
  const [start, setStart] = useState(0);
  const [mountId, setMountId] = useState(0);
  const callback = useRef(onTelemetry);
  const selectionRef = useRef(selection);
  const hostRef = useRef(isHost);
  callback.current = onTelemetry;
  selectionRef.current = selection;
  hostRef.current = isHost;

  // host state
  const hostTime = useRef(0);
  const hostAt = useRef(0);
  const hostPlaying = useRef(false);
  const publishedAt = useRef(0);
  // guest state
  const guestPos = useRef(null);
  const pausedRef = useRef(false);
  const started = useRef(false);
  const lastRestart = useRef(0);

  useEffect(() => {
    let cancel = false;
    setBase(null);
    fetchBugattiUrl(selection.title || String(selection.animeId), selection.episode)
      .then((url) => { if (!cancel) setBase(url || ""); })
      .catch(() => { if (!cancel) setBase(""); });
    return () => { cancel = true; };
  }, [selection.title, selection.animeId, selection.episode]);

  function publish(time, playing, force) {
    const now = performance.now();
    if (!force && now - publishedAt.current < PUBLISH_GAP) return;
    publishedAt.current = now;
    const sel = selectionRef.current;
    callback.current?.({ animeId: sel.animeId, episode: sel.episode, variant: sel.variant, time, playing });
  }

  // Every player message of ours reports its position here.
  useEffect(() => {
    const onMessage = (event) => {
      const pos = vidstuckPosition(event);
      if (!pos) return;
      const now = performance.now();
      if (!hostRef.current) {
        guestPos.current = { time: pos.time, at: now };
        return;
      }
      if (hostPlaying.current) {
        const expected = hostTime.current + (now - hostAt.current) / 1000;
        const seek = Math.abs(pos.time - expected) > TOLERANCE;
        publish(pos.time, true, seek);
      } else {
        // Resumed: a play, from wherever the player now is.
        publish(pos.time, true, true);
      }
      hostPlaying.current = true;
      hostTime.current = pos.time;
      hostAt.current = now;
    };
    window.addEventListener("message", onMessage);
    // The host's player stopped reporting: that is a pause.
    const stopTimer = setInterval(() => {
      if (!hostRef.current || !hostPlaying.current) return;
      if (performance.now() - hostAt.current > STOP_AFTER) {
        hostPlaying.current = false;
        publish(hostTime.current, false, true);
      }
    }, 500);
    return () => {
      window.removeEventListener("message", onMessage);
      clearInterval(stopTimer);
    };
  }, []);

  // A guest follows the host's telemetry.
  useEffect(() => {
    if (isHost || !telemetry) return;
    if (telemetry.playing === false) {
      pausedRef.current = true;
      setPaused(true);
      return;
    }
    const now = performance.now();
    const wasPaused = pausedRef.current;
    pausedRef.current = false;
    setPaused(false);
    const guest = guestPos.current;
    const guestNow = guest ? guest.time + (now - guest.at) / 1000 : null;
    const drifted = guestNow !== null && Math.abs(guestNow - telemetry.time) > DRIFT;
    const due = now - lastRestart.current > RESTART_GAP;
    if (wasPaused || !started.current || (drifted && due)) {
      started.current = true;
      lastRestart.current = now;
      guestPos.current = null;
      setStart(telemetry.time);
      setMountId((n) => n + 1);
    }
  }, [telemetry, isHost]);

  if (base === null) return <p className="player-error">Loading Bugatti…</p>;
  if (!base) return <p className="player-error">Bugatti has no match for this anime. Try another server.</p>;

  const title = `${selection.title || "Anime"} — synchronized Bugatti room player`;
  // A guest's player is mounted only once the host's position is known, so it never starts from 0.
  const waiting = !isHost && (!telemetry || mountId === 0);
  return (
    <div className="room-synced">
      <div className="room-synced-screen">
        {waiting ? (
          <div style={{ width: "100%", height: "100%", minHeight: 240, display: "grid", placeItems: "center", color: "#fff", background: "#0b1f24" }}>Waiting for the host…</div>
        ) : paused ? (
          <div style={{ width: "100%", height: "100%", minHeight: 240, display: "grid", placeItems: "center", color: "#fff", background: "#0b1f24" }}>Paused by the host</div>
        ) : (
          <iframe
            key={mountId}
            src={withStart(base, isHost ? 0 : start)}
            title={title}
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        )}
      </div>
      <div className="room-synced-status" aria-live="polite">
        <strong><Radio size={14} />{isHost ? "BUGATTI SYNC · HOST CONTROLS" : "BUGATTI SYNC · FOLLOWING HOST"}</strong>
        <span>{isHost ? "Your player controls the room. Progress updates automatically." : paused ? "The host paused. Playback resumes from their position." : "Play, pause and position follow the room host."}</span>
        {!isHost && <small>Pausing stops your player. Resuming reloads it at the host’s position.</small>}
      </div>
    </div>
  );
}
