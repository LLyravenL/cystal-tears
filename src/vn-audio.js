import { useCallback, useEffect, useRef } from "react";
import { createVnYouTubeAudio, youtubeVideoId } from "./vn-youtube-audio.js";

// Independent VN audio, with the same iframe command technique as the collection.
export const VN_AUDIO_FADE_MS = 5000;
let current = null;
export function useNovelAudio(url, enabled) {
  const active = useRef(null);
  const stop = useCallback(() => active.current?.fadeOut() || Promise.resolve(), []);
  useEffect(() => {
    if (!url || !enabled) return undefined;
    current?.finish();
    const videoId = youtubeVideoId(url);
    const audio = videoId ? createVnYouTubeAudio(videoId) : new Audio(url);
    audio.loop = true;
    audio.volume = 0;
    let timer, startTimer, finished = false, outgoing = null, resolveStop;
    const hold = value => window.dispatchEvent(new window.CustomEvent("ct-vn-audio", { detail: value }));
    const fade = (end, done) => {
      clearInterval(timer);
      const start = audio.volume, at = Date.now();
      timer = setInterval(() => {
        const p = Math.min(1, (Date.now() - at) / VN_AUDIO_FADE_MS);
        audio.volume = start + (end - start) * p;
        if (p === 1) { clearInterval(timer); done?.(); }
      }, 30);
    };
    const handle = {
      finish() {
        if (finished) return;
        finished = true; clearInterval(timer); clearTimeout(startTimer);
        document.removeEventListener("pointerdown", retry);
        document.removeEventListener("keydown", retry);
        audio.removeEventListener("error", failed);
        audio.pause();
        audio.destroy?.();
        if (current === handle) { current = null; hold(false); }
        if (active.current === handle) active.current = null;
        resolveStop?.();
      },
      fadeOut() {
        if (finished) return Promise.resolve();
        if (outgoing) return outgoing;
        outgoing = new Promise(resolve => { resolveStop = resolve; });
        clearTimeout(startTimer);
        document.removeEventListener("pointerdown", retry);
        document.removeEventListener("keydown", retry);
        if (audio.volume <= 0) handle.finish();
        else fade(0, () => handle.finish());
        return outgoing;
      },
    };
    const failed = () => handle.finish();
    const play = () => {
      if (finished || outgoing) return;
      hold(true);
      audio.play().then(() => {
        if (finished || outgoing) { audio.pause(); return; }
        document.removeEventListener("pointerdown", retry);
        document.removeEventListener("keydown", retry);
        // Stay silent until the site's own music has faded down.
        startTimer = setTimeout(() => fade(.35), 450);
      }).catch(() => {
        if (finished || outgoing) return;
        hold(false);
        document.addEventListener("pointerdown", retry);
        document.addEventListener("keydown", retry);
      });
    };
    function retry() { play(); }
    current = handle; active.current = handle;
    audio.addEventListener("error", failed);
    play();
    return () => { handle.fadeOut(); };
  }, [url, enabled]);
  return stop;
}
