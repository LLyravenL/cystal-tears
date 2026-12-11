import React, { useCallback, useEffect, useRef, useState } from "react";
import { Radio } from "lucide-react";
import { hostJumped, shouldSeek } from "./aniembed-sync.js";
import { anigatoCommandMessages, anigatoRoomTarget, anigatoSnapshot } from "./anigato-room-sync.js";

const MAX_TIME = 86400;

export default function AnigatoRoom({ src, selection, isHost, telemetry, onTelemetry }) {
  const frame = useRef(null);
  const local = useRef({ time: null, playing: null });
  const receivedAt = useRef(performance.now());
  const telemetryRef = useRef(telemetry);
  const previousTelemetry = useRef(null);
  const callback = useRef(onTelemetry);
  const publishAt = useRef(0);
  const lastSeekAt = useRef(null);
  const applying = useRef(false);
  const seekRevision = useRef(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  const origin = (() => { try { return new URL(src).origin; } catch { return ""; } })();
  callback.current = onTelemetry;
  telemetryRef.current = telemetry;

  const command = useCallback((name, data = {}) => {
    const target = frame.current?.contentWindow;
    if (!target || !origin) return;
    for (const message of anigatoCommandMessages(name, data)) {
      try { target.postMessage(message, origin); } catch { /* An unsupported command is a no-op. */ }
    }
  }, [origin]);

  const accept = useCallback((snapshot) => {
    if (!snapshot) return;
    const next = {
      time: snapshot.time === null ? local.current.time : snapshot.time,
      playing: snapshot.playing === null ? local.current.playing : snapshot.playing,
    };
    local.current = next;
    if (!isHost || next.time === null) return;
    const now = performance.now();
    if (now - publishAt.current < 1000) return;
    publishAt.current = now;
    callback.current?.({
      animeId: selection.animeId,
      episode: selection.episode,
      variant: selection.variant,
      time: Math.min(MAX_TIME, next.time),
      playing: next.playing,
    });
  }, [isHost, selection.animeId, selection.episode, selection.variant]);

  useEffect(() => {
    if (hostJumped(previousTelemetry.current, telemetry)) seekRevision.current++;
    previousTelemetry.current = telemetry;
    telemetryRef.current = telemetry;
    receivedAt.current = performance.now();
  }, [telemetry]);

  const handleLoad = () => {
    setReady(true);
    setError("");
    command("getState");
  };

  useEffect(() => {
    const onMessage = (event) => {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow) return;
      const message = typeof event.data === "string" ? (() => { try { return JSON.parse(event.data); } catch { return null; } })() : event.data;
      const eventName = String(message?.data?.event || message?.event || message?.name || message?.type || "").toLowerCase();
      if (eventName === "ready") {
        setReady(true);
        command("getState");
        return;
      }
      if (eventName === "error") {
        const detail = message?.data?.message || message?.message;
        if (typeof detail === "string") setError(detail);
        return;
      }
      accept(anigatoSnapshot(message));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [accept, command, origin]);

  useEffect(() => {
    if (!ready || isHost) return undefined;
    let cancelled = false;
    const sync = () => {
      const host = telemetryRef.current;
      if (!host || applying.current || cancelled) return;
      const target = anigatoRoomTarget(host, receivedAt.current);
      if (target === null) return;
      const forceSeek = seekRevision.current > 0;
      if (!shouldSeek({
        current: local.current.time,
        target,
        lastSeekAt: lastSeekAt.current,
        now: performance.now(),
        hostSeek: forceSeek,
      })) {
        if (host.playing !== null && host.playing !== local.current.playing) {
          command(host.playing ? "play" : "pause");
          local.current.playing = host.playing;
        }
        seekRevision.current = 0;
        return;
      }
      applying.current = true;
      const now = performance.now();
      lastSeekAt.current = now;
      command("seek", { time: target, currentTime: target });
      local.current.time = target;
      if (host.playing !== null && host.playing !== local.current.playing) {
        command(host.playing ? "play" : "pause");
        local.current.playing = host.playing;
      }
      seekRevision.current = 0;
      // Leave time for the iframe to report whether it understood the guessed command.
      window.setTimeout(() => { applying.current = false; }, 350);
    };
    sync();
    const timer = window.setInterval(sync, 900);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [command, isHost, ready]);

  return (
    <div className="aniembed-room anigato-room">
      <div className="aniembed-screen">
        <iframe
          ref={frame}
          src={src}
          title={`${selection.title} — best-effort synchronized AniGato room player`}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="origin"
          onLoad={handleLoad}
        />
      </div>
      <div className="aniembed-sync-status" aria-live="polite">
        <strong><Radio size={14} />{isHost ? "ANIGATO SYNC · HOST CONTROLS" : "ANIGATO SYNC · FOLLOWING HOST"}</strong>
        <span>{!ready ? "Connecting to Anigato…" : "Trying to follow host play, pause and position. The player may ignore unsupported commands."}</span>
        {!isHost && <small>Each browser may need one click to allow playback.</small>}
        {error && <small className="error-text" role="status">{error}</small>}
      </div>
    </div>
  );
}
