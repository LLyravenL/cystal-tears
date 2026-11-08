// The live radio's audio element, owned by the app shell.
//
// It sits outside the page views for the same reason the YouTube player does: the radio should not
// stop because you went to look at an anime. The page reads it; it never owns it.

import { RADIO_STREAM } from "./music.js";

export const RADIO_ELEMENT_ID = "ct-radio";

const element = () => document.getElementById(RADIO_ELEMENT_ID);

export const radio = {
  ready: () => !!element(),
  playing: () => {
    const audio = element();
    return !!audio && !audio.paused && !audio.ended;
  },
  // Tuning in always re-connects at the live edge: resuming a paused stream would replay whatever
  // the browser had buffered, which for a DJ'd station means being minutes behind everyone else.
  async play() {
    const audio = element();
    if (!audio) throw new Error("The radio stage is not ready.");
    if (audio.paused) {
      audio.src = RADIO_STREAM;
      audio.load();
    }
    await audio.play();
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
