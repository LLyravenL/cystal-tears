// Whole-site themes. "crystal" is the default and leaves the existing look untouched: it is the
// absence of any theme styling. Every other theme is applied as an attribute on <html>, and its
// stylesheet only ever matches under that attribute, so the default never picks up its rules.

export const SITE_THEMES = [
  { id: "crystal", label: "Crystal Tears", blurb: "The original glass look. Default." },
  { id: "christmas", label: "Christmas Nostalgia", blurb: "A dark violet winter night: snow, grain and a single gold signal." },
];

const KEY = "ct-site-theme";
const KNOWN = new Set(SITE_THEMES.map((theme) => theme.id));

export function readSiteTheme() {
  try {
    const saved = localStorage.getItem(KEY);
    return KNOWN.has(saved) ? saved : "crystal";
  } catch {
    return "crystal";
  }
}

export function applySiteTheme(id) {
  const next = KNOWN.has(id) ? id : "crystal";
  if (next === "crystal") delete document.documentElement.dataset.siteTheme;
  else document.documentElement.dataset.siteTheme = next;
  return next;
}

export function setSiteTheme(id) {
  const next = applySiteTheme(id);
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // Private browsing can refuse storage; the theme still applies for this visit.
  }
  window.dispatchEvent(new CustomEvent("ct-site-theme", { detail: next }));
  return next;
}
