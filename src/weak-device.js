/**
 * Low-power / weak-device detection. Used to pick the site's graphics profile for a fresh session.
 *
 * The default profile ("high") leans on heavy effects — 20px glass backdrop blur on every panel,
 * 80 floating ambient particles, parallax, glow, shadows. That measures as instant on a laptop and
 * as a multi-minute freeze on phones and low-end tablets. This detector keeps a fresh session
 * (one that has no saved graphics preference yet) on the light "low" profile on those devices.
 * A user who saves their own graphics settings is always respected, on any device.
 *
 * Detection is conservative: it only changes the default for users with no saved preference,
 * and only for devices we are confident are weak. Anything unknown is left at the default.
 *
 * @param {object} [win] The window/global to probe (injectable for testing).
 * @returns {boolean} true when this looks like a weak device.
 */
export function isLowPowerDevice(win) {
  const view = win ?? (typeof window === "undefined" ? null : window);
  if (!view) return false;
  try {
    const nav = (view.navigator ?? {});
    const match = typeof view.matchMedia === "function" ? (query) => view.matchMedia(query)?.matches === true : () => false;

    // People who ask the system for less motion get the light profile — it costs less to composite.
    if (match("(prefers-reduced-motion: reduce)")) return true;
    // Data-saver mode: weak links and weak renderers alike.
    if (nav.connection?.saveData) return true;
    // Fewer than 5 cores or 4 GB of memory: not enough headroom for the "high" profile.
    const cores = Number(nav.hardwareConcurrency) || 0;
    const memory = Number(nav.deviceMemory) || 0;
    if (cores > 0 && cores <= 4) return true;
    if (memory > 0 && memory <= 4) return true;
    // A touch-first, narrow screen (phone / tablet) that exposes no usable CPU/memory signal is
    // treated as weak; modern handsets that report cores >= 5 or memory >= 5 GB are left alone.
    if (match("(hover: none) and (pointer: coarse)") && match("(max-width: 1024px)") && !cores && !memory) return true;
    return false;
  } catch {
    return false;
  }
}
