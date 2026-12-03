import { useCallback, useEffect, useRef } from "react";
import { discardPreparedVnAudio, takeVnYouTubeAudio, youtubeVideoId } from "./vn-youtube-audio.js";
import { createVnPlaylistAudio } from "./vn-playlist-audio.js";

// Independent VN audio, with the same iframe command technique as the collection.
export const VN_AUDIO_FADE_MS = 5000;
export const VN_GO_FADE_MS = 2500;
const VN_AUDIO_VOLUME = .35;
// Several titles can overlap briefly while the previous one fades. Keep the
// site's background music held until the last pending or fading soundtrack ends.
const holders = new Set();
function holdAudio(handle) {
  if (holders.has(handle)) return;
  const wasEmpty = holders.size === 0;
  holders.add(handle);
  if (wasEmpty) window.dispatchEvent(new window.CustomEvent("ct-vn-audio", { detail: true }));
}
function releaseAudio(handle) {
  if (holders.delete(handle) && holders.size === 0) {
    window.dispatchEvent(new window.CustomEvent("ct-vn-audio", { detail: false }));
  }
}
// Start the detached fade, but never make navigation wait for its promise.
export function navigateWithAudioFade(stop, navigate, duration) {
  void stop(duration);
  navigate();
}
export function useNovelAudio(url, enabled) {
  const active = useRef(null);
  const stop = useCallback((duration) => active.current?.fadeOut(duration) || Promise.resolve(), []);
  useEffect(() => {
    if (!url || !enabled) return undefined;
    const videoId = Array.isArray(url) ? null : youtubeVideoId(url);
    if (!videoId) discardPreparedVnAudio();
    const audio = videoId ? takeVnYouTubeAudio(videoId) : Array.isArray(url) ? createVnPlaylistAudio(url) : new Audio(url);
    audio.loop = true;
    // Ask for sound as soon as the player is ready; don't add a five-second fade-in.
    audio.volume = VN_AUDIO_VOLUME;
    let timer, finished = false, started = false, outgoing = null, resolveStop;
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
        finished = true; clearInterval(timer);
        document.removeEventListener("pointerdown", retry);
        document.removeEventListener("keydown", retry);
        audio.removeEventListener("error", failed);
        audio.pause();
        audio.destroy?.();
        releaseAudio(handle);
        if (active.current === handle) active.current = null;
        resolveStop?.();
      },
      fadeOut(duration = VN_AUDIO_FADE_MS) {
        if (finished) return Promise.resolve();
        if (outgoing) return outgoing;
        outgoing = new Promise(resolve => { resolveStop = resolve; });
        document.removeEventListener("pointerdown", retry);
        document.removeEventListener("keydown", retry);
        // Don't let an unstarted, loading or autoplay-blocked iframe begin after leaving.
        if (!started || audio.volume <= 0) handle.finish();
        else fade(0, () => handle.finish(), duration);
        return outgoing;
      },
    };
    const failed = () => handle.finish();
    const play = () => {
      if (finished || outgoing) return;
      holdAudio(handle);
      audio.play().then(() => {
        if (finished) { audio.pause(); return; }
        started = true;
        document.removeEventListener("pointerdown", retry);
        document.removeEventListener("keydown", retry);
      }).catch(() => {
        if (finished || outgoing) return;
        releaseAudio(handle);
        document.addEventListener("pointerdown", retry);
        document.addEventListener("keydown", retry);
      });
    };
    function retry() { play(); }
    active.current = handle;
    audio.addEventListener("error", failed);
    play();
    return () => { handle.fadeOut(); };
  }, [url, enabled]);
  return stop;
}
