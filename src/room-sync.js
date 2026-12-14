// Avoid repeatedly flushing the guest's buffer for small timing differences.
// A 4s window drifted often enough that guests re-buffered constantly, so the position is allowed
// to wander further before anyone is pulled back. Play/pause never waits for this: a pause the
// guest is missing is corrected on the very next tick, however small the offset.
export const DRIFT_LIMIT = 12;
export const SEEK_COOLDOWN_MS = 45000;
// A guest this far behind has clearly fallen out of step (a stall, not a race), so it is caught up
// regardless of the cooldown.
export const HARD_DRIFT = 45;
// Never nudge a guest that is buffering: the seek is what caused the buffer in the first place.
export const BUFFER_WAIT_MS = 2500;
// A deliberate seek by the host is a different event from drift: the room asked to be somewhere
// else, so guests follow it almost at once. This is the short guard, not the drift cooldown.
export const HOST_SEEK_COOLDOWN_MS = 2500;
export const HOST_SEEK_GAP = 3;

// A jump is any position the clock could not have reached on its own. The default is the drift
// limit, but a room tracks its own threshold so a small scrub backwards still counts as a seek.
export function hostJumped(previous, next, threshold = DRIFT_LIMIT) {
  if (!previous || !next || !Number.isFinite(previous.time) || !Number.isFinite(next.time)) return false;
  const elapsed = Math.max(0, (next.updatedAt - previous.updatedAt) / 1000);
  const expected = previous.time + (previous.playing === true ? elapsed : 0);
  return Math.abs(next.time - expected) > threshold;
}

export function shouldSeek({ current, target, lastSeekAt, now, hostSeek, buffering = false }) {
  if (current === null || !Number.isFinite(current)) return true;
  if (buffering) return false;
  const drift = Math.abs(current - target);
  // A host seek is the room's own instruction, so it is followed within a couple of seconds. The
  // old rule reused the drift cooldown here, which is why scrubbing on the host never moved guests.
  if (hostSeek) return drift > HOST_SEEK_GAP && (lastSeekAt === null || now - lastSeekAt >= HOST_SEEK_COOLDOWN_MS);
  if (drift > HARD_DRIFT) return true;
  return drift > DRIFT_LIMIT && (lastSeekAt === null || now - lastSeekAt >= SEEK_COOLDOWN_MS);
}
