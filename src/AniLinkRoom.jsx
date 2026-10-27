import React, { useEffect, useRef, useState } from "react";
import { RefreshCw, Radio } from "lucide-react";
const time = (t) =>
  `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
export default function AniLinkRoom({
  selection,
  isHost,
  telemetry,
  onTelemetry,
}) {
  const frame = useRef(null),
    callback = useRef(onTelemetry),
    last = useRef({ position: null, playing: null, sent: 0 }),
    received = useRef(performance.now());
  callback.current = onTelemetry;
  const [resume, setResume] = useState({ at: null, key: 0 }),
    [error, setError] = useState(""),
    [tick, setTick] = useState(0),
    [active, setActive] = useState(false);
  const src = `https://anilink.cc/watch/${selection.animeId}/${selection.episode}?variant=${selection.variant}&autonext=false${resume.at !== null ? `&start=${resume.at}` : ""}`;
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
        event.origin !== "https://anilink.cc" ||
        event.source !== frame.current?.contentWindow
      )
        return;
      const e = event.data,
        p = e?.payload;
      if (
        !e ||
        typeof e.type !== "string" ||
        !e.type.startsWith("anilink-player:") ||
        !p ||
        typeof p !== "object" ||
        Array.isArray(p)
      )
        return;
      if (
        (p.anilistId !== undefined && p.anilistId !== selection.animeId) ||
        (p.episodeNumber !== undefined &&
          p.episodeNumber !== selection.episode) ||
        (p.variant !== undefined && p.variant !== selection.variant)
      ) {
        setError(
          "The embedded player changed episode or audio. Use the room host controls to select the same episode for everyone.",
        );
        return;
      }
      if (e.type === "anilink-player:error") {
        setError(
          "AniLink reported a playback error. Try its server menu or choose another room provider.",
        );
        return;
      }
      if (
        ![
          "anilink-player:progress",
          "anilink-player:play",
          "anilink-player:pause",
          "anilink-player:ended",
        ].includes(e.type)
      )
        return;
      if (
        typeof p.position === "number" &&
        Number.isFinite(p.position) &&
        p.position >= 0 &&
        p.position <= 86400
      )
        last.current.position = p.position;
      if (e.type === "anilink-player:play") last.current.playing = true;
      if (["anilink-player:pause", "anilink-player:ended"].includes(e.type))
        last.current.playing = false;
      if (last.current.position === null) return;
      setActive(true);
      setError("");
      if (!isHost) return;
      if (
        e.type === "anilink-player:progress" &&
        performance.now() - last.current.sent < 1200
      )
        return;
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
          title={`${selection.title} — AniLink room player`}
          allow="autoplay; fullscreen; picture-in-picture; presentation"
          allowFullScreen
          referrerPolicy="origin"
        />
      </div>
      <div className="anilink-progress-panel">
        <div>
          <span className="telemetry-label">
            <Radio size={14} />
            HOST POSITION · MANUAL CATCH-UP
          </span>
          <strong>
            {telemetry
              ? `${time(position)} · ${!fresh ? "No recent update" : telemetry.playing === true ? "Playing" : telemetry.playing === false ? "Paused / ended" : "Playback state unknown"}`
              : isHost
                ? active
                  ? "Sharing your position…"
                  : "Waiting for player progress…"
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
              setError("");
            }}
          >
            <RefreshCw size={15} />
            Catch up to host
          </button>
        )}
        <p>
          Not automatic sync. Catch-up reloads your player at the host’s
          reported position; play and pause remain manual. Loading and network
          delay can cause drift.
        </p>
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
