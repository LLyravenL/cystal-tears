// The live radio's audio element, owned by the app shell.
//
// It sits outside the page views for the same reason the YouTube player does: the radio should not
// stop because you went to look at an anime. The page reads it; it never owns it.

import { RADIO_STREAM } from "./music.js";

export const RADIO_ELEMENT_ID = "ct-radio";

// Everyone starts on R/a/dio: it is the station the room is built around, and nobody should be
// moved off it before they have heard a song. Android 8 and older ship media stacks that will not
// decode its stream, so those phones are handed listen.moe the moment the first play is refused —
// a rescue, not a guess made before the fact.
export function defaultStation() {
  return "rad";
}

/** Android 8 and older: the phones that cannot decode the first station's stream. */
export function oldAndroid() {
  if (typeof navigator === "undefined") return false;
  const android = /Android (\d+(?:\.\d+)?)/i.exec(String(navigator.userAgent || ""));
  return !!android && Number(android[1]) <= 8;
}

const element = () => document.getElementById(RADIO_ELEMENT_ID);

// Nothing is reloaded by hand here: on old Android browsers a manual reload immediately before
// play() leaves the element with no source it trusts, and play() rejects with a "browser blocked"
// that has nothing to do with permissions. Set src, then play — every one of them agrees on that.
async function tune(audio, stream) {
  if (!audio.getAttribute("src") || audio.dataset.station !== stream) {
    audio.preload = "none";
    audio.src = stream;
    audio.dataset.station = stream;
  }
  let failure = null;
  const watch = () => { failure = failure || audio.error; };
  audio.addEventListener("error", watch, { once: true });
  try {
    await audio.play();
    if (failure) throw Object.assign(new Error("This browser will not play that stream."), { name: "NotSupportedError" });
    return true;
  } catch (issue) {
    if (issue?.name === "NotAllowedError") throw issue;
    // A stream the browser has not seen a byte of yet: one fresh connection usually tunes in.
    audio.src = `${stream}${stream.includes("?") ? "&" : "?"}t=${Date.now()}`;
    await audio.play();
    return true;
  }
}

export const radio = {
  ready: () => !!element(),
  playing: () => {
    const audio = element();
    return !!audio && !audio.paused && !audio.ended;
  },
  // Tuning in always re-connects at the live edge: resuming a paused stream would replay whatever
  // the browser had buffered, which for a DJ'd station means being minutes behind everyone else.
  // `stream` may be one URL or a list of them, tried in order: a station that serves Vorbis first
  // and MP3 second is no use to a phone that only decodes the second.
  async play(stream = RADIO_STREAM) {
    const audio = element();
    if (!audio) throw new Error("The radio stage is not ready.");
    const choices = (Array.isArray(stream) ? stream : [stream]).filter(Boolean);
    let last = null;
    for (let i = 0; i < choices.length; i += 1) {
      try {
        await tune(audio, choices[i]);
        return choices[i];
      } catch (issue) {
        last = issue;
      }
    }
    throw last || new Error("No stream answered.");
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
