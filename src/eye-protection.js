// A warm, low-glare tint laid over everything Crystal Tears shows, including full-screen video.
//
// A browser's full-screen mode shows only the element that went full screen, and everything outside
// it is hidden. So one overlay on the page would vanish the moment a player goes full screen. The
// tint therefore moves with full screen: it lives on the page normally, and inside whichever element
// is full screen while one is. It never takes clicks, so controls under it still work.

const SHADE_ID = "ct-eye-shade";
let listening = false;

function shadeElement() {
  let el = document.getElementById(SHADE_ID);
  if (!el) {
    el = document.createElement("div");
    el.id = SHADE_ID;
    el.setAttribute("aria-hidden", "true");
    Object.assign(el.style, {
      position: "fixed",
      inset: "0",
      pointerEvents: "none",
      zIndex: "2147483000",
      mixBlendMode: "multiply",
      background: "rgb(255, 176, 92)",
      opacity: "0",
      transition: "opacity 200ms ease",
    });
  }
  return el;
}

function fullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function placeShade() {
  const el = shadeElement();
  const host = fullscreenElement() || document.body;
  if (el.parentNode !== host) host.appendChild(el);
}

/** Show or hide the tint. `strength` is 0–100: how much of the warm colour lies over the page. */
export function setEyeShade({ enabled, strength = 35 } = {}) {
  if (typeof document === "undefined") return;
  if (!listening) {
    listening = true;
    document.addEventListener("fullscreenchange", placeShade);
    document.addEventListener("webkitfullscreenchange", placeShade);
  }
  if (!enabled) {
    const el = document.getElementById(SHADE_ID);
    if (el) el.style.opacity = "0";
    return;
  }
  const amount = Math.max(0, Math.min(100, Number(strength) || 0)) / 100;
  placeShade();
  const el = shadeElement();
  el.style.opacity = String(amount);
}
