// Small pure helpers for the music room. Kept away from the components so the clock and progress
// arithmetic can be tested without a browser.

export const STATIONS = [
  { id: "live", label: "LIVE", detail: "R/a/dio" },
  { id: "tape", label: "COLLECTION", detail: "the editor's picks · shuffle" },
];

export const RADIO_STREAM = "https://r-a-d.io/main";

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// 3:07 — never 03:07, because the page prints times inside small type.
export function clockText(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(total % 60).padStart(2, "0")}`;
}

// "-02:49" — what is left, in the same type as the elapsed time.
export function remainingText(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  return `-${clockText(total)}`;
}

// "in 3 min" / "now" — the queue on a live station is a schedule, not a list.
export function inMinutes(at, nowMs = Date.now()) {
  if (!at) return "";
  const minutes = Math.round((at - nowMs) / 60000);
  if (minutes <= 0) return "now";
  return minutes === 1 ? "in 1 min" : `in ${minutes} min`;
}

// How far through the current track the station is, from its own clock rather than ours: the
// answer carries the moment it was fetched, and the page counts on from there.
export function liveFraction(radio, nowMs = Date.now()) {
  if (!radio?.startedAt || !radio?.endsAt) return 0;
  const duration = radio.endsAt - radio.startedAt;
  if (duration <= 0) return 0;
  const elapsed = (radio.fetchedAt - radio.startedAt) + Math.max(0, nowMs - (radio.receivedAt || radio.fetchedAt));
  return clamp(elapsed / duration, 0, 1);
}

export function livePosition(radio, nowMs = Date.now()) {
  if (!radio?.startedAt || !radio?.endsAt) return { elapsed: 0, duration: 0 };
  const duration = radio.endsAt - radio.startedAt;
  const elapsed = (radio.fetchedAt - radio.startedAt) + Math.max(0, nowMs - (radio.receivedAt || radio.fetchedAt));
  // Some broadcasts send a session start instead of a song start, which reads as "429:31 / -2687:09"
  // — a clock that is nonsense is worse than no clock, so the page falls back to saying "live".
  if (!(duration > 0) || elapsed < 0 || elapsed > duration || duration > 6 * 3600 * 1000) {
    return { elapsed: 0, duration: 0 };
  }
  return { elapsed, duration };
}

// "51 155 185" is the DJ's own colour. Returns a CSS colour, or an empty string when the station
// did not send one.
export function djColor(value) {
  const parts = String(value || "").trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) return "";
  return `rgb(${parts.map((n) => Math.round(n)).join(" ")})`;
}

// 32rem-style moderation: never let a station string become markup or a huge layout.
export function cut(value, max = 120) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

// YouTube thumbnails need no key and no consent redirect, so the tape gets real artwork while its
// titles stay whatever the player reports.
// YouTube's own stills are the only cover art a tape track has. hqdefault is the frame every upload
// has; maxresdefault is sharper but missing on plenty of them, and when it is missing the CDN can
// answer with a grey placeholder and no error at all — which is how a sleeve ends up blank while the
// queue's smaller still shows. So the sharp one is tried last, never first.
export const THUMB_FILES = ["hqdefault", "mqdefault", "maxresdefault"];

export function thumbSrc(videoId, file = "hqdefault") {
  const id = String(videoId || "").trim();
  if (!/^[\w-]{11}$/.test(id)) return "";
  return `https://i.ytimg.com/vi/${id}/${file === "small" ? "mqdefault" : file}.jpg`;
}
