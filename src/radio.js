// The live radio's audio element, owned by the app shell.
//
// It sits outside the page views for the same reason the YouTube player does: the radio should not
// stop because you went to look at an anime. The page reads it; it never owns it.

import { RADIO_STREAM } from "./music.js";

export const RADIO_ELEMENT_ID = "ct-radio";

// Android 8 and older ship media stacks that will not decode R/a/dio's stream. Nobody should have
// to know that, so the room starts those phones on listen.moe and leaves a switch for everyone else.
export function defaultStation() {
  if (typeof navigator === "undefined") return "rad";
  const android = /Android (\d+(?:\.\d+)?)/i.exec(String(navigator.userAgent || ""));
  return android && Number(android[1]) <= 8 ? "listenmoe" : "rad";
}

const element = () => document.getElementById(RADIO_ELEMENT_ID);

export const radio = {
  ready: () => !!element(),
  playing: () => {
    const audio = element();
    return !!audio && !audio.paused && !audio.ended;
  },
  // Tuning in always re-connects at the live edge: resuming a paused stream would replay whatever
  // the browser had buffered, which for a DJ'd station means being minutes behind everyone else.
  async play(stream = RADIO_STREAM) {
    const audio = element();
    if (!audio) throw new Error("The radio stage is not ready.");
    // Nothing is reloaded by hand here: on old Android browsers a manual reload immediately before
    // play() leaves the element with no source it trusts, and play() rejects with a "browser
    // blocked" that has nothing to do with permissions. Set src, then play — every one of them
    // agrees on that.
    if (!audio.getAttribute("src") || audio.dataset.station !== stream) {
      audio.preload = "none";
      audio.src = stream;
      audio.dataset.station = stream;
    }
    try {
      await audio.play();
    } catch (issue) {
      if (issue?.name === "NotAllowedError") throw issue;
      // A stream the browser has not seen a byte of yet: one fresh connection usually tunes in.
      audio.src = `${stream}${stream.includes("?") ? "&" : "?"}t=${Date.now()}`;
      try {
        await audio.play();
      } catch (second) {
        const error = new Error(second?.message || "This browser will not play the station.");
        error.name = second?.name || issue?.name || "NotSupportedError";
        throw error;
      }
    }
  },
  pause() {
    element()?.pause();
  },
  // What the fader is at right now, so a fade can start from there and put it back afterwards.
  level() {
    const audio = element();
    return audio ? Math.round(audio.volume * 100) : 0;
  },
  volume(percent) {
    const audio = element();
    if (audio) audio.volume = Math.min(1, Math.max(0, Number(percent) / 100));
  },
  stop() {
    const audio = element();
    if (!audio) return;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  },
};
