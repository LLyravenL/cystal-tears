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
export function useNovelAudio(url, enabled, onStatus) {
  const active = useRef(null);
  const statusRef = useRef(onStatus);
  statusRef.current = onStatus;
  const stop = useCallback((duration) => active.current?.fadeOut(duration) || Promise.resolve(), []);
  const retryAudio = useCallback(() => active.current?.retry(), []);
  stop.retry = retryAudio;
  useEffect(() => {
    if (!url || !enabled) return undefined;
    const videoId = Array.isArray(url) ? null : youtubeVideoId(url);
    if (!videoId) discardPreparedVnAudio();
    const audio = videoId ? takeVnYouTubeAudio(videoId) : Array.isArray(url) ? createVnPlaylistAudio(url) : new Audio(url);
    audio.loop = true;
    // Ask for sound as soon as the player is ready; don't add a five-second fade-in.
    audio.volume = VN_AUDIO_VOLUME;
    let timer, legacyTimer, finished = false, started = false, outgoing = null, resolveStop, pending = false, unavailable = false, playAttempt = 0;
    const playlist = Array.isArray(url);
    const status = value => statusRef.current?.(value);
    const retryEvents = ["pointerdown", "touchstart", "mousedown", "keydown"];
    const removeRetries = () => retryEvents.forEach(type => document.removeEventListener(type, retry));
    const addRetries = () => retryEvents.forEach(type => document.addEventListener(type, retry));
    const clearLegacy = () => { clearTimeout(legacyTimer); audio.removeEventListener("playing", onPlaying); };
    status("loading");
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
        finished = true; playAttempt++; clearInterval(timer);
        removeRetries();
        clearLegacy();
        audio.removeEventListener("error", failed);
        audio.pause();
        audio.destroy?.();
        releaseAudio(handle);
        if (active.current === handle) active.current = null;
        resolveStop?.();
      },
      retry() {
        if (finished || outgoing) return;
        if (pending && !playlist) return;
        if (pending) { playAttempt++; pending = false; clearLegacy(); }
        if (playlist && unavailable) { unavailable = false; audio.reload?.(); }
        play();
      },
      fadeOut(duration = VN_AUDIO_FADE_MS) {
        if (finished) return Promise.resolve();
        if (outgoing) return outgoing;
        outgoing = new Promise(resolve => { resolveStop = resolve; });
        removeRetries();
        clearLegacy();
        // Don't let an unstarted, loading or autoplay-blocked iframe begin after leaving.
        if (!started || audio.volume <= 0) handle.finish();
        else fade(0, () => handle.finish(), duration);
        return outgoing;
      },
    };
    const failed = () => {
      if (finished || outgoing) return;
      if (!playlist) { handle.finish(); return; }
      pending = false;
      started = false;
      unavailable = true;
      playAttempt++;
      clearLegacy();
      removeRetries();
      releaseAudio(handle);
      status("unavailable");
    };
    const played = () => {
      if (finished || outgoing) { audio.pause(); return; }
      pending = false;
      unavailable = false;
      clearLegacy();
      started = true;
      removeRetries();
      status("playing");
    };
    const rejected = () => {
      if (finished || outgoing) return;
      pending = false;
      clearLegacy();
      releaseAudio(handle);
      status("blocked");
      if (!playlist) addRetries();
    };
    function onPlaying() { played(); }
    const play = () => {
      if (finished || outgoing || pending) return;
      pending = true;
      const serial = ++playAttempt;
      holdAudio(handle);
      // Attach before play(), which may fire synchronously in older engines.
      audio.addEventListener("playing", onPlaying);
      let attempt;
      try { attempt = audio.play(); } catch { rejected(); return; }
      if (attempt && typeof attempt.then === "function") {
        attempt.then(() => { if (serial === playAttempt) played(); }, () => { if (serial === playAttempt && pending) rejected(); });
      } else if (pending) {
        // Chrome 49's play() can return undefined. Only declare success after
        // a playing event; an autoplay-blocked call may otherwise fail silently.
        legacyTimer = setTimeout(rejected, 8000);
      }
    };
    function retry() { play(); }
    active.current = handle;
    audio.addEventListener("error", failed);
    play();
    return () => { handle.fadeOut(); };
  }, [url, enabled]);
  return stop;
}
