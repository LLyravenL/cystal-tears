import React, { useEffect, useRef, useState } from "react";
import { RefreshCw, Radio } from "lucide-react";

const time = (t) =>
  `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

// McLaren's room player (AniKino embed, AA backend). AniKino documents events OUT of its player
// (`{source:"anikino-embed", event, currentTime, duration}`) but no commands IN, so — like the
// AniLink room it replaces — sync is manual catch-up: the host publishes its position and a guest
// reloads their own player at that second with `startAt=`. Play and pause stay manual on both
// sides. The panel classes are shared with AniLinkRoom's (kept for the AniLink revert).
const ANIKINO_ORIGINS = ["https://anikino.net", "https://www.anikino.net"];
const PLAYER_EVENTS = new Set(["play", "pause", "ended", "timeupdate"]);

export default function AniKinoRoom({ selection, isHost, telemetry, onTelemetry }) {
  const frame = useRef(null);
  const callback = useRef(onTelemetry);
  const last = useRef({ position: null, playing: null, sent: 0 });
  const received = useRef(performance.now());
  callback.current = onTelemetry;
  const [resume, setResume] = useState({ at: null, key: 0 });
  const [, setTick] = useState(0);

  const src = `https://anikino.net/embed/anime/anilist-${selection.animeId}/${selection.episode}?season=1&audio=${selection.variant === "dub" ? "dub" : "sub"}&server=aa&autonext=0${resume.at !== null ? `&startAt=${resume.at}` : ""}`;

  useEffect(() => {
    received.current = performance.now();
  }, [telemetry?.updatedAt, telemetry?.serverTime]);
  useEffect(() => {
    const timer = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const listener = (event) => {
      if (
        !ANIKINO_ORIGINS.includes(String(event.origin || "").toLowerCase()) ||
        event.source !== frame.current?.contentWindow
      )
        return;
      const e = event.data;
      if (!e || typeof e !== "object" || e.source !== "anikino-embed" || !PLAYER_EVENTS.has(e.event)) return;
      if (
        typeof e.currentTime === "number" &&
        Number.isFinite(e.currentTime) &&
        e.currentTime >= 0 &&
        e.currentTime <= 86400
      )
        last.current.position = e.currentTime;
      if (e.event === "play") last.current.playing = true;
      if (e.event === "pause" || e.event === "ended") last.current.playing = false;
      if (last.current.position === null) return;
      if (!isHost) return;
      if (e.event === "timeupdate" && performance.now() - last.current.sent < 1200) return;
      last.current.sent = performance.now();
      callback.current?.({
        animeId: selection.animeId,
        episode: selection.episode,
        variant: selection.variant,
        time: last.current.position,
        playing: last.current.playing,
      });
    };
    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, [selection.animeId, selection.episode, selection.variant, isHost]);

  const age = telemetry
    ? Math.max(0, (telemetry.serverTime - telemetry.updatedAt) / 1000) +
      (performance.now() - received.current) / 1000
    : Infinity;
  const fresh = telemetry && age < 20;
  const position = telemetry
    ? telemetry.time + (telemetry.playing === true ? Math.min(age, 20) : 0)
    : 0;

  return (
    <div className="anilink-room">
      <div className="anilink-screen">
        <iframe
          key={resume.key}
          ref={frame}
          src={src}
          title={`${selection.title} — room player`}
          allow="autoplay; fullscreen; picture-in-picture; presentation"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
      <div className="anilink-progress-panel">
        <div>
          <span className="telemetry-label">
            <Radio size={14} /> HOST POSITION · MANUAL CATCH-UP
          </span>
          <strong>
            {telemetry
              ? `${time(position)} · ${!fresh ? "No recent update" : telemetry.playing === true ? "Playing" : telemetry.playing === false ? "Paused / ended" : "Playback state unknown"}`
              : isHost
                ? "Waiting for player progress…"
                : "Waiting for host progress…"}
          </strong>
        </div>
        {!isHost && (
          <button
            className="soft-button"
            disabled={!fresh}
            onClick={() => {
              setResume((p) => ({
                key: p.key + 1,
                at: Math.max(0.01, Math.floor(position)),
              }));
            }}
          >
            <RefreshCw size={15} /> Catch up to host
          </button>
        )}
        <p>
          Not automatic sync. Catch-up reloads your player at the host’s
          reported position; play and pause remain manual. Loading and network
          delay can cause drift.
        </p>
      </div>
    </div>
  );
}
