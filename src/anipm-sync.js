// ani.pm ships a real two-way player API: `{ ns:"anipm.player", v:1, id, cmd, args }` in,
// `{ ns, v:1, id, ok, result }` and `{ ns, v:1, event, data }` out. That is the one provider on
// the site that can be genuinely host-synchronized, so the room drives it directly instead of
// guessing at a one-way playhead like the other embeds.
//
// The SDK (window.AniPM) is a thin wrapper over exactly these messages; we post them ourselves so
// the room player owns one code path whether or not the SDK script has loaded.

export const ANIPM_NS = "anipm.player";
export const ANIPM_VERSION = 1;
export const ANIPM_ORIGIN = "https://ani.pm";
// ani.pm redirects the embed to anipm.pk, so the document that actually answers lives on another
// host than the one in the URL. Anything that trusts only `new URL(src).origin` hears silence.
export const ANIPM_ORIGINS = ["https://ani.pm", "https://anipm.pk", "https://ani.nz"];
export const ANIPM_SDK_SRC = "https://ani.pm/embed/sdk/v1.js";

export function isAnipmOrigin(origin) {
  return ANIPM_ORIGINS.includes(String(origin || "").toLowerCase());
}
const COMMAND_TIMEOUT_MS = 15000;

// The frame URL. `api=1` is the default but is named here because the entire room depends on it.
export function anipmUrl(id, episode, variant, extra = {}) {
  const lang = variant === "dub" ? "dub" : "sub";
  const params = new URLSearchParams({ autoplay: "1", api: "1", ...extra });
  return `${ANIPM_ORIGIN}/embed/ani/${encodeURIComponent(id)}/${encodeURIComponent(episode)}/${lang}?${params}`;
}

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

// The SDK script, loaded once per document, so other parts of the app can reuse it.
export function loadAnipmSdk() {
  if (typeof window === "undefined") return Promise.reject(new Error("No browser."));
  if (window.AniPM?.Player) return Promise.resolve(window.AniPM);
  let script = document.querySelector("script[data-aero-anipm]");
  return new Promise((resolve, reject) => {
    const done = () => { window.AniPM?.Player ? resolve(window.AniPM) : reject(new Error("The ani.pm SDK did not define a player.")); };
    const fail = () => reject(new Error("Could not load the ani.pm SDK."));
    if (script) {
      script.addEventListener("load", done, { once: true });
      script.addEventListener("error", fail, { once: true });
      return;
    }
    script = document.createElement("script");
    script.src = ANIPM_SDK_SRC;
    script.dataset.aeroAnipm = "true";
    script.addEventListener("load", done, { once: true });
    script.addEventListener("error", fail, { once: true });
    document.head.appendChild(script);
  });
}
