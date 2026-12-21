// A player going fullscreen should look like a video does: the screen turns to landscape, and the picture keeps its
// 16:9 shape. Without that, a fullscreen player is a tall portrait box and the embed's picture is stretched to fit.
//
// This covers both ways a player goes fullscreen: the embed's own fullscreen button (the iframe itself is the
// fullscreen element) and the page's Full screen button (the player box). Theatre mode is not touched: it runs on
// the whole page, not on a player, and it already manages its own lock.

const PLAYER_SELECTOR = ".player-frame, .player-frame-inner, .room-player";

function fullscreenTarget() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function isPlayerFullscreen(el) {
  if (!el || el === document.documentElement) return false;
  if (el.matches?.(PLAYER_SELECTOR)) return true;
  return el.tagName === "IFRAME" && !!el.closest?.(PLAYER_SELECTOR);
}

let locked = false;

function sync() {
  const target = fullscreenTarget();
  if (isPlayerFullscreen(target)) {
    if (locked) return;
    try {
      const request = screen.orientation?.lock?.("landscape");
      if (request) {
        request.then(() => { locked = true; }).catch(() => { /* this browser cannot rotate the screen */ });
      }
    } catch { /* this browser cannot rotate the screen */ }
    return;
  }
  if (locked) {
    locked = false;
    try { screen.orientation?.unlock?.(); } catch { /* ignore */ }
  }
}

// Binds once for the whole app. Returns a cleanup function.
export function bindPlayerOrientation() {
  if (typeof document === "undefined") return () => {};
  document.addEventListener("fullscreenchange", sync);
  document.addEventListener("webkitfullscreenchange", sync);
  return () => {
    document.removeEventListener("fullscreenchange", sync);
    document.removeEventListener("webkitfullscreenchange", sync);
  };
}
