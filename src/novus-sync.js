// Koenigsegg's NovusCloud player (hd-3 server): bridge commands go in as JSON strings
// ({cmd:"play"|"pause"|"seek", ...}) and progress comes back as TIME_UPDATE beats.
//
//   commands: postMessage(JSON.stringify({cmd, time?}), origin)    — docs at https://novuscloud.buzz/
//   events:   {type:"TIME_UPDATE", currentTime, duration} | {type:"NEXT_EPISODE"} | {type:"w2g:resync"}
//
// The player refuses top-level loads and sandboxed iframes (its docs say so), so Koenigsegg
// frames it plain and leans on KoenigseggFrame's click guard instead. Embeds need k=1 to be
// treated as embeds at all.

export const NOVUS_ORIGINS = ["https://novuscloud.buzz", "https://www.novuscloud.buzz"];
export const NOVUS_EVENTS = new Set(["TIME_UPDATE", "NEXT_EPISODE", "w2g:resync"]);

export function novusUrl(id, episode, variant) {
  const type = variant === "dub" ? "dub" : "sub";
  // Intro/outro auto-skip stays off: episodes play their opening and ending as aired.
  return `https://novuscloud.buzz/embed/hd-3/ani/${encodeURIComponent(id)}/${encodeURIComponent(episode)}/${type}?k=1&autoplay=1&skipIntro=0&skipOutro=0`;
}

export function readNovusMessage(event, frame, origins = []) {
  if (!frame || !frame.contentWindow || event.source !== frame.contentWindow) return null;
  const allowed = origins.filter(Boolean).map((value) => String(value).toLowerCase());
  if (allowed.length && !allowed.includes(String(event.origin || "").toLowerCase())) return null;
  let data = event.data;
  if (typeof data === "string") {
    try { data = JSON.parse(data); } catch { return null; }
  }
  if (!data || typeof data !== "object") return null;
  const name = typeof data.type === "string" ? data.type : "";
  if (!NOVUS_EVENTS.has(name)) return null;
  const time = Number.isFinite(data.currentTime) && data.currentTime >= 0 && data.currentTime <= 86400 ? data.currentTime : null;
  const duration = Number.isFinite(data.duration) && data.duration > 0 ? data.duration : null;
  return { name, time, duration };
}

export function novusCommandPayload(command, extra = {}) {
  return JSON.stringify({ cmd: command, ...extra });
}
