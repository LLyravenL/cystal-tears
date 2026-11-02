// App-level fullscreen is deliberately limited to Ferrari and YouTube.
// Other providers keep their own embedded controls unchanged.
const YOUTUBE_SPECIALS = new Set(["youtube", "list", "playlist"]);

export function supportsPlayerFullscreen(selection, specials = {}) {
  if (!selection || typeof selection !== "object") return false;
  if (selection.type === "youtube") return true;
  if (selection.type !== "anime") return false;
  const special = specials?.[selection.animeId];
  if (special) return YOUTUBE_SPECIALS.has(special.type);
  return selection.provider === "ferrari";
}

export function activeFullscreenElement(doc) {
  if (!doc) return null;
  return doc.fullscreenElement || doc.webkitFullscreenElement || doc.webkitCurrentFullScreenElement || null;
}

// Call the native method on its element (not as a detached function). Older
// WebKit returns undefined rather than a Promise; both forms are supported.
export async function enterElementFullscreen(element) {
  const doc = element?.ownerDocument;
  const request = element?.requestFullscreen || element?.webkitRequestFullscreen || element?.webkitRequestFullScreen;
  if (!doc || typeof request !== "function") return false;
  try {
    await request.call(element);
    return activeFullscreenElement(doc) === element;
  } catch {
    return false;
  }
}

// Never exit somebody else's fullscreen element.
export async function exitElementFullscreen(element) {
  const doc = element?.ownerDocument;
  if (!doc || activeFullscreenElement(doc) !== element) return false;
  const exit = doc.exitFullscreen || doc.webkitExitFullscreen || doc.webkitCancelFullScreen;
  if (typeof exit !== "function") return false;
  try {
    await exit.call(doc);
    return activeFullscreenElement(doc) !== element;
  } catch {
    return false;
  }
}
