// Opaque Gotaku tokens are episode-specific; never derive one from an anime ID.
export const VIFAM_CORVETTE_EP1 = "https://gotakudl.top/embed/DXeeIYes1HgBGqYVri2u3dr3pZQtrXOqFiv6m6zih8GLsxLY?autoplay=true";
export function validatedCorvetteUrl(value) {
  try {
    const url = new URL(String(value).trim());
    if (url.origin !== "https://gotakudl.top" || !/^\/embed\/[a-zA-Z0-9_-]+$/.test(url.pathname) || url.username || url.password) return null;
    return `${url.origin}${url.pathname}?autoplay=true`;
  } catch { return null; }
}
const key = (id, episode) => `ct-corvette:${id}:${episode}`;
export function corvetteUrl(storage, id, episode) {
  if (!Number.isInteger(Number(id)) || Number(id) <= 0 || !Number.isInteger(Number(episode)) || Number(episode) <= 0) return null;
  try {
    const saved = validatedCorvetteUrl(storage?.getItem(key(id, episode)));
    if (saved) return saved;
  } catch { /* browser storage is optional */ }
  return Number(id) === 9391 && Number(episode) === 1 ? VIFAM_CORVETTE_EP1 : null;
}
export function saveCorvetteUrl(storage, id, episode, value) {
  const url = validatedCorvetteUrl(value);
  if (!url) throw new Error("Enter a gotakudl.top/embed/ player link, not a title page.");
  if (!Number.isInteger(Number(id)) || Number(id) <= 0 || !Number.isInteger(Number(episode)) || Number(episode) <= 0) throw new Error("Invalid anime or episode.");
  storage.setItem(key(id, episode), url);
  return url;
}
