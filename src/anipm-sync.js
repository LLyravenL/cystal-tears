// ani.pm ships a real two-way player API: `{ ns:"anipm.player", v:1, id, cmd, args }` in,
// `{ ns, v:1, id, ok, result }` and `{ ns, v:1, event, data }` out. That is the one provider on
// the site that can be genuinely host-synchronized, so the room drives it directly instead of
// guessing at a one-way playhead like the other embeds.
//
// Their SDK script is a thin wrapper over exactly these messages. It is not loaded anywhere on the
// site: the players frame their embed document directly and post these messages themselves, which
// keeps one code path and takes their script's own judgement about a title out of the picture.

export const ANIPM_NS = "anipm.player";
export const ANIPM_VERSION = 1;
// ani.pm publishes its mirror domains on its own pages: "Recently a lot of domains have been taken
// down". ani.pm is listed fourth, anipm.pk is the main domain, and the titles whose embeds answer are
// the ones their watch pages are on. The embed is framed from the main domain and the others are kept
// as fallbacks, because a taken-down host serves a page that is not the player at all.
export const ANIPM_MIRRORS = ["https://anipm.pk", "https://ani.nz", "https://ani.vg", "https://ani.pm"];
export const ANIPM_ORIGIN = ANIPM_MIRRORS[0];
// The embed redirects between those hosts, so the document that actually answers lives on a host
// other than the one in the URL. Anything that trusts only `new URL(src).origin` hears silence.
export const ANIPM_ORIGINS = ANIPM_MIRRORS;

export function isAnipmOrigin(origin) {
  return ANIPM_ORIGINS.includes(String(origin || "").toLowerCase());
}
const COMMAND_TIMEOUT_MS = 15000;

// postMessage payloads arrive either parsed or as a JSON string depending on the sender; one reader
// for both, shared by the player and the room.
export function messageData(value) {
  if (typeof value === "string") {
    try { return JSON.parse(value); } catch { return null; }
  }
  return value && typeof value === "object" ? value : null;
}

// The frame URL. This is the shape ani.pm documents for a plain embed and the same one their own
// pages frame: an audio language, and nothing else asked for. Extra keys are only ever the ones the
// room needs (`start`) or the ones a viewer asked for.
export function anipmUrl(id, episode, variant, extra = {}, { api = true, origin = ANIPM_ORIGIN } = {}) {
  const lang = variant === "dub" ? "dub" : "sub";
  // A plain player asks for the subtitle preference and nothing else; a room adds `api=1` and a start
  // offset, because a room has to be able to talk to the frame.
  const params = new URLSearchParams({ ...(api ? { api: "1" } : {}), ...extra });
  const query = String(params);
  return `${origin}/embed/ani/${encodeURIComponent(id)}/${encodeURIComponent(episode)}/${lang}${query ? `?${query}` : ""}`;
}

// The attributes ani.pm asks a framing page for. Missing `encrypted-media` is what makes some of
// their streams refuse to decode, so it is listed even though nothing else here asks for DRM.
export const ANIPM_ALLOW = "autoplay; fullscreen; picture-in-picture; encrypted-media; screen-wake-lock";

// Every event the player emits that the room cares about. Anything else is dropped.
const ROOM_EVENTS = new Set([
  "loaded", "ready", "play", "pause", "playing", "waiting", "seeking", "seeked",
  "timeupdate", "durationchange", "ended", "error", "episodechange", "languagechange",
  "autoplayblocked", "volumechange", "ratechange",
]);

// What the player reported, reduced to the two facts a room syncs on.
export function anipmSnapshot(state, eventName = "") {
  if (!state || typeof state !== "object") return null;
  const time = Number.isFinite(state.currentTime) && state.currentTime >= 0 ? state.currentTime : null;
  let playing = typeof state.paused === "boolean" ? !state.paused : null;
  if (eventName === "play" || eventName === "playing" || eventName === "ready") playing = true;
  if (eventName === "pause" || eventName === "ended") playing = false;
  if (time === null && playing === null) return null;
  return { time, playing };
}

// A message from the frame: a reply to one of our commands, or an event.
export function readAnipmMessage(event, frame, origin) {
  if (!frame || event.source !== frame.contentWindow) return null;
  if (origin ? event.origin !== origin : !isAnipmOrigin(event.origin)) return null;
  const message = event.data;
  if (!message || typeof message !== "object" || message.ns !== ANIPM_NS || message.v !== ANIPM_VERSION) return null;
  if (message.id !== undefined && message.id !== null) {
    return { kind: "reply", id: message.id, ok: message.ok === true, result: message.result, error: message.error };
  }
  if (typeof message.event === "string") {
    return { kind: "event", event: ROOM_EVENTS.has(message.event) ? message.event : "", data: message.data };
  }
  return null;
}

// A small promise-based client over one frame. Commands made before the frame answers are queued,
// because a guest's first seek usually runs while the embed document is still booting.
export function createAnipmClient(frame, origin) {
  const pending = new Map();
  let counter = 0;
  let closed = false;
  // Learned from the first accepted message: the host that actually serves the frame.
  let pinned = origin || "";

  const failAll = (reason) => {
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
    }
    pending.clear();
  };

  const send = (cmd, args = {}) => {
    if (closed || !frame.current?.contentWindow) return Promise.reject(new Error("The ani.pm player is not ready."));
    const id = ++counter;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`The ani.pm player did not answer ${cmd}.`));
      }, COMMAND_TIMEOUT_MS);
      pending.set(id, { resolve, reject, timer, cmd });
      try {
        // Until the frame has spoken we do not know its true host (ani.pm redirects to anipm.pk),
        // so the first command goes out unscoped and the payload is nothing but a hello.
        frame.current.contentWindow.postMessage({ ns: ANIPM_NS, v: ANIPM_VERSION, id, cmd, args }, pinned || "*");
      } catch (error) {
        clearTimeout(timer);
        pending.delete(id);
        reject(error);
      }
    });
  };

  // Returning true means this event was a reply and is now settled.
  const settle = (message) => {
    const entry = pending.get(message.id);
    if (!entry) return false;
    clearTimeout(entry.timer);
    pending.delete(message.id);
    if (message.ok) entry.resolve(message.result ?? null);
    else {
      const detail = message.error?.message || message.error?.code || `${entry.cmd} failed.`;
      entry.reject(Object.assign(new Error(detail), { code: message.error?.code }));
    }
    return true;
  };

  return {
    send,
    settle,
    // Pin to the origin a reply actually came from, so later commands cannot be misdirected.
    pin: (value) => { if (value && isAnipmOrigin(value)) pinned = value; },
    origin: () => pinned,
    close: (reason = "The ani.pm room player was closed.") => { closed = true; failAll(reason); },
    pendingCount: () => pending.size,
  };
}

