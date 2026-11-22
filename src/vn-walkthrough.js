import { apiJson } from './network.js';
const KEY = 'ct-vn-higurashi-playlist-v1';
const LIST = 'PLOxBDkucq83n_EfBEXF4vCD6DdX-wocH-';
let pending;
let saved;
export function validWalkthrough(value) {
  if (value?.playlistId !== LIST || !Array.isArray(value.parts) || value.parts.length < 203 || value.parts.length !== value.count) return false;
  const ids = new Set();
  let seconds = 0;
  for (const p of value.parts) {
    if (!/^[\w-]{11}$/.test(p.videoId) || ids.has(p.videoId) || !/^\d+:[0-5]\d:[0-5]\d$/.test(p.duration)) return false;
    ids.add(p.videoId);
    seconds += p.duration.split(':').reduce((n,v)=>n*60+Number(v),0);
  }
  return seconds > 0 && seconds === value.seconds;
}
export function cachedHigurashiWalkthrough() {
  if (saved) return saved;
  try {
    const entry = JSON.parse(localStorage.getItem(KEY));
    if (Date.now()-entry.at < 86400000 && validWalkthrough(entry.data)) saved = entry.data;
  } catch {}
  return saved || null;
}
export function loadHigurashiWalkthrough() {
  const old = cachedHigurashiWalkthrough();
  if (old) return Promise.resolve(old);
  if (!pending) pending = apiJson('/api/vn/walkthrough/higurashi', {timeout:90000}).then(data=>{
    if (!validWalkthrough(data)) throw Error('The complete playlist could not be loaded.');
    saved = data;
    try { localStorage.setItem(KEY, JSON.stringify({at:Date.now(),data})); } catch {}
    return data;
  }).finally(()=>{pending=null;});
  return pending;
}
