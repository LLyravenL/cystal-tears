// Which version of an ani.pm episode to ask for.
//
// Hard subtitles are the preference, always, on the first attempt: `hardsub=1` is documented as
// "prefer the burned-in subtitle version **where the episode has one**", so it is a preference and not
// a demand, and asking for it on every episode is what keeps hard subs wherever they exist.
//
// It cannot be left there, though. A frame that stays silent is the one case we can prove bad, and it
// looks exactly like a title that has no burned-in version to give. So the first attempt is followed
// by the documented fallback: the same episode asked for plainly, with no subtitle preference at all,
// which is what ani.pm serves to anyone who opens the title on their own site.
//
// The catalogue is deliberately not consulted. It disagreed with their own player on Hourglass of
// Summer — `available: false` from the API, both episodes playable on their site — so a catalogue
// answer is not evidence, and letting one decide the order of the attempts is what kept turning a
// playable title into an "unavailable" one.

// How long a hard-sub frame may stay silent before it is asked again without the preference.
export const PAGANI_RETRY_MS = 9000;

// ani.pm's player posts `{ ns:"anipm.player", v:1, event, data }`. Only these events are news: the
// first group means the frame is doing its job, the second means it has given up.
const HEALTHY_EVENTS = new Set(["loaded", "ready", "play", "playing", "timeupdate", "durationchange", "episodechange"]);
const FAILED_EVENTS = new Set(["error"]);

export function paganiSignal(message) {
  if (!message || typeof message !== "object") return null;
  if (message.ns !== "anipm.player" || (message.v !== undefined && message.v !== 1)) return null;
  const event = typeof message.event === "string" ? message.event : "";
  if (HEALTHY_EVENTS.has(event)) return "ok";
  if (FAILED_EVENTS.has(event)) return "failed";
  // A hard-sub request that no version can satisfy is the documented case for this event.
  if (message.ok === false && message.error?.code) return "failed";
  return null;
}

// The order of frames to try. Soft subtitles are the base anipm.pk embed: the plain document their own
// site hands a visitor, with no preference asked for, so a plain frame is the one frame that is provably
// not our doing. Hard subtitles are that same embed asking for a preference, and they are tried first
// on every mirror — which is the only way to keep the hard version alive on a player that refuses the
// preference outright. So: hard on this mirror, hard on the next, soft on this one.

export const PAGANI_MIRRORS = ["https://anipm.pk", "https://ani.nz", "https://ani.vg", "https://ani.pm"];

export function paganiPlan(mirrors = PAGANI_MIRRORS) {
  const plan = [];
  for (const origin of mirrors) plan.push({ hard: true, origin });
  plan.push({ hard: false, origin: mirrors[0] });
  return plan;
}
