import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Volume2, VolumeX, X } from "lucide-react";
import "./holiday-popup.css";

// The Christmas greeting. It comes back six hours after it was closed, during the holiday season only.
export const HOLIDAY_VIDEO = "/catbox/2uil7n.mp4"; // relayed through this site, like the music
const HOLIDAY_VIDEO_DIRECT = "https://files.catbox.moe/2uil7n.mp4"; // if the relay is not there
export const REPEAT_MS = 6 * 60 * 60 * 1000;
const KEY = "ct-holiday-popup-closed";
const OPEN_DELAY = 1500;

// 1 December to 6 January, by the visitor's own calendar.
export const inHolidaySeason = (date = new Date()) => date.getMonth() === 11 || (date.getMonth() === 0 && date.getDate() <= 6);

// Milliseconds until it may show again; 0 when it is due now.
export function waitFor(closedAt, now = Date.now()) {
  const since = now - Number(closedAt || 0);
  return since < 0 || since >= REPEAT_MS ? 0 : REPEAT_MS - since;
}

let closedInMemory = 0; // used when the browser refuses storage
function lastClosed() {
  try { return Number(localStorage.getItem(KEY)) || closedInMemory; } catch { return closedInMemory; }
}

export default function HolidayPopup() {
  const [open, setOpen] = useState(false);
  const [sound, setSound] = useState(true); // on unless the visitor mutes it
  const [blocked, setBlocked] = useState(false); // the browser refused sound before the visitor touched the page
  const audible = sound && !blocked;
  const [source, setSource] = useState(HOLIDAY_VIDEO);
  const video = useRef(null);
  const close = useRef(null);
  const timer = useRef(0);

  // Waits until the greeting is due. Timers are slowed or stopped in background tabs, so it is also checked on return.
  const schedule = useCallback((delay = 0) => {
    clearTimeout(timer.current);
    if (!inHolidaySeason()) return;
    timer.current = setTimeout(() => {
      const wait = waitFor(lastClosed());
      if (wait) schedule(wait);
      else if (!document.hidden && inHolidaySeason()) setOpen(true);
    }, Math.max(delay, waitFor(lastClosed())));
  }, []);

  const dismiss = useCallback(() => {
    closedInMemory = Date.now();
    try { localStorage.setItem(KEY, String(closedInMemory)); } catch { /* memory copy still works */ }
    setOpen(false);
    setSound(true);
    setBlocked(false);
    schedule(REPEAT_MS);
  }, [schedule]);

  useEffect(() => {
    schedule(OPEN_DELAY);
    const back = () => { if (!document.hidden) schedule(OPEN_DELAY); };
    document.addEventListener("visibilitychange", back);
    return () => { clearTimeout(timer.current); document.removeEventListener("visibilitychange", back); };
  }, [schedule]);

  useEffect(() => {
    if (!open) return undefined;
    close.current?.focus({ preventScroll: true });
    const key = (event) => { if (event.key === "Escape") { event.stopPropagation(); dismiss(); } };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [open, dismiss]);

  // Play with sound. A browser that has not seen a tap on the page yet refuses that, so the video then plays
  // muted and the sound comes on with the first tap or key press.
  useEffect(() => {
    const element = video.current;
    if (!open || !element) return;
    element.muted = !audible;
    element.play()?.catch((error) => {
      if (error?.name !== "NotAllowedError" || element.muted) return;
      element.muted = true;
      setBlocked(true);
      element.play()?.catch(() => {});
    });
  }, [open, audible, source]);

  const turnSound = useCallback((on) => {
    const element = video.current;
    // Changed inside the tap itself, which is what iPhones require.
    if (element) { element.muted = !on; element.play()?.catch(() => {}); }
    setSound(on);
    setBlocked(false);
  }, []);

  useEffect(() => {
    if (!open || !blocked || !sound) return undefined;
    // The speaker and close buttons do their own thing.
    const first = (event) => { if (!event.target?.closest?.(".holiday-popup button")) turnSound(true); };
    window.addEventListener("pointerup", first, true);
    window.addEventListener("keydown", first, true);
    return () => { window.removeEventListener("pointerup", first, true); window.removeEventListener("keydown", first, true); };
  }, [open, blocked, sound, turnSound]);

  // The background music steps aside while the video has sound.
  useEffect(() => {
    if (!open || !audible) return undefined;
    window.dispatchEvent(new window.CustomEvent("ct-popup-audio", { detail: true }));
    return () => window.dispatchEvent(new window.CustomEvent("ct-popup-audio", { detail: false }));
  }, [open, audible]);

  if (!open) return null;
  return createPortal(
    <div className="holiday-popup" role="dialog" aria-modal="true" aria-label="Holiday greeting" onClick={(event) => { if (event.target === event.currentTarget) dismiss(); }}>
      <div className="holiday-popup-box">
        <div className="holiday-popup-frame">
          <video ref={video} src={source} autoPlay loop playsInline preload="auto"
            onError={() => setSource(HOLIDAY_VIDEO_DIRECT)} />
          <button type="button" className="holiday-popup-sound" onClick={() => turnSound(!audible)} aria-label={audible ? "Mute video" : "Unmute video"}>
            {audible ? <Volume2 size={20} /> : <VolumeX size={20} />}
          </button>
        </div>
        <button ref={close} type="button" className="holiday-popup-close" onClick={dismiss} aria-label="Close holiday greeting"><X size={20} /></button>
        <p>Merry Christmas! Thanks for spending a bit of your holiday here. Grab something warm, put on a good show and enjoy yourself.</p>
      </div>
    </div>,
    document.body,
  );
}
