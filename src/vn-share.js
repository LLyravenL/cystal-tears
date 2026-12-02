import { VISUAL_NOVELS, EXTRA_WALKTHROUGHS } from './visual-novels.js';

// Links name only locally supported walkthroughs, never arbitrary archive entries.
export function sharedVn(id) {
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,80}$/.test(id)) return null;
  return [...VISUAL_NOVELS, ...EXTRA_WALKTHROUGHS].find(v => v.id === id && (v.firstVideoId || v.playlistId)) || null;
}
export function vnShareUrl(id, origin) {
  if (!sharedVn(id)) return null;
  const url = new URL('/', origin);
  url.searchParams.set('vn', id);
  return url.toString();
}
