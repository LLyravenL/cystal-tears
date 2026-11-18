import { useCallback, useEffect, useRef } from "react";
import { takeVnYouTubeAudio, youtubeVideoId } from "./vn-youtube-audio.js";

// Independent VN audio, with the same iframe command technique as the collection.
export const VN_AUDIO_FADE_MS = 5000;
export const VN_GO_FADE_MS = 2500;
let current = null;
// Start the existing detached fade, but never make navigation wait for its promise.
export function navigateWithAudioFade(stop, navigate) {
  void stop();
  navigate();
}
export function useNovelAudio(url, enabled) {
  const active = useRef(null);
  const stop = useCallback((duration) => active.current?.fadeOut(duration) || Promise.resolve(), []);
  useEffect(() => {
    if (!url || !enabled) return undefined;
    current?.finish();
    const videoId = youtubeVideoId(url);
    const audio = videoId ? takeVnYouTubeAudio(videoId) : new Audio(url);
    audio.loop = true;
    audio.volume = 0;
    let timer, startTimer, finished = false, outgoing = null, resolveStop;
    const hold = value => window.dispatchEvent(new window.CustomEvent("ct-vn-audio", { detail: value }));
    const fade = (end, done, duration = VN_AUDIO_FADE_MS) => {
      clearInterval(timer);
      const start = audio.volume, at = Date.now();
      timer = setInterval(() => {
        const p = Math.min(1, (Date.now() - at) / duration);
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
      fadeOut(duration = VN_AUDIO_FADE_MS) {
        if (finished) return Promise.resolve();
        if (outgoing) return outgoing;
        outgoing = new Promise(resolve => { resolveStop = resolve; });
        clearTimeout(startTimer);
        document.removeEventListener("pointerdown", retry);
        document.removeEventListener("keydown", retry);
        if (audio.volume <= 0) handle.finish();
        else fade(0, () => handle.finish(), duration);
        return outgoing;
      },
    };
    const failed = () => handle.finish();
    const play = () => {
      if (finished || outgoing) return;
      const heldAt = Date.now();
      hold(true);
      audio.play().then(() => {
        if (finished || outgoing) { audio.pause(); return; }
        document.removeEventListener("pointerdown", retry);
        document.removeEventListener("keydown", retry);
        // Count loading time toward the site-music handoff rather than adding
        // another fixed pause after YouTube finally confirms playback.
        const remaining = Math.max(0, 450 - (Date.now() - heldAt));
        if (remaining) startTimer = setTimeout(() => fade(.35), remaining);
        else fade(.35);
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
