import React, { useEffect, useRef, useState } from "react";
import { Radio } from "lucide-react";
import { anixoGuestCommands, anixoHostTarget, anixoPlayerEvent } from "./anixo-room-sync.js";

export default function AnixoRoom({ src, selection, isHost, telemetry, onTelemetry, onEpisodeEnded }) {
  const frame = useRef(null);
  const onTelemetryRef = useRef(onTelemetry);
  const onEndedRef = useRef(onEpisodeEnded);
  const lastGuestSync = useRef("");
  const endedEpisode = useRef("");
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const origin = (() => { try { return new URL(src).origin; } catch { return ""; } })();
  onTelemetryRef.current = onTelemetry;
  onEndedRef.current = onEpisodeEnded;

  useEffect(() => {
    const receive = (event) => {
      const playerEvent = anixoPlayerEvent(event, frame.current, origin);
      if (!playerEvent) return;
      if (playerEvent.type === "ended") {
        const episodeKey = `${selection.animeId}:${selection.episode}`;
        if (isHost && endedEpisode.current !== episodeKey) {
          endedEpisode.current = episodeKey;
          onEndedRef.current?.();
        }
        return;
      }
      if (isHost) {
        onTelemetryRef.current?.({
          animeId: selection.animeId,
          episode: selection.episode,
          variant: selection.variant,
          time: playerEvent.time,
          playing: true,
        });
      }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [isHost, origin, selection.animeId, selection.episode, selection.variant]);

  useEffect(() => {
    if (isHost || !ready || !telemetry || !Number.isFinite(telemetry.time)) return;
    const stamp = `${telemetry.updatedAt}:${telemetry.time}:${telemetry.playing}`;
    if (lastGuestSync.current === stamp) return;
    lastGuestSync.current = stamp;
    const target = anixoHostTarget(telemetry);
    if (target === null || !frame.current?.contentWindow || !origin) return;
    for (const command of anixoGuestCommands(target)) {
      try { frame.current.contentWindow.postMessage(command, origin); } catch { /* No documented command endpoint; ignore rejection. */ }
    }
    setMessage("Trying to start at the host’s reported position; Anixo may ignore the commands.");
  }, [isHost, origin, ready, telemetry]);

  return (
    <div className="aniembed-room anixo-room">
      <div className="aniembed-screen">
        <iframe
          ref={frame}
          src={src}
          title={`${selection.title} — best-effort Anixo room player`}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => { setReady(true); setMessage(""); }}
        />
      </div>
      <div className="aniembed-sync-status" aria-live="polite">
        <strong><Radio size={14} />{isHost ? "ANIXO SYNC · HOST" : "ANIXO SYNC · BEST EFFORT"}</strong>
        <span>{!ready ? "Connecting to Anixo…" : isHost
          ? "Sharing the timestamp when Anixo reports playback start; episode end advances the room."
          : message || "Waiting for the host’s Anixo playback event. The embed may ignore the sync attempt."}</span>
      </div>
    </div>
  );
}
