// Television support: a remote control is a keyboard with four arrows and one button.
//
// Fire TV's Silk browser, Android TV and the rest of them render this site like a desktop browser
// with no mouse and no touch. Two things follow. Every action has to be reachable by pressing
// arrows — which means a *focus* that moves in the direction the arrow points, not the tab order —
// and the focus has to be visible from a sofa, three metres away.
//
// So this module does four small things: decides whether it is on a television, moves focus
// spatially when it is, turns the remote's back button into the browser's back button, and adds a
// class that the style sheet uses for a bigger, calmer, cheaper layout.

const TV_PATTERN = /(?:Silk|AFT[A-Z]|Fire\s?TV|FireTV|SmartTV|Tizen|Web0S|webOS|BRAVIA|NetCast|HbbTV|Android\s?TV|Google\s?TV|Roku)/i;

const SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [role="button"], [role="tab"]';

/**
 * Is this a television? The user agent usually says so; `?tv=1` says so for testing.
 *
 * The user agent alone is not enough: a Fire *tablet* also says "Silk", and a tablet is a finger,
 * not a remote. So a device that reports a coarse pointer and no hover — a finger — is refused
 * unless it also looks like a set-top box by name.
 */
export function isTv(userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent, search = typeof location === "undefined" ? "" : location.search, media = typeof window === "undefined" ? null : (query) => window.matchMedia(query)) {
  if (typeof localStorage !== "undefined") {
    try {
      if (localStorage.getItem("ct-tv") === "1") return true;
      if (localStorage.getItem("ct-tv") === "0") return false;
    } catch { /* private mode */ }
  }
  if (/[?&]tv=1(?:&|$)/.test(search)) return true;
  const ua = String(userAgent || "");
  if (!TV_PATTERN.test(ua)) return false;
  if (typeof media === "function") {
    try {
      const coarse = media("(pointer: coarse)");
      const none = media("(hover: none) and (pointer: none)");
      // A finger: a Fire tablet, not a Fire TV.
      if (coarse?.matches && !none?.matches) return false;
    } catch { /* an old engine without matchMedia reads as a set */ }
  }
  return true;
}

const centre = (box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });

/**
 * The next thing to focus, in the direction an arrow points.
 *
 * Pure and rectangular on purpose: every candidate is `{x, y, w, h}` in the same coordinate space,
 * so the choice can be tested without a browser. Distance along the arrow counts once; distance
 * off to the side counts more than twice, which keeps "down" going to the card underneath rather
 * than the one three columns over.
 */
export function pickNext(current, candidates, direction) {
  if (!current || !Array.isArray(candidates)) return null;
  const from = centre(current);
  let best = null;
  let bestScore = Infinity;
  for (const box of candidates) {
    if (!box || box === current) continue;
    const to = centre(box);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    let forward;
    let sideways;
    if (direction === "left") {
      if (dx > -2) continue;
      forward = -dx;
      sideways = Math.abs(dy);
    } else if (direction === "right") {
      if (dx < 2) continue;
      forward = dx;
      sideways = Math.abs(dy);
    } else if (direction === "up") {
      if (dy > -2) continue;
      forward = -dy;
      sideways = Math.abs(dx);
    } else if (direction === "down") {
      if (dy < 2) continue;
      forward = dy;
      sideways = Math.abs(dx);
    } else {
      return null;
    }
    const score = forward + sideways * 2.4;
    if (score < bestScore) {
      bestScore = score;
      best = box;
    }
  }
  return best;
}

/** Everything on the page a remote could stop on, with its rectangle. */
function boxes() {
  const out = [];
  const nodes = document.querySelectorAll(SELECTOR);
  for (const el of nodes) {
    if (el.closest('[aria-hidden="true"]')) continue;
    if (el.closest(".mr-host")) continue; // the players are kept in the page but out of the way
    const rect = el.getBoundingClientRect();
    if (rect.width < 6 || rect.height < 6) continue;
    const style = window.getComputedStyle(el);
    if (style.visibility === "hidden" || style.display === "none") continue;
    if (Number(style.opacity) === 0) continue;
    out.push({ x: rect.left, y: rect.top, w: rect.width, h: rect.height, el });
  }
  return out;
}

// Where the arrows belong to the control rather than to the page: a text field wants its caret,
// a slider wants to move, a dropdown wants to open. A checkbox or a radio can be left with an arrow.
function typing(el) {
  if (!el) return false;
  if (el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  if (el.tagName !== "INPUT") return false;
  return !["checkbox", "radio", "button", "submit"].includes(String(el.type || "text"));
}

function goBack() {
  // A room, a tribute, the player: Escape already closes all of them.
  const overlay = document.querySelector('.mr-room, [role="dialog"]');
  if (overlay) {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return true;
  }
  if (typeof history !== "undefined" && history.length > 1) {
    history.back();
    return true;
  }
  return false;
}

/**
 * Wire the remote up. Called once, from main.jsx, after the app has mounted.
 * Returns a function that detaches everything, which the checks use.
 */
export function installTv() {
  if (typeof document === "undefined") return () => {};
  if (!isTv()) return () => {};

  const root = document.documentElement;
  root.classList.add("tv");
  root.dataset.pointer = "remote";

  // Anything that behaves like a button should be able to *hold* focus, which a plain element with
  // a role cannot do until it is given a tab index.
  const adopt = () => {
    for (const el of document.querySelectorAll('[role="button"]:not([tabindex])')) el.tabIndex = 0;
  };
  adopt();
  const adoptTimer = setInterval(adopt, 2000);

  const directions = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
  // Not every set agrees on `event.key`: the older remotes only fill in a key code.
  const byCode = { 37: "left", 38: "up", 39: "right", 40: "down" };

  const onKey = (event) => {
    const direction = directions[event.key] || byCode[event.keyCode];
    const active = document.activeElement;

    if (direction) {
      if (typing(active)) return;
      const all = boxes();
      if (!all.length) return;
      const current = all.find((box) => box.el === active);
      if (!current) {
        event.preventDefault();
        all[0].el.focus({ preventScroll: true });
        return;
      }
      const next = pickNext(current, all, direction);
      if (next) {
        event.preventDefault();
        next.el.focus({ preventScroll: true });
        next.el.scrollIntoView({ block: "nearest", inline: "nearest" });
        return;
      }
      if (direction === "left" || direction === "right") event.preventDefault();
      return;
    }

    // The select button: a control that only *looks* like a button has to be clicked by hand.
    if (event.key === "Enter" || event.keyCode === 13) {
      if (active && active.getAttribute?.("role") === "button" && !/^(BUTTON|A|INPUT)$/.test(active.tagName)) {
        event.preventDefault();
        active.click();
      }
      return;
    }

    // The remote's back button arrives under several names, depending on the set.
    if (event.key === "Escape" || event.key === "BrowserBack" || event.keyCode === 461 || event.keyCode === 10009) {
      if (goBack()) event.preventDefault();
    }
  };

  document.addEventListener("keydown", onKey, true);

  // Give the remote somewhere to start: the first thing that can be pressed.
  const start = () => {
    if (document.activeElement && document.activeElement !== document.body) return;
    const first = boxes()[0];
    first?.el.focus({ preventScroll: true });
  };
  const timer = setTimeout(start, 600);

  return () => {
    clearTimeout(timer);
    clearInterval(adoptTimer);
    document.removeEventListener("keydown", onKey, true);
    root.classList.remove("tv");
  };
}
