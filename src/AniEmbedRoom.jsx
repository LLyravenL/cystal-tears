import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Radio } from "lucide-react";
import { hostJumped, shouldSeek, HOST_SEEK_GAP } from "./room-sync.js";

const MAX_TIME = 86400;
const EVENT_NAMES = new Set(["ready", "progress", "play", "pause", "seeked", "ended", "error", "command-result"]);

function finiteTime(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= MAX_TIME
    ? value
    : null;
}

function snapshotFrom(data, eventName = "") {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const state = data.state && typeof data.state === "object" ? data.state : data;
  const time = finiteTime(state.time) ?? finiteTime(state.currentTime) ?? finiteTime(state.position);
  let playing = typeof state.playing === "boolean" ? state.playing
    : typeof state.isPlaying === "boolean" ? state.isPlaying
      : typeof state.paused === "boolean" ? !state.paused
        : typeof state.isPaused === "boolean" ? !state.isPaused
          : typeof state.status === "string" ? state.status.toLowerCase() === "playing" ? true : ["paused", "ended"].includes(state.status.toLowerCase()) ? false : null
            : null;
  if (eventName === "play") playing = true;
  if (eventName === "pause" || eventName === "ended") playing = false;
  if (time === null && playing === null) return null;
  return { time, playing };
}

function requestId() {
  return globalThis.crypto?.randomUUID?.() || `ct-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function AniEmbedRoom({ src, selection, isHost, telemetry, onTelemetry }) {
  const frame = useRef(null);
  const pending = useRef(new Map());
  const local = useRef({ time: null, playing: null });
  const received = useRef(performance.now());
  const publishedAt = useRef(0);
  const applying = useRef(false);
  const isReady = useRef(false);
  const callback = useRef(onTelemetry);
  const selectionRef = useRef(selection);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const latestTelemetry = useRef(null);
  const hostSeekRevision = useRef(0);
  const lastSeekAt = useRef(null);
  callback.current = onTelemetry;
  selectionRef.current = selection;

  const playerOrigin = (() => {
    try { return new URL(src).origin; } catch { return ""; }
  })();

  useEffect(() => {
    if (hostJumped(latestTelemetry.current, telemetry, HOST_SEEK_GAP)) hostSeekRevision.current += 1;
    latestTelemetry.current = telemetry;
    received.current = performance.now();
  }, [telemetry]);

  const sendCommand = useCallback((name, data = {}) => {
    if (!frame.current?.contentWindow || !playerOrigin) return Promise.reject(new Error("The player is not ready yet."));
    const id = requestId();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.current.delete(id);
        reject(new Error(`The player did not respond to ${name}.`));
      }, 6000);
      pending.current.set(id, { resolve, reject, timer, name });
      try {
        frame.current.contentWindow.postMessage({ source: "aniembed", version: 1, type: "command", name, requestId: id, data }, playerOrigin);
      } catch (e) {
        clearTimeout(timer);
        pending.current.delete(id);
        reject(e);
      }
    });
  }, [playerOrigin]);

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

  const acceptSnapshot = useCallback((snapshot, eventName = "", forcePublish = false) => {
    if (!snapshot) return;
    const next = {
      time: snapshot.time === null ? local.current.time : snapshot.time,
      playing: snapshot.playing === null ? local.current.playing : snapshot.playing,
    };
    local.current = next;
    if (isHost && next.time !== null) publishHost(next, forcePublish);
  }, [isHost, publishHost]);

  const requestState = useCallback(async () => {
    if (isReady.current) return;
    isReady.current = true;
    setReady(true);
    try {
      const state = await sendCommand("getState");
      acceptSnapshot(snapshotFrom(state));
      setError("");
    } catch (e) {
      setError(e.message || "Could not read the player’s position.");
    }
  }, [acceptSnapshot, sendCommand]);

  useLayoutEffect(() => {
    const onMessage = (event) => {
      if (event.origin !== playerOrigin || event.source !== frame.current?.contentWindow) return;
      const message = event.data;
      if (!message || message.source !== "aniembed" || (message.version !== undefined && message.version !== 1) || !EVENT_NAMES.has(message.name)) return;

      if (message.name === "command-result") {
        const request = message.requestId && pending.current.get(message.requestId);
        if (!request) return;
        clearTimeout(request.timer);
        pending.current.delete(message.requestId);
        if (message.data?.ok) request.resolve(message.data.state ?? message.data);
        else request.reject(new Error(typeof message.data?.error === "string" ? message.data.error : `The player did not accept ${request.name}.`));
        return;
      }
      if (message.name === "ready") {
        void requestState();
        return;
      }
      if (message.name === "error") {
        const detail = message.data?.message || message.data?.error;
        setError(typeof detail === "string" ? detail : "The player reported a playback error.");
        return;
      }
      if (["progress", "play", "pause", "seeked", "ended"].includes(message.name)) {
        const snapshot = snapshotFrom(message.data, message.name);
        acceptSnapshot(snapshot, message.name, message.name !== "progress");
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      for (const request of pending.current.values()) {
        clearTimeout(request.timer);
        request.reject(new Error("The room player was closed."));
      }
      pending.current.clear();
    };
  }, [acceptSnapshot, playerOrigin, requestState]);

  // The provider emits ready, but load is a useful fallback if that event arrived before our listener.
  const handleLoad = () => { void requestState(); };

  // A long-running loop reads the latest host state. Telemetry arriving while a command
  // is in flight must not cancel that command and strand the guest between seek and play.
  useEffect(() => {
    if (!ready || isHost) return;
    let cancelled = false;
    const sync = async () => {
      const host = latestTelemetry.current;
      if (!host || applying.current || cancelled) return;
      const age = Math.max(0, (host.serverTime - host.updatedAt) / 1000) +
        Math.max(0, performance.now() - received.current) / 1000;
      const target = Math.min(MAX_TIME, host.time + (host.playing === true ? age : 0));
      const seekRevision = hostSeekRevision.current;
      const hostSeek = seekRevision > 0;
      applying.current = true;
      try {
        if (shouldSeek({ current: local.current.time, target, lastSeekAt: lastSeekAt.current, now: performance.now(), hostSeek })) {
          lastSeekAt.current = performance.now();
          const result = await sendCommand("seek", { time: target });
          if (cancelled) return;
          acceptSnapshot(snapshotFrom(result));
        }
        if (seekRevision === hostSeekRevision.current) hostSeekRevision.current = 0;
        if (cancelled) return;
        // The host may have changed state while the seek was in flight.
        const playing = latestTelemetry.current?.playing;
        if (playing === true && local.current.playing !== true) {
          const result = await sendCommand("play");
          if (!cancelled) acceptSnapshot(snapshotFrom(result));
        } else if (playing === false && local.current.playing !== false) {
          const result = await sendCommand("pause");
          if (!cancelled) acceptSnapshot(snapshotFrom(result));
        }
        if (!cancelled) setError("");
      } catch (e) {
        if (!cancelled) setError(e.message || "Could not follow the host’s playback.");
      } finally {
        applying.current = false;
      }
    };
    void sync();
    const timer = setInterval(sync, 1000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [ready, isHost, sendCommand, acceptSnapshot]);

  return (
    <div className="room-synced">
      <div className="room-synced-screen">
        <iframe
          ref={frame}
          src={src}
          title={`${selection.title} — synchronized ${selection.provider === "porsche" ? "Porsche" : "McLaren"} room player`}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={handleLoad}
        />
      </div>
      <div className="room-synced-status" aria-live="polite">
        <strong><Radio size={14} />{(selection.provider === "porsche" ? "PORSCHE SYNC" : "MCLAREN SYNC") + (isHost ? " · HOST CONTROLS" : " · FOLLOWING HOST")}</strong>
        <span>{!ready ? "Connecting to the room player…" : isHost ? "Your player controls the room. Progress updates automatically." : "Play, pause and position follow the room host."}</span>
        {!isHost && <small>Each browser may need one click to allow playback.</small>}
        {error && <small className="error-text" role="status">{error}</small>}
      </div>
    </div>
  );
}
