import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Radio } from "lucide-react";
import { hostJumped, shouldSeek, HOST_SEEK_GAP } from "./room-sync.js";
import { anixoSnapshot, anixoUrl, isAnixoOrigin, readAnixoMessage, ANIXO_ORIGINS } from "./anixo-sync.js";

// Koenigsegg (anixo.buzz) both reports its clock and accepts commands, so its room is genuinely
// synchronized: the host's play, pause and position drive the room, and a guest corrects only when
// it has drifted far enough to matter. Commands go to the frame's own origin and nowhere else.
export default function KoenigseggRoom({ selection, isHost, telemetry, onTelemetry }) {
  const { animeId: id, episode, variant } = selection;
  const frame = useRef(null);
  const local = useRef({ time: null, playing: null });
  const latestTelemetry = useRef(null);
  const receivedAt = useRef(0);
  const hostSeekRevision = useRef(0);
  const lastSeekAt = useRef(null);
  const applying = useRef(false);
  const publishedAt = useRef(0);
  const buffering = useRef(false);
  const bufferingSince = useRef(0);
  const callback = useRef(onTelemetry);
  const selectionRef = useRef(selection);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  callback.current = onTelemetry;
  selectionRef.current = selection;

  const src = anixoUrl(id, episode, variant);
  // Pin to whichever host actually answers; until then a command goes out unscoped, and its payload
  // is nothing but a play/pause/seek instruction, so an unscoped first send leaks nothing.
  const pinned = useRef("");
  const allowed = useRef([...ANIXO_ORIGINS]);

  const send = useCallback((payload) => {
    if (!frame.current?.contentWindow) return;
    try { frame.current.contentWindow.postMessage(payload, pinned.current || "*"); } catch { /* a dead frame settles below */ }
  }, []);

  const publishHost = useCallback((snapshot, force = false) => {
    if (!isHost || !snapshot || snapshot.time === null) return;
    const now = performance.now();
    if (!force && now - publishedAt.current < 1100) return;
    publishedAt.current = now;
    callback.current?.({
      animeId: selectionRef.current.animeId,
      episode: selectionRef.current.episode,
      variant: selectionRef.current.variant,
      time: snapshot.time,
      playing: snapshot.playing,
    });
  }, [isHost]);

  const accept = useCallback((state, name = "", force = false) => {
    const snapshot = anixoSnapshot(state, name);
    if (!snapshot) return;
    const next = {
      time: snapshot.time === null ? local.current.time : snapshot.time,
      playing: snapshot.playing === null ? local.current.playing : snapshot.playing,
    };
    local.current = next;
    if (isHost) publishHost(next, force || name !== "timeupdate");
  }, [isHost, publishHost]);

  useEffect(() => {
    if (hostJumped(latestTelemetry.current, telemetry, HOST_SEEK_GAP)) hostSeekRevision.current += 1;
    latestTelemetry.current = telemetry;
    receivedAt.current = Date.now();
  }, [telemetry]);

  useLayoutEffect(() => {
    const onMessage = (event) => {
      const message = readAnixoMessage(event, frame.current, allowed.current);
      if (!message) return;
      if (isAnixoOrigin(event.origin)) {
        pinned.current = event.origin;
        if (!allowed.current.includes(event.origin)) allowed.current = [...allowed.current, event.origin];
      }
      if (message.name === "ready") { setReady(true); setError(""); return; }
      if (message.name === "seeking" || message.name === "error") {
        buffering.current = message.name === "seeking";
        bufferingSince.current = performance.now();
        if (message.name === "error") setError("The player reported a playback error.");
        return;
      }
      if (message.name === "seeked") buffering.current = false;
      setReady(true);
      accept(event.data, message.name);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [accept]);

  // Host: ask for a snapshot on a slow loop in case a beat is missed. Guest: follow play/pause at
  // once, and correct the position only once it has drifted past the limit.
  // A room that hears nothing should say that rather than appear merely out of step.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!ready) setError("This player is not answering the room yet. Guests can watch independently.");
    }, 14000);
    return () => clearTimeout(timer);
  }, [ready]);

  useEffect(() => {
    if (!ready) return undefined;
    const tick = () => {
      if (isHost) {
        send({ command: "getStatus" });
        return;
      }
      const host = latestTelemetry.current;
      if (!host || applying.current) return;
      // Never act on a reading that is still in flight: reacting to a half-arrived update is what
      // makes a guest seek somewhere the host has already left.
      if (Date.now() - (receivedAt.current || 0) < 250) return;
      const age = Math.max(0, (host.serverTime - host.updatedAt) / 1000) + Math.max(0, (Date.now() - (receivedAt.current || Date.now())) / 1000);
      const target = Math.min(86400, host.time + (host.playing === true ? age : 0));
      const hostSeek = hostSeekRevision.current > 0;
      applying.current = true;
      // Transport first: a pause the guest is missing should not wait behind a position check.
      if (host.playing === true && local.current.playing !== true) send({ command: "play" });
      else if (host.playing === false && local.current.playing !== false) send({ command: "pause" });
      const stillBuffering = buffering.current && performance.now() - bufferingSince.current < 20000;
      if (shouldSeek({ current: local.current.time, target, lastSeekAt: lastSeekAt.current, now: performance.now(), hostSeek, buffering: stillBuffering })) {
        lastSeekAt.current = performance.now();
        // Trust the instruction rather than waiting to be told it happened. Without this the next
        // tick still reads the old position and fires the same seek again, and again.
        local.current = { ...local.current, time: target };
        send({ command: "seek", time: Math.round(target) });
      }
      if (hostSeek) hostSeekRevision.current = 0;
      applying.current = false;
    };
    const timer = setInterval(tick, isHost ? 2000 : 1000);
    return () => clearInterval(timer);
  }, [isHost, ready, send]);

  return (
    <div className="room-synced">
      <div className="room-synced-screen">
        <iframe
          ref={frame}
          src={src}
          title={`${selection.title} — synchronized Koenigsegg room player`}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => setReady(true)}
        />
      </div>
      <div className="room-synced-status" aria-live="polite">
        <strong><Radio size={14} />{isHost ? "KOENIGSEGG SYNC · HOST CONTROLS" : "KOENIGSEGG SYNC · FOLLOWING HOST"}</strong>
        <span>
          {isHost
            ? "Your play, pause and position set the room."
            : "Play and pause follow the host at once. Position corrects only when it has drifted."}
        </span>
        {error && <small className="error-text" role="status">{error}</small>}
      </div>
    </div>
  );
}
