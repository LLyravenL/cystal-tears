import React, { useEffect, useMemo, useRef, useState } from "react";
import { Radio } from "lucide-react";
import { anigatoHostJumped, anigatoHostTarget, anigatoRoomTime, anigatoSourceAt } from "./anigato-room-sync.js";

export default function AnigatoRoom({ src, selection, isHost, telemetry, onTelemetry }) {
  const frame = useRef(null);
  const callback = useRef(onTelemetry);
  const lastPublished = useRef(0);
  const lastHostTelemetry = useRef(null);
  const initialGuestSync = useRef(false);
  const [guestStartAt, setGuestStartAt] = useState(() => !isHost ? anigatoHostTarget(telemetry) : null);
  const [frameReady, setFrameReady] = useState(false);

  const origin = (() => { try { return new URL(src).origin; } catch { return ""; } })();
  const frameSrc = useMemo(() => !isHost && Number.isFinite(guestStartAt)
    ? anigatoSourceAt(src, guestStartAt)
    : src, [src, guestStartAt, isHost]);
  callback.current = onTelemetry;

  useEffect(() => {
    if (isHost || !telemetry || !Number.isFinite(telemetry.time)) return;
    const target = anigatoHostTarget(telemetry);
    if (target === null) return;
    if (!initialGuestSync.current) {
      initialGuestSync.current = true;
      setGuestStartAt(target);
    } else if (anigatoHostJumped(lastHostTelemetry.current, telemetry)) {
      // The only documented way to seek the embed is its `t=` startup parameter.
      // Reload only after an explicit-sized host jump, never for its 5-second ticks.
      setGuestStartAt(target);
    }
    lastHostTelemetry.current = telemetry;
  }, [isHost, telemetry]);

  useEffect(() => {
    const receive = (event) => {
      const snapshot = anigatoRoomTime(event, frame.current, origin);
      if (!snapshot || !isHost) return;
      const now = Date.now();
      if (now - lastPublished.current < 350) return;
      lastPublished.current = now;
      callback.current?.({
        animeId: selection.animeId,
        episode: selection.episode,
        variant: selection.variant,
        time: snapshot.time,
        playing: snapshot.playing,
      });
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [isHost, origin, selection.animeId, selection.episode, selection.variant]);

  return (
    <div className="aniembed-room anigato-room">
      <div className="aniembed-screen">
        <iframe
          key={frameSrc}
          ref={frame}
          src={frameSrc}
          title={`${selection.title} — position-synced Anigato room player`}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="origin"
          onLoad={() => setFrameReady(true)}
        />
      </div>
      <div className="aniembed-sync-status" aria-live="polite">
        <strong><Radio size={14} />{isHost ? "ANIGATO POSITION · HOST" : "ANIGATO POSITION · FOLLOWING"}</strong>
        <span>{!frameReady ? "Connecting to Anigato…" : isHost
          ? "Room position updates use Anigato’s documented time events."
          : "Starts at the host’s latest position and reloads at that position after a host seek. Play and pause remain independent."}</span>
      </div>
    </div>
  );
}
