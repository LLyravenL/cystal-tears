// Picks the title-page backdrop from a ranked list of addresses.
//
// The list keeps its order: the first address that loads is the one shown, so a Catbox choice still
// wins over TMDB, and TMDB over Kitsu. What used to be slow was the walk. Each address was only
// asked for after the one before it had failed or timed out, so a stalled CDN cost its whole
// timeout and then the next address's full round trip on top. Here the addresses are started a
// little apart instead: while the first is still deciding, the second is already on its way. A
// lower address still only wins once every address ahead of it has failed or timed out.

export const BACKDROP_HEDGE_MS = 300;

/** Loads one picture in the browser. Resolves true when it arrives, false when it cannot. */
export function loadPicture(url) {
  return new Promise((resolve) => {
    const picture = new Image();
    picture.onload = () => resolve(true);
    picture.onerror = () => resolve(false);
    picture.src = url;
  });
}

/**
 * Chooses the first address, in order, that loads. Returns a cancel function.
 *
 * `onChoose(url)` is called at most once. Nothing is called when every address fails.
 */
export function chooseBackdrop(sources, {
  load = loadPicture,
  timeoutFor = () => 4000,
  hedgeMs = BACKDROP_HEDGE_MS,
  onChoose = () => {},
  schedule = (fn, ms) => setTimeout(fn, ms),
  unschedule = (timer) => clearTimeout(timer),
} = {}) {
  const list = [...new Set((sources || []).filter(Boolean))];
  const outcome = list.map(() => null); // null: undecided, true: loaded, false: refused or timed out
  const timers = new Set();
  let next = 0;
  let done = false;

  const later = (fn, ms) => {
    const timer = schedule(() => { timers.delete(timer); fn(); }, ms);
    timers.add(timer);
    return timer;
  };
  const finish = () => {
    done = true;
    for (const timer of timers) unschedule(timer);
    timers.clear();
  };
  const settle = () => {
    if (done) return;
    for (let i = 0; i < list.length; i += 1) {
      if (outcome[i] === null) return; // a higher-ranked address is still deciding
      if (outcome[i] === true) {
        finish();
        onChoose(list[i]);
        return;
      }
    }
    finish(); // every address has failed
  };
  const fail = (i) => {
    if (outcome[i] !== null) return;
    outcome[i] = false;
    settle();
    launch();
  };
  const start = (i) => {
    const url = list[i];
    later(() => fail(i), timeoutFor(url));
    load(url).then((ok) => {
      if (done || outcome[i] !== null) return;
      if (ok) {
        outcome[i] = true;
        settle();
      } else {
        fail(i);
      }
    });
  };
  const launch = () => {
    if (done || next >= list.length) return;
    const i = next;
    next += 1;
    start(i);
  };
  // Ask for the next address every `hedgeMs` while nothing has been decided, and at once whenever
  // one fails.
  const stagger = () => {
    launch();
    if (!done && next < list.length) later(stagger, hedgeMs);
  };

  if (!list.length) return () => {};
  stagger();
  return () => { if (!done) finish(); };
}
