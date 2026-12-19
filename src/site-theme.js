// The Christmas decoration. Off by default: the site keeps its normal layout and look.
// When on, <html data-site-theme="christmas"> switches on the decoration in christmas-theme.css.
// That stylesheet only adds overlays (ribbons, snow, lights, a page-change sweep). It never changes
// the layout or styling of any element, so turning it off restores the default exactly.

const KEY = "ct-christmas-decor";

export function readChristmas() {
  try {
    return localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

export function applyChristmas(on) {
  if (on) document.documentElement.dataset.siteTheme = "christmas";
  else delete document.documentElement.dataset.siteTheme;
  return Boolean(on);
}

export function setChristmas(on) {
  const next = applyChristmas(on);
  try {
    localStorage.setItem(KEY, next ? "on" : "off");
  } catch {
    // Private browsing can refuse storage; the decoration still applies for this visit.
  }
  window.dispatchEvent(new CustomEvent("ct-christmas", { detail: next }));
  return next;
}

// String-light preferences (the Christmas addon's settings). Stored as preset ids only.
const LIGHTS_KEY = "ct-xmas-lights";
export const LIGHTS_DEFAULTS = { color: "classic", pattern: "twinkle", ambience: false };

export function readLights() {
  try {
    const saved = JSON.parse(localStorage.getItem(LIGHTS_KEY) || "null");
    return { ...LIGHTS_DEFAULTS, ...(saved && typeof saved === "object" ? saved : {}) };
  } catch {
    return { ...LIGHTS_DEFAULTS };
  }
}

export function setLights(patch) {
  const next = { ...readLights(), ...patch };
  try {
    localStorage.setItem(LIGHTS_KEY, JSON.stringify(next));
  } catch {
    // Storage can be refused; the choice still applies for this visit.
  }
  window.dispatchEvent(new CustomEvent("ct-xmas-lights", { detail: next }));
  return next;
}
