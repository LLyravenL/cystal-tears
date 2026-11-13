import { useEffect } from "react";

// Optional licensed soundtrack assets. No walkthrough audio is used as background music.
// Retain ownership of the site-music hold until the outgoing track is silent.
let current = null;
export function useNovelAudio(url, enabled) {
  useEffect(() => {
    if (!url || !enabled) return undefined;
    current?.stop();
    const audio = new Audio(url);
    audio.loop = true;
    audio.volume = 0;
    let timer;
    let stopped = false;
    const hold = (value) => window.dispatchEvent(new window.CustomEvent("ct-vn-audio", { detail: value }));
    const fade = (end, done) => {
      clearInterval(timer);
      const start = audio.volume, at = Date.now();
      timer = setInterval(() => {
        const p = Math.min(1, (Date.now() - at) / 600);
        audio.volume = start + (end - start) * p;
        if (p === 1) { clearInterval(timer); done?.(); }
      }, 30);
    };
    const handle = { stop() {
      stopped = true; clearInterval(timer); audio.pause();
      if (current === handle) { current = null; hold(false); }
    } };
    current = handle;
    hold(true);
    // Let the main soundtrack fade down before bringing this track in.
    const startTimer = setTimeout(() => {
      audio.play().then(() => { if (!stopped) fade(.35); else audio.pause(); }).catch(() => handle.stop());
    }, 450);
    return () => {
      clearTimeout(startTimer);
      stopped = true;
      fade(0, () => handle.stop());
    };
  }, [url, enabled]);
}
