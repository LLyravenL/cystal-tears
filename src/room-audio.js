// Leaving the sound room.
//
// The room's own audio (the live radio or the YouTube tape) is faded to nothing over five seconds
// and only then stopped — a cut mid-chorus is the one thing a music page should never do. The site's
// own background music is held at silence for exactly those five seconds, so the two are never heard
// on top of each other; when the room is done, the site music comes back up from wherever it had got
// to (it keeps playing silently while held, so it continues rather than restarts).
//
// Coming *into* the room cancels everything: the fade stops, both faders are put back where the
// listener left them, and the room stays as loud as it was.

import { radio } from "./radio.js";
import { tape } from "./youtube.js";

export const ROOM_FADE_MS = 5000;

let running = null;

/** Tell the shell's own music to stand down (true) or come back (false). */
export function holdSiteMusic(hold) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("ct-audio-room", { detail: !!hold }));
  }
}

/** True while the room is fading out, so nothing else tries to play over it. */
export function roomFading() {
  return !!running;
}

export function cancelRoomFade() {
  const handle = running;
  if (!handle) return;
  running = null;
  // Cancelling means the room is being re-entered: keep the site's music down, the room is louder.
  handle.stop({ restore: true, notify: false });
}

/**
 * Fade the room's audio to silence over ROOM_FADE_MS, stop it, and only then let the site's music
 * back up — never before, never at the same time.
 */
export function fadeOutRoom({ onDone } = {}) {
  cancelRoomFade();

  const startRadio = radio.level();
  const startTape = tape.level();
  const startedAt = Date.now();
  let timer = null;
  let done = false;

  const setGain = (keep) => {
    radio.volume(startRadio * keep);
    tape.volume(startTape * keep);
  };

  const handle = {
    stop({ restore = false, notify = true } = {}) {
      if (done) return;
      done = true;
      clearInterval(timer);
      if (!restore) {
        radio.pause();
        tape.pause();
      }
      // Put both faders back, so the next visit does not start silent.
      setGain(1);
      if (notify) onDone?.();
    },
  };

  // Twenty steps a second: smooth to the ear, cheap for a page that is being left.
  timer = setInterval(() => {
    const p = Math.min(1, (Date.now() - startedAt) / ROOM_FADE_MS);
    // A curve, not a line: linear volume sounds like it hangs, then drops off a cliff.
    setGain(Math.pow(1 - p, 1.6));
    if (p >= 1 && running === handle) {
      running = null;
      handle.stop();
    }
  }, 50);

  running = handle;
  holdSiteMusic(true);
  return handle;
}
