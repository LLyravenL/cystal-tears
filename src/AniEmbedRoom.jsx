import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Radio } from "lucide-react";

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
  const [tick, setTick] = useState(0);
  callback.current = onTelemetry;
  selectionRef.current = selection;

  const playerOrigin = (() => {
    try { return new URL(src).origin; } catch { return ""; }
  })();

  useEffect(() => {
    received.current = performance.now();
  }, [telemetry?.updatedAt, telemetry?.serverTime]);

  const sendCommand = useCallback((name, data = {}) => {
    if (!frame.current?.contentWindow || !playerOrigin) return Promise.reject(new Error("AniEmbed player is not ready."));
    const id = requestId();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.current.delete(id);
        reject(new Error(`AniEmbed did not respond to ${name}.`));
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
      setError(e.message || "Could not read AniEmbed playback state.");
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
        else request.reject(new Error(typeof message.data?.error === "string" ? message.data.error : `AniEmbed ${request.name} command failed.`));
        return;
      }
      if (message.name === "ready") {
        void requestState();
        return;
      }
      if (message.name === "error") {
        const detail = message.data?.message || message.data?.error;
        setError(typeof detail === "string" ? detail : "AniEmbed reported a playback error.");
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
        request.reject(new Error("AniEmbed room player was closed."));
      }
      pending.current.clear();
    };
  }, [acceptSnapshot, playerOrigin, requestState]);

  // The provider emits ready, but load is a useful fallback if that event arrived before our listener.
  const handleLoad = () => { void requestState(); };

  useEffect(() => {
    if (!ready || isHost || !telemetry || applying.current) return;
    const age = Math.max(0, (telemetry.serverTime - telemetry.updatedAt) / 1000) +
      (performance.now() - received.current) / 1000;
    const target = telemetry.time + (telemetry.playing === true ? age : 0);
    let cancelled = false;
    applying.current = true;
    (async () => {
      try {
        const current = local.current;
        if (current.time === null || Math.abs(current.time - target) > 1.75)
          await sendCommand("seek", { time: Math.min(MAX_TIME, target) });
        if (cancelled) return;
        if (telemetry.playing === true && local.current.playing !== true)
          await sendCommand("play");
        else if (telemetry.playing === false && local.current.playing !== false)
          await sendCommand("pause");
        if (!cancelled) setError("");
      } catch (e) {
        if (!cancelled) setError(e.message || "Could not follow the host’s AniEmbed playback.");
      } finally {
        applying.current = false;
      }
    })();
    return () => { cancelled = true; };
  }, [ready, isHost, telemetry, sendCommand, tick]);

  useEffect(() => {
    const timer = setInterval(() => setTick((value) => value + 1), 3000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="aniembed-room">
      <div className="aniembed-screen">
        <iframe
          ref={frame}
          src={src}
          title={`${selection.title} — synchronized AniEmbed room player`}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={handleLoad}
        />
      </div>
      <div className="aniembed-sync-status" aria-live="polite">
        <strong><Radio size={14} />{isHost ? "ANIEMBED SYNC · HOST CONTROLS" : "ANIEMBED SYNC · FOLLOWING HOST"}</strong>
        <span>{!ready ? "Connecting to AniEmbed…" : isHost ? "Your player controls the room. Progress updates automatically." : "Play, pause and position follow the room host."}</span>
        {!isHost && <small>Each browser may need one click to allow playback.</small>}
        {error && <small className="error-text" role="status">{error}</small>}
      </div>
    </div>
  );
}
