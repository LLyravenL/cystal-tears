import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Radio, SkipForward } from "lucide-react";
import { hostTarget, hostIsStalled, readAnigatoTime, ANIGATO_ORIGINS, FOLLOW_LEAD } from "./anigato-follow.js";

// Aston Martin (AniGato / 1337Embed) is a one-way player: it reports `time` and accepts no command.
// The room therefore runs in follow mode — the host watches normally and everyone else's frame is
// reloaded at the host's position with `?t=SECONDS` when they fall behind, gain ahead, or the host
// jumps. A guest can also press "Catch up" to do it by hand.
function behindLabel(target) {
  return target === null ? "your copy is not reporting" : "your own playback stays independent";
}

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(total % 60).padStart(2, "0")}`;
}

export default function AnigatoRoom({ src, selection, isHost, telemetry, onTelemetry }) {
  const frame = useRef(null);
  const local = useRef({ time: null, duration: null });
  const publishedAt = useRef(0);
  const previousTelemetry = useRef(null);
  const receivedAt = useRef(0);
  const latestTelemetry = useRef(null);
  const selectionRef = useRef(selection);
  const callback = useRef(onTelemetry);
  const [ready, setReady] = useState(false);
  const [stalled, setStalled] = useState(false);
  const [mount, setMount] = useState({ key: 0, at: null });
  selectionRef.current = selection;
  callback.current = onTelemetry;

  // The frame may answer from a host other than the one in its URL, so the whole known family is
  // trusted rather than `new URL(src).origin` alone.
  const allowed = useRef([...ANIGATO_ORIGINS]);
  // `t`, `start` and `time` are all names this platform has used for a start offset. The host we
  // point at may ignore some or all of them — see the fallback below — so every documented synonym
  // is sent and whichever is honoured takes effect. An ignored offset is indistinguishable from a
  // reload at zero, which is why this is not assumed to work.
  const startAt = mount.at === null ? null : Math.max(0, Math.round(mount.at));
  // Query synonyms and a hash fragment: a player that ignores one may read another, and a fragment
  // is handled by different code than a query string. This is the last shape available to us.
  const frameSrc = startAt === null
    ? src
    : `${src}${src.includes("?") ? "&" : "?"}t=${startAt}&start=${startAt}&time=${startAt}#t=${startAt}`;

  // A guest's clock when the frame stays quiet: reload offset + wall time since the load. Publishing
  // from this keeps a room working even against a host whose beats never arrive.
  const clockStart = useRef(null);
  const clockBase = useRef(0);

  // null: not tried yet. true: the host honours an offset. false: it does not, so the control is
  // switched off rather than restarting an episode every time it is pressed.
  const [steerable, setSteerable] = useState(null);
  const expectingStart = useRef(null);

  const publish = useCallback((time, duration, force = false) => {
    if (!isHost || time === null) return;
    const now = performance.now();
    if (!force && now - publishedAt.current < 1100) return;
    publishedAt.current = now;
    callback.current?.({
      animeId: selectionRef.current.animeId,
      episode: selectionRef.current.episode,
      variant: selectionRef.current.variant,
      time,
      playing: true,
      duration,
    });
  }, [isHost]);

  // Telemetry: a host jump means the host sought, which is the one case worth following quickly.
  useEffect(() => {
    const previous = latestTelemetry.current;
    setStalled(hostIsStalled(previous, telemetry));
    latestTelemetry.current = telemetry;
    receivedAt.current = Date.now();
  }, [telemetry]);

  useLayoutEffect(() => {
    const onMessage = (event) => {
      const data = readAnigatoTime(event, frame.current, allowed.current);
      if (!data) return;
      if (event.origin && !allowed.current.includes(event.origin)) {
        allowed.current = [...allowed.current, event.origin];
      }
      local.current = { time: data.time, duration: data.duration };
      // Anchor the local clock to the last real reading, so a quiet frame is still accountable.
      clockBase.current = data.time;
      clockStart.current = performance.now();
      // Did the host honour the offset we asked for on the last reload? Ten seconds of slack covers
      // the frame's own resume point and a poster that starts at zero before loading.
      if (expectingStart.current !== null) {
        const asked = expectingStart.current;
        setSteerable(data.time >= asked - 12);
        expectingStart.current = null;
      }
      if (isHost) { setReady(true); publish(data.time, data.duration); }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [isHost, publish]);

  // Host fallback: if the frame has not reported for a while, advance the clock we last heard from
  // so guests still have something to follow. Without this a silent frame means a silent room.
  useEffect(() => {
    if (!isHost) return undefined;
    const timer = setInterval(() => {
      if (clockStart.current === null) return;
      const elapsed = (performance.now() - clockStart.current) / 1000;
      publish(clockBase.current + elapsed, local.current.duration);
    }, 2500);
    return () => clearInterval(timer);
  }, [isHost, publish]);

  // Nothing reloads this frame on its own. A reload restarts the episode on hosts that ignore a
  // start offset, and even where it is honoured it costs a re-resolve and a few seconds of buffer,
  // so following is a deliberate act: the guest presses Catch up to host.
  const silent = !ready;
  // Read from the prop, not the ref: a ref written inside an effect never re-renders, so the label
  // would go stale between telemetry updates. Shown so a room that is not following says why.
  const targetLabel = isHost ? null : hostTarget(telemetry, receivedAt.current || Date.now());

  const catchUp = () => {
    const host = latestTelemetry.current;
    const target = hostTarget(host, receivedAt.current);
    expectingStart.current = Math.max(0, Math.round((target ?? 0) + FOLLOW_LEAD));
    setMount((previous) => ({ key: previous.key + 1, at: expectingStart.current }));
  };

  return (
    <div className="room-synced">
      <div className="room-synced-screen">
        <iframe
          ref={frame}
          key={`${selection.animeId}-${selection.episode}-${selection.variant}-${mount.key}`}
          src={frameSrc}
          title={`${selection.title} — following the host on Aston Martin`}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="origin"
          onLoad={() => setReady(true)}
        />
      </div>
      <div className="room-synced-status" aria-live="polite">
        <strong><Radio size={14} />{isHost ? "ASTON MARTIN · HOST" : "ASTON MARTIN · CHASING HOST"}</strong>
        <span>
          {isHost
            ? silent
              ? "Waiting for the player to report its position…"
              : "Your playback sets the position. This server accepts no commands, so guests catch up by reloading."
            : steerable === false
              ? "This server ignores a start offset, so catching up would restart the episode. Watch your own copy and use the room for chat."
              : stalled
                ? "The host has paused. Your player plays independently."
                : targetLabel === null
                  ? "Waiting for the host's position…"
                  : `Host is at ${formatTime(targetLabel)} and ${behindLabel(targetLabel)}. Nothing moves on its own — press Catch up when you want to.`}
        </span>
        {!isHost && steerable !== false && (
          <button type="button" className="room-catchup" onClick={catchUp}>
            <SkipForward size={12} />Catch up to host
          </button>
        )}
      </div>
    </div>
  );
}
