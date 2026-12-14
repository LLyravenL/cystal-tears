// A temporary field test for the AniGato / 1337Embed embed.
//
// The published docs say the frame only ever posts `{source:"anigato-embed", type:"ready"|"time"}`
// and never accepts a command. That is a statement about the documented protocol, not necessarily
// about the code: the playground already exposes an undocumented `player=` option, so the embed may
// answer messages it never wrote down. This probe fires a fixed set of candidate commands at the
// frame and records every reply that is not a plain `ready`/`time` beat, so a human can look at the
// result once and settle the question.
//
// Nothing here is part of the watch party: a frame is only probed when a developer turns it on, and
// the probe never listens for or reacts to `time` messages beyond ignoring them.

export const PROBE_MARKER = "anigato-probe";

// Each candidate is a plausible command envelope for a player built around one-way messaging.
// They are sent in order, one at a time, so a reply can be attributed to the message that caused it.
export function probeCommands({ seconds = 0, paused = false } = {}) {
  const at = Math.max(0, Math.round(seconds));
  const playing = !paused;
  return [
    { label: "pause", payload: { type: "pause" } },
    { label: "play", payload: { type: "play" } },
    { label: "seek", payload: { type: "seek", time: at } },
    { label: "getState", payload: { type: "getState" } },
    { label: "sourced:control", payload: { source: "anigato-embed", type: "control", action: "pause" } },
    { label: "sourced:command:pause", payload: { source: "anigato-embed", type: "command", name: "pause" } },
    { label: "sourced:getState", payload: { source: "anigato-embed", type: "getState" } },
    { label: "aniembed:command", payload: { source: "aniembed", version: 1, type: "command", name: "getState", requestId: "probe" } },
    { label: "event:pause", payload: { event: "pause" } },
    { label: "action:pause", payload: { action: "pause" } },
    { label: "player:command", payload: { player: "command", command: "pause" } },
    { label: "vidstack-ish", payload: { type: "setState", detail: { paused: !playing, currentTime: at } } },
    { label: "postmessage:play", payload: { method: "play" } },
    { label: "hello", payload: { type: "hello", version: 1 } },
  ];
}

function isBeat(type) {
  const name = String(type || "").toLowerCase();
  return name === "ready" || name === "time" || name === "timeupdate";
}

// What arrived that the docs do not describe? Anything from another `source` string, anything whose
// `type` is not a playhead beat, and any reply that carries a state-shaped payload.
export function classifyReply(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const source = typeof data.source === "string" ? data.source : "";
  const type = typeof data.type === "string" ? data.type : "";
  const known = source === "anigato-embed" && isBeat(type);
  if (known) return null;
  const interesting = source !== "" || type !== "" || "paused" in data || "playing" in data || "state" in data;
  return interesting ? { source, type: type || "(none)", keys: Object.keys(data).slice(0, 12) } : null;
}

export function createProbe({ frame, origin, onResult, onDone, stepMs = 550, settleMs = 2500 }) {
  const results = [];
  const timers = [];
  let commands = [];
  let active = null;
  let finished = false;

  const record = (entry) => {
    results.push(entry);
    onResult?.(results.slice());
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    window.removeEventListener("message", listen);
    timers.forEach(clearTimeout);
    onDone?.(results.slice());
  };

  function listen(event) {
    if (!frame.current || event.source !== frame.current.contentWindow) return;
    if (origin && event.origin !== origin) return;
    const data = event.data;
    // A reply that lands while a specific command is in flight is attributed to it.
    const attributed = active || "(unsolicited)";
    const reply = classifyReply(data);
    if (reply) record({ at: performance.now(), step: attributed, kind: "reply", ...reply, raw: safeRaw(data) });
    else if (data && typeof data === "object" && data.type) record({ at: performance.now(), step: attributed, kind: "beat", source: String(data.source || ""), type: String(data.type), raw: null });
  }

  function safeRaw(data) {
    try { return JSON.stringify(data).slice(0, 400); } catch { return null; }
  }

  function start() {
    if (finished) return;
    window.addEventListener("message", listen);
    commands = probeCommands();
    commands.forEach((command, index) => {
      timers.push(setTimeout(() => {
        if (!frame.current?.contentWindow) { finish(); return; }
        active = command.label;
        try { frame.current.contentWindow.postMessage(command.payload, origin || "*"); }
        catch { record({ at: performance.now(), step: command.label, kind: "error", source: "", type: "postMessage failed", keys: [] }); }
        if (index === commands.length - 1) timers.push(setTimeout(() => { active = null; }, stepMs));
      }, index * stepMs));
    });
    timers.push(setTimeout(finish, commands.length * stepMs + settleMs));
  }

  return { start, stop: finish, results: () => results.slice() };
}
