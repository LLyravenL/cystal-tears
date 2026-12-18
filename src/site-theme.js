// The Christmas decoration. Off by default: the site keeps its normal layout and look.
// When on, <html data-site-theme="christmas"> switches on the decoration in christmas-theme.css.
// Every rule in that stylesheet is scoped to that attribute, so turning it off restores the default exactly.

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
