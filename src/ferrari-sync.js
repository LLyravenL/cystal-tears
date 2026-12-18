// Host sync for the Ferrari player (VidRift). Its documented commands are play, pause and resume
// (seek to currentTime). Its documented events are progress every 5 seconds, paused and unpaused.
export const VIDRIFT_ORIGIN = "https://embed.vidrift.net";

export const DRIFT = 3;          // s: a guest seeks only when this far from the host's position
export const SEEK_GAP = 4000;    // ms between guest seeks
export const COMMAND_GAP = 1500; // ms between guest play/pause commands, so events can catch up
export const HOST_JUMP = 3;      // s: a progress report this far from the expected one is a seek

// A progress report that is not where the clock says it should be is a seek by the host.
export function hostSeekDetected(expectedTime, reportedTime) {
  return Math.abs(reportedTime - expectedTime) > HOST_JUMP;
}

// Where the guest's player is now, estimated from its last report.
export function guestPosition(guest, now) {
  if (!guest) return null;
  if (guest.paused) return guest.time;
  return guest.time + Math.max(0, (now - guest.at) / 1000);
}

// The commands a guest's player needs to match the host, in the order to send them.
// host: { time, playing, at } from the room. guest: { time, paused, at } from the player's own reports.
export function planGuest({ host, guest, now, lastSeekAt, lastCommandAt }) {
  const out = [];
  if (!host) {
    // Nothing from the host yet: a guest's player waits, paused.
    if (guest && !guest.paused && now - lastCommandAt > COMMAND_GAP) out.push({ type: "vidrift:pause" });
    return out;
  }
  const wantPlay = host.playing === true;
  const target = wantPlay ? host.time + Math.max(0, (now - host.at) / 1000) : host.time;
  const here = guestPosition(guest, now);
  const needSeek = here === null ? lastSeekAt === 0 : Math.abs(here - target) > DRIFT;
  if (needSeek && now - lastSeekAt > SEEK_GAP) out.push({ type: "vidrift:resume", currentTime: Math.max(0, target) });
  const guestPlaying = !!guest && !guest.paused;
  if (now - lastCommandAt > COMMAND_GAP) {
    if (wantPlay && !guestPlaying) out.push({ type: "vidrift:play" });
    if (!wantPlay && guestPlaying) out.push({ type: "vidrift:pause" });
  }
  return out;
}
