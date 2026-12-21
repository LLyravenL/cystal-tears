import React, { useEffect, useRef, useState } from "react";
import { Radio } from "lucide-react";
import { fetchFerrariUrl } from "./catalogue.js";
import { VIDRIFT_ORIGIN, hostSeekDetected, planGuest } from "./ferrari-sync.js";

const PUBLISH_GAP = 1100;
const SANDBOX = "allow-scripts allow-same-origin allow-presentation allow-fullscreen";

export default function FerrariRoom({ selection, isHost, telemetry, onTelemetry }) {
  const frame = useRef(null);
  const [base, setBase] = useState(null);
  const [note, setNote] = useState("");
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
  const guest = useRef(null);
  const host = useRef(null);
  const lastSeekAt = useRef(0);
  const lastCommandAt = useRef(0);

  useEffect(() => {
    let cancel = false;
    setBase(null);
    fetchFerrariUrl(selection.title || String(selection.animeId), selection.episode)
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

  function send(message) {
    try { frame.current?.contentWindow?.postMessage(message, VIDRIFT_ORIGIN); } catch { /* frame not ready */ }
  }

  // A guest brings its player in line with the host's latest state.
  function follow() {
    if (hostRef.current) return;
    const now = performance.now();
    const commands = planGuest({
      host: host.current, guest: guest.current, now,
      lastSeekAt: lastSeekAt.current, lastCommandAt: lastCommandAt.current,
    });
    for (const command of commands) {
      send(command);
      if (command.type === "vidrift:resume") lastSeekAt.current = now;
      else lastCommandAt.current = now;
    }
  }

  // The player's own reports: the host publishes them, a guest keeps them for following.
  useEffect(() => {
    const onMessage = (event) => {
      if (event.origin !== VIDRIFT_ORIGIN || event.source !== frame.current?.contentWindow) return;
      const data = event.data;
      if (!data || typeof data !== "object") return;
      const now = performance.now();
      const time = typeof data.currentTime === "number" && Number.isFinite(data.currentTime) && data.currentTime >= 0 ? data.currentTime : null;

      if (data.type === "vidrift:command-error") {
        setNote(data.reason === "click-required" ? "Click inside the player once to allow playback." : "The player did not accept a room command.");
        return;
      }
      if (time === null && data.type !== "vidrift:state") return;

      if (!hostRef.current) {
        if (data.type === "vidrift:progress" || data.type === "vidrift:state" || data.type === "vidrift:unpaused") {
          guest.current = { time: time ?? guest.current?.time ?? 0, paused: data.type === "vidrift:state" ? !!data.paused : false, at: now };
        } else if (data.type === "vidrift:paused") {
          guest.current = { time: time ?? 0, paused: true, at: now };
        }
        follow();
        return;
      }

      // The host's player: progress is every 5 seconds while playing; paused and unpaused mark changes.
      if (data.type === "vidrift:progress") {
        if (hostPlaying.current) {
          const expected = hostTime.current + (now - hostAt.current) / 1000;
          publish(time, true, hostSeekDetected(expected, time));
        } else {
          publish(time, true, true);
        }
        hostPlaying.current = true;
        hostTime.current = time;
        hostAt.current = now;
      } else if (data.type === "vidrift:paused" && time !== null) {
        hostPlaying.current = false;
        hostTime.current = time;
        publish(time, false, true);
      } else if (data.type === "vidrift:unpaused" && time !== null) {
        hostPlaying.current = true;
        hostTime.current = time;
        hostAt.current = now;
        publish(time, true, true);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // A guest keeps following between room updates, since the host's position moves on its own.
  useEffect(() => {
    if (isHost) return undefined;
    const timer = setInterval(follow, 1000);
    return () => clearInterval(timer);
  }, [isHost]);

  // A guest receives the host's state.
  useEffect(() => {
    if (isHost || !telemetry) return;
    host.current = { time: telemetry.time, playing: telemetry.playing, at: performance.now() };
    follow();
  }, [telemetry, isHost]);

  // Ask the player for its state once it loads, so a guest knows where it is.
  const handleLoad = () => { send({ type: "vidrift:get-state" }); follow(); };

  if (base === null) return <p className="player-error">Loading Ferrari…</p>;
  if (!base) return <p className="player-error">Ferrari has no match for this anime. Try another server.</p>;

  return (
    <div className="room-synced">
      <div className="room-synced-screen">
        <iframe
          ref={frame}
          src={base}
          title={`${selection.title || "Anime"} — synchronized Ferrari room player`}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          sandbox={SANDBOX}
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={handleLoad}
        />
      </div>
      <div className="room-synced-status" aria-live="polite">
        <strong><Radio size={14} />{isHost ? "FERRARI SYNC · HOST CONTROLS" : "FERRARI SYNC · FOLLOWING HOST"}</strong>
        <span>{isHost ? "Your player controls the room. Progress updates automatically." : "Play, pause and position follow the room host."}</span>
        {note && <small className="error-text" role="status">{note}</small>}
      </div>
    </div>
  );
}
