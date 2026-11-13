import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Music2, X } from "lucide-react";

let api;
function youtubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (api) return api;
  api = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { api = null; reject(new Error("YouTube timed out")); }, 15000);
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { clearTimeout(timeout); previous?.(); resolve(window.YT); };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => { clearTimeout(timeout); api = null; reject(new Error("YouTube could not be loaded")); };
    document.head.appendChild(script);
  });
  return api;
}

export default forwardRef(function NovelSoundtrack({ track, title }, ref) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const host = useRef(null), player = useRef(null), timer = useRef(null), delay = useRef(null);
  const pending = useRef(null), leaving = useRef(false);
  const hold = (value) => window.dispatchEvent(new window.CustomEvent("ct-vn-audio", { detail: value }));
  const cancelFade = () => { clearInterval(timer.current); clearTimeout(delay.current); pending.current?.(); pending.current = null; };
  const fade = (end, done) => {
    cancelFade();
    const p = player.current;
    if (!p?.getVolume) { done?.(); return; }
    const start = p.getVolume(), at = Date.now();
    timer.current = setInterval(() => {
      const progress = Math.min(1, (Date.now() - at) / 600);
      p.setVolume(Math.round(start + (end - start) * progress));
      if (progress === 1) { clearInterval(timer.current); done?.(); }
    }, 40);
  };
  const stop = () => new Promise(resolve => {
    leaving.current = true;
    fade(0, () => { player.current?.pauseVideo?.(); hold(false); leaving.current = false; resolve(); });
    pending.current = resolve;
  });
  useImperativeHandle(ref, () => ({ stop }));

  useEffect(() => {
    if (!open || !track) return undefined;
    let live = true;
    setNote("Loading YouTube…");
    youtubeApi().then(YT => {
      if (!live || !host.current) return;
      const mount = document.createElement("div");
      host.current.appendChild(mount);
      player.current = new YT.Player(mount, {
        host: "https://www.youtube-nocookie.com",
        width: "100%", height: "200", videoId: track.videoId,
        playerVars: { playsinline: 1, rel: 0, origin: window.location.origin },
        events: {
          onReady: event => { if (!live) return; event.target.setVolume(0); event.target.playVideo(); setNote("Press play if your browser blocks playback."); },
          onStateChange: event => {
            if (!live) return;
            if (event.data === 1 && !leaving.current) {
              event.target.setVolume(0);
              hold(true); setNote("Playing · use YouTube controls to pause");
              cancelFade();
              delay.current = setTimeout(() => fade(35), 450);
            } else if (event.data === 2 || event.data === 0) {
              cancelFade(); hold(false); setNote(event.data === 0 ? "Track finished" : "Paused");
            }
          },
          onError: () => { if (live) { cancelFade(); hold(false); setNote("This upload cannot play here. Try its YouTube link below."); } },
        },
      });
    }).catch(() => { if (live) setNote("YouTube could not load. Use the link below or try again later."); });
    return () => {
      live = false; cancelFade(); player.current?.destroy?.(); player.current = null; hold(false);
    };
  }, [open, track]);

  if (!track) return null;
  return <>
    <button type="button" className="tp-btn" aria-expanded={open} aria-controls="vn-soundtrack" onClick={() => {
      if (open) stop().then(() => setOpen(false)); else setOpen(true);
    }}><Music2 size={14} /><span>{open ? "Close soundtrack" : "Listen to soundtrack"}</span></button>
    {open && <aside id="vn-soundtrack" className="tp-soundtrack" aria-label={`${title} soundtrack`}>
      <header><div><small>ON THE TURNTABLE</small><strong>{track.name}</strong></div><button type="button" aria-label="Close soundtrack" onClick={() => stop().then(() => setOpen(false))}><X size={15} /></button></header>
      <div ref={host} className="tp-soundtrack-video" />
      <p role="status">{note}</p>
      <a href={`https://www.youtube.com/watch?v=${track.videoId}`} target="_blank" rel="noreferrer">Soundtrack upload on YouTube ↗</a>
    </aside>}
  </>;
});
