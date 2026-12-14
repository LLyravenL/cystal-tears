import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Radio } from "lucide-react";
import { hostJumped, shouldSeek } from "./aniembed-sync.js";
import { anipmUrl, createAnipmClient, isAnipmOrigin, readAnipmMessage } from "./anipm-sync.js";

// Pagani (ani.pm) publishes a real player API, so unlike the other third-party servers this room
// player is genuinely synchronized: the host's play, pause, seek and episode all reach the guests
// as commands, and the guest body pushes any local drift back in line.
export default function AnipmRoom({ selection, isHost, telemetry, onTelemetry }) {
  const { animeId: id, episode, variant } = selection;
  const frame = useRef(null);
  const client = useRef(null);
  const local = useRef({ time: null, playing: null });
  const latestTelemetry = useRef(null);
  const hostSeekRevision = useRef(0);
  const lastSeekAt = useRef(null);
  const applying = useRef(false);
  const publishedAt = useRef(0);
  const handshaken = useRef(false);
  const callback = useRef(onTelemetry);
  const selectionRef = useRef(selection);
  const [ready, setReady] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");
  const [seek, setSeek] = useState(null); // a host seek remounts the frame at ?start=
  callback.current = onTelemetry;
  selectionRef.current = selection;

  const src = anipmUrl(id, episode, variant, seek !== null ? { start: Math.max(0, Math.round(seek)) } : {});

  if (!client.current) client.current = createAnipmClient(frame);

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

  const accept = useCallback((state, eventName = "", force = false) => {
    const snapshot = state && typeof state === "object" && "paused" in state ? state : state?.state;
    if (!snapshot || typeof snapshot.currentTime !== "number") return;
    const next = {
      time: Number.isFinite(snapshot.currentTime) ? snapshot.currentTime : local.current.time,
      playing: typeof snapshot.paused === "boolean" ? !snapshot.paused : local.current.playing,
    };
    if (eventName === "play" || eventName === "playing" || eventName === "ready") next.playing = true;
    if (eventName === "pause" || eventName === "ended") next.playing = false;
    local.current = next;
    if (isHost) publishHost(next, force || eventName !== "timeupdate");
  }, [isHost, publishHost]);

  const handshake = useCallback(async () => {
    if (handshaken.current) return;
    handshaken.current = true;
    try {
      const result = await client.current.send("hello");
      setReady(true);
      setError("");
      accept(result?.state ?? result, "hello", true);
    } catch (e) {
      handshaken.current = false;
      setError(e.message || "The ani.pm player did not answer.");
    }
  }, [accept]);

  // If the API never answers, say so plainly instead of sitting on "Connecting…" forever — that is
  // exactly how a silently failed origin check used to look. The stream keeps playing either way.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!handshaken.current) setError("This player is not answering the room API, so guests can only watch independently.");
    }, 12000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (hostJumped(latestTelemetry.current, telemetry)) hostSeekRevision.current += 1;
    latestTelemetry.current = telemetry;
  }, [telemetry]);

  // Every message from the frame: replies settle the client, events feed the room.
  useLayoutEffect(() => {
    const onMessage = (event) => {
      const message = readAnipmMessage(event, frame.current);
      if (!message) return;
      // The frame may have redirected (ani.pm -> anipm.pk); pin to whichever host answered.
      if (isAnipmOrigin(event.origin)) client.current.pin(event.origin);
      if (message.kind === "reply") { client.current.settle(message); return; }
      const { event: name, data } = message;
      if (!name) return;
      if (name === "loaded") { void handshake(); return; }
      if (name === "ready") { setReady(true); setBlocked(false); }
      if (name === "autoplayblocked") { setBlocked(true); return; }
      if (name === "error") {
        setError(data?.message || "The ani.pm player reported an error.");
        return;
      }
      if (name === "ended" && isHost) {
        callback.current?.({ animeId: selectionRef.current.animeId, episode: selectionRef.current.episode, variant: selectionRef.current.variant, ended: true });
      }
      accept(data, name);
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      client.current.close();
    };
  }, [accept, handshake, isHost]);

  // The embed posts `loaded` when its document is up; the iframe's own load is the fallback.
  const handleLoad = () => { void handshake(); };

  // A long loop asks the frame for its clock. Host: publish. Guest: follow.
  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      if (cancelled) return;
      if (!handshaken.current) return;
      if (isHost) {
        try { accept(await client.current.send("getState")); } catch { /* a host miss is not worth an error banner */ }
        return;
      }
      const host = latestTelemetry.current;
      if (!host || applying.current) {
        try { accept(await client.current.send("getState")); } catch {}
        return;
      }
      const age = Math.max(0, (host.serverTime - host.updatedAt) / 1000) + Math.max(0, performance.now() - (host.receivedAt || performance.now())) / 1000;
      const target = Math.min(86400, host.time + (host.playing === true ? age : 0));
      const hostSeek = hostSeekRevision.current > 0;
      applying.current = true;
      try {
        if (shouldSeek({ current: local.current.time, target, lastSeekAt: lastSeekAt.current, now: performance.now(), hostSeek })) {
          lastSeekAt.current = performance.now();
          const result = await client.current.send("seek", { time: target });
          if (!cancelled) accept(result);
        }
        if (hostSeekRevision.current === hostSeekRevision.current) hostSeekRevision.current = 0;
        if (host.playing === true && local.current.playing !== true) {
          const result = await client.current.send("play");
          if (!cancelled) accept(result);
        } else if (host.playing === false && local.current.playing !== false) {
          const result = await client.current.send("pause");
          if (!cancelled) accept(result);
        }
        if (!cancelled) setError("");
      } catch (e) {
        if (!cancelled) setError(e.message || "Could not follow the host's ani.pm playback.");
      } finally {
        applying.current = false;
      }
    };
    const timer = setInterval(tick, isHost ? 1200 : 1000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [accept, isHost]);

  return (
    <div className="aniembed-room">
      <div className="aniembed-screen">
        <iframe
          ref={frame}
          key={`${id}-${episode}-${variant}-${seek ?? "live"}`}
          src={src}
          title={`${selection.title} — synchronized ani.pm room player`}
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media; screen-wake-lock"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={handleLoad}
        />
      </div>
      <div className="aniembed-sync-status" aria-live="polite">
        <strong><Radio size={14} />{isHost ? "ANI.PM SYNC · HOST CONTROLS" : "ANI.PM SYNC · FOLLOWING HOST"}</strong>
        <span>
          {!ready
            ? "Connecting to ani.pm…"
            : isHost
              ? "Your play, pause, seek and episode changes drive the room."
              : "Play, pause and position follow the room host."}
        </span>
        {blocked && <small>Your browser needs one click in the player to allow sound.</small>}
        {error && <small className="error-text" role="status">{error}</small>}
      </div>
    </div>
  );
}
