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

export function hostJumped(previous, next) {
  if (!previous || !next || !Number.isFinite(previous.time) || !Number.isFinite(next.time)) return false;
  const elapsed = Math.max(0, (next.updatedAt - previous.updatedAt) / 1000);
  const expected = previous.time + (previous.playing === true ? elapsed : 0);
  return Math.abs(next.time - expected) > DRIFT_LIMIT;
}

export function shouldSeek({ current, target, lastSeekAt, now, hostSeek, buffering = false }) {
  if (current === null || !Number.isFinite(current)) return true;
  if (buffering) return false;
  const drift = Math.abs(current - target);
  // A deliberate host seek is followed once the gap is big enough to be audible, but still only
  // after the cooldown: two host seeks in a row otherwise mean two reloads for every guest.
  if (hostSeek) return drift > 6 && (lastSeekAt === null || now - lastSeekAt >= SEEK_COOLDOWN_MS);
  if (drift > HARD_DRIFT) return true;
  return drift > DRIFT_LIMIT && (lastSeekAt === null || now - lastSeekAt >= SEEK_COOLDOWN_MS);
}
