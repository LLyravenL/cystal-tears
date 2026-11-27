// Avoid repeatedly flushing the guest's buffer for small timing differences.
export const DRIFT_LIMIT = 4;
export const SEEK_COOLDOWN_MS = 15000;

export function hostJumped(previous, next) {
  if (!previous || !next || !Number.isFinite(previous.time) || !Number.isFinite(next.time)) return false;
  const elapsed = Math.max(0, (next.updatedAt - previous.updatedAt) / 1000);
  const expected = previous.time + (previous.playing === true ? elapsed : 0);
  return Math.abs(next.time - expected) > DRIFT_LIMIT;
}

export function shouldSeek({ current, target, lastSeekAt, now, hostSeek }) {
  if (current === null || !Number.isFinite(current)) return true;
  const drift = Math.abs(current - target);
  if (hostSeek) return drift > 1.75;
  return drift > DRIFT_LIMIT && (lastSeekAt === null || now - lastSeekAt >= SEEK_COOLDOWN_MS);
}
