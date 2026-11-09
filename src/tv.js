// Television support: a remote control is a keyboard with four arrows and one button.
//
// Fire TV's Silk browser, Android TV and the rest of them render this site like a desktop browser
// with no mouse and no touch. Two things follow. Every action has to be reachable by pressing
// arrows — which means a *focus* that moves in the direction the arrow points, not the tab order —
// and the focus has to be visible from a sofa, three metres away.
//
// One hard-won fact about Silk, the Fire TV browser: it keeps most of the remote for itself. Only
// Play/Pause reliably reaches the page there — the D-pad, Select and Back are consumed by the
// browser's own focus cursor. (Amazon's own documentation says the arrows "move the focus" rather
// than describing them as page events, and projects like firetv-key-bridge exist precisely because
// Silk will not hand them over.) So spatial navigation below is the half of the story that works in
// a WebView or on Android TV; the other half has to work with *no key events at all*:
//
//   - every section is made a focus stop, and scrolls itself into view when the browser's own
//     cursor lands on it, so a D-pad that only moves focus still moves the page;
//   - two large on-screen scroll buttons sit at the edge of the page, reachable by Silk's pointer
//     cursor or by whatever focus the browser does hand round;
//   - and the page is made cheap enough that a stick can draw it while doing either.
//
// The last piece is the one that survived a real Fire TV: **boxes**. Every destination on the home
// screen becomes a large box — Spotlight, Search, Continue Watching, For You, My List, Popular,
// This Season, Upcoming — sitting together at the top of the page, and pressing a box jumps the
// page to that section. Nothing has to be scrolled *to*, nothing depends on a key event arriving,
// and the whole site is one press away from the first screen it draws.

// A model name that only a set-top box reports. These are trusted outright: a Fire TV Stick calls
// itself AFTMM, an LG set calls itself Web0S, and none of them is ever a phone.
const SET_TOP = /(?:AFT[A-Z0-9]{2}|Fire\s?TV|FireTV|SmartTV|SMART-TV|Tizen|Web0S|webOS|BRAVIA|NetCast|HbbTV|Android\s?TV|Google\s?TV|Roku|CrKey)/i;
// Everything that might be a set, used only to decide whether to offer the switch below.
const TV_PATTERN = /(?:Silk|AFT[A-Z]|Fire\s?TV|FireTV|SmartTV|SMART-TV|Tizen|Web0S|webOS|BRAVIA|NetCast|HbbTV|Android\s?TV|Google\s?TV|Roku|CrKey)/i;

const SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [role="button"], [role="tab"]';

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
  // Only things within a screen and a half of the viewport are stops. Measuring a page of two
  // hundred cards on every key press is what made the remote feel like it was not responding.
  const top = -window.innerHeight * 0.6;
  const bottom = window.innerHeight * 1.6;
  for (const el of nodes) {
    // `offsetParent` is null for anything not rendered, and costs a fraction of getComputedStyle.
    if (el.offsetParent === null && el !== document.activeElement) continue;
    if (el.closest('[aria-hidden="true"]')) continue;
    if (el.closest(".mr-host")) continue; // the players are kept in the page but out of the way
    const rect = el.getBoundingClientRect();
    if (rect.width < 6 || rect.height < 6) continue;
    if (rect.bottom < top || rect.top > bottom) continue;
    out.push({ x: rect.left, y: rect.top, w: rect.width, h: rect.height, el });
  }
  return out;
}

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
  // A named set-top box is one, whatever its pointer claims to be. Silk on a Fire TV Stick used to
  // be refused here because it reported a coarse pointer, which is how the television layout ended
  // up switched off on the one device it was written for.
  if (SET_TOP.test(ua)) return true;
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

/**
 * Might this be a television we failed to recognise? Used only to offer a one-press switch, never to
 * switch anything on by itself.
 */
export function looksLikeTv(userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent, width = typeof window === "undefined" ? 0 : window.innerWidth) {
  if (typeof localStorage !== "undefined") {
    try { if (localStorage.getItem("ct-tv") === "1") return false; } catch { /* private mode */ }
  }
  if (TV_PATTERN.test(String(userAgent || ""))) return true;
  // A big screen with no pointer of any kind, and no name to go on.
  if (typeof window === "undefined") return false;
  try {
    const none = window.matchMedia("(hover: none) and (pointer: none)");
    const fine = window.matchMedia("(pointer: fine)");
    return Boolean(none?.matches && !fine?.matches && width >= 1000);
  } catch { return false; }
}

/** How this device should be asked to scroll: a set has no patience for a long smooth glide. */
export function scrollBehaviour() {
  return tvMode() ? "auto" : "smooth";
}

/** Is the page in television mode right now? Used to slow its clocks and still its pictures. */
export function tvMode() {
  return typeof document !== "undefined" && document.documentElement.classList.contains("tv");
}

const centre = (box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });

/**
 * How far to move a scroll container so `rect` sits comfortably inside it.
 * Pure, so the arithmetic can be tested: a rectangle already in the comfortable band returns 0,
 * one above it returns a negative amount, one below a positive amount.
 */
export function revealDelta(rect, view, margin = 0.12) {
  if (!rect || !view) return 0;
  const pad = Math.round(view.height * margin);
  const top = view.top ?? 0;
  const bottom = top + view.height;
  if (rect.top < top + pad) return Math.round(rect.top - (top + pad));
  if (rect.bottom > bottom - pad) return Math.round(rect.bottom - (bottom - pad));
  return 0;
}

/** The nearest thing that actually scrolls, starting at the element itself. */
function scrollerOf(el, axis = "y") {
  let node = el;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const scrolls = axis === "y"
      ? /(auto|scroll|overlay)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 4
      : /(auto|scroll|overlay)/.test(style.overflowX) && node.scrollWidth > node.clientWidth + 4;
    if (scrolls) return node;
    node = node.parentElement;
  }
  return null;
}

/** Put an element in the comfortable middle of the screen, whatever it is inside of. */
function reveal(el) {
  const rect = el.getBoundingClientRect();
  const delta = revealDelta(rect, { top: 0, height: window.innerHeight });
  if (delta) {
    const column = scrollerOf(el, "y") || pageScroller();
    if (column) column.scrollTop += delta;
    else window.scrollBy(0, delta);
  }
  // A row wider than the screen (a shelf) scrolls sideways to keep its card in view.
  const row = scrollerOf(el, "x");
  if (row) {
    const rowRect = row.getBoundingClientRect();
    if (rect.left < rowRect.left + 40) row.scrollLeft -= rowRect.left + 40 - rect.left;
    else if (rect.right > rowRect.right - 40) row.scrollLeft += rect.right - (rowRect.right - 40);
  }
}

/** The thing that scrolls the whole document, whatever this layout decided it should be. */
function pageScroller() {
  const root = document.scrollingElement || document.documentElement;
  if (root && root.scrollHeight > root.clientHeight + 8) return root;
  for (const el of document.querySelectorAll("main, .main, #root > *, .app-frame")) {
    if (el && el.scrollHeight > el.clientHeight + 8) return el;
  }
  return null;
}

/** Move the page itself when there is nowhere left to move focus. */
function scrollPage(direction) {
  const active = document.activeElement;
  if (direction === "up" || direction === "down") {
    const step = Math.round(window.innerHeight * 0.62) * (direction === "down" ? 1 : -1);
    const column = columnScroller();
    if (column) column.scrollTop += step;
    else window.scrollBy(0, step);
    return;
  }
  const step = Math.round(window.innerWidth * 0.7) * (direction === "right" ? 1 : -1);
  const row = (active && scrollerOf(active, "x")) || scrollerOf(document.querySelector(".shelf-row, .anime-grid") || document.body, "x");
  if (row) row.scrollLeft += step;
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
 * The column a scroll gesture should move: whatever the focused control sits in (a shelf, a room),
 * else the room on screen, else the page. The old code assumed the page and silently did nothing
 * whenever it was not.
 */
function columnScroller() {
  const active = document.activeElement;
  const fromFocus = active && active !== document.body ? scrollerOf(active, "y") : null;
  if (fromFocus) return fromFocus;
  const room = document.querySelector(".mr-room");
  const inRoom = room ? scrollerOf(room, "y") : null;
  return inRoom || pageScroller();
}

/**
 * Jump the page to something, and leave the remote's cursor on it.
 *
 * This is what a box on the television home screen does. No scrolling *towards* a section and no
 * key events: one press, and the section is at the top of the screen with its first card focused.
 */
export function jumpTo(selector) {
  if (typeof document === "undefined") return null;
  const el = typeof selector === "string" ? document.querySelector(selector) : selector;
  if (!el) return null;
  const column = columnScroller();
  const rect = el.getBoundingClientRect();
  const delta = Math.round(rect.top) - 14;
  if (column) column.scrollTop += delta;
  else window.scrollBy(0, delta);
  const first = el.querySelector(SELECTOR) || el;
  try { first.focus({ preventScroll: true }); } catch { /* an element that cannot hold focus */ }
  return el;
}

// The last few things the remote did, kept so that a set which will not behave can be asked what it
// is actually sending. Nothing is uploaded anywhere: the panel reads it out on the screen in front
// of the person holding the remote.
const inputs = [];
function noteInput(text) {
  inputs.push(text);
  if (inputs.length > 8) inputs.shift();
}

function describeFocus() {
  const el = document.activeElement;
  if (!el || el === document.body) return "nothing";
  const name = el.getAttribute?.("aria-label") || el.dataset?.tvBox || el.textContent?.trim().slice(0, 24) || "";
  return `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.split(/\s+/)[0] : ""} ${name}`.trim();
}

/** A plain-text description of this television, for the panel on the home screen. */
export function tvReport() {
  if (typeof document === "undefined") return "";
  const media = (q) => { try { return window.matchMedia(q).matches ? "yes" : "no"; } catch { return "?"; } };
  const column = pageScroller();
  const top = column ? column.scrollTop : (window.scrollY || 0);
  const span = column ? column.scrollHeight - column.clientHeight : (document.body?.scrollHeight || 0) - window.innerHeight;
  return [
    `layout: ${document.documentElement.classList.contains("tv") ? "television" : "desktop"}`,
    `screen: ${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio || 1}`,
    `hover:none ${media("(hover: none)")} · pointer:coarse ${media("(pointer: coarse)")} · pointer:none ${media("(pointer: none)")} · pointer:fine ${media("(pointer: fine)")}`,
    `scroll: ${Math.round(top)} / ${Math.round(Math.max(0, span))}`,
    `focus: ${describeFocus()}`,
    `remote: ${inputs.length ? inputs.join("  ") : "nothing yet"}`,
    `ua: ${navigator.userAgent}`,
  ].join("\n");
}

/** Move the page by a fraction of a screen, for the on-screen buttons and for held presses. */
function nudge(fraction) {
  const column = columnScroller();
  const step = Math.round(window.innerHeight * fraction);
  if (column) column.scrollTop += step;
  else window.scrollBy(0, step);
}

/**
 * Two large scroll buttons at the edge of the page: the one control that needs no keys at all.
 *
 * They are also the answer to "the remote will not scroll": Silk hands its D-pad to its own cursor,
 * but it can still click whatever that cursor lands on, and this is the biggest thing on the page.
 * A press steps a third of a screen, and holding one keeps going, which is how a person expects a
 * scroll bar to behave.
 */
function buildPad() {
  const pad = document.createElement("div");
  pad.className = "tv-pad";
  pad.setAttribute("role", "group");
  pad.setAttribute("aria-label", "Scroll the page");
  const button = (direction, glyph, label) => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "tv-pad-btn";
    el.dataset.direction = direction;
    el.textContent = glyph;
    el.setAttribute("aria-label", label);
    el.tabIndex = 0;
    let hold = 0;
    const stop = () => { clearInterval(hold); hold = 0; };
    el.addEventListener("click", (event) => { event.preventDefault(); event.stopPropagation(); nudge(direction === "up" ? -0.3 : 0.3); });
    // A click already covers a single press; these only add the "keep going" of a held button.
    el.addEventListener("pointerdown", () => { stop(); hold = setInterval(() => nudge(direction === "up" ? -0.3 : 0.3), 220); });
    for (const type of ["pointerup", "pointercancel", "pointerleave", "blur"]) el.addEventListener(type, stop);
    return el;
  };
  // The middle one is the way home: back to the boxes, from anywhere on the page.
  const grid = document.createElement("button");
  grid.type = "button";
  grid.className = "tv-pad-btn tv-pad-home";
  grid.textContent = "▦";
  grid.setAttribute("aria-label", "Back to the menu boxes");
  grid.tabIndex = 0;
  grid.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    // The boxes are the home screen. From any other page there is nothing to jump to, so this is
    // the top of the one that is open.
    if (jumpTo("#tv-hub")) return;
    const column = columnScroller();
    if (column) column.scrollTop = 0;
    else window.scrollTo?.(0, 0);
  });
  pad.append(button("up", "▲", "Scroll up"), grid, button("down", "▼", "Scroll down"));

  // At either end the button that cannot do anything goes away instead of pressing and doing nothing.
  const sync = () => {
    const column = columnScroller();
    const top = column ? column.scrollTop : window.scrollY;
    const span = column ? column.scrollHeight - column.clientHeight : document.body.scrollHeight - window.innerHeight;
    pad.dataset.atTop = top <= 8 ? "1" : "0";
    pad.dataset.atBottom = top >= span - 8 ? "1" : "0";
  };
  sync();
  window.addEventListener("scroll", sync, { passive: true });
  window.addEventListener("resize", sync, { passive: true });
  document.addEventListener("scroll", sync, { passive: true, capture: true });

  document.body.append(pad);
  pad.sync = sync;
  return pad;
}

/**
 * Make every section a focus stop that brings itself into view.
 *
 * On Silk the arrows move the browser's own focus cursor rather than sending key events, so the
 * only way to move the page is to give the cursor something to land on further down. A section that
 * scrolls itself into view on focus does exactly that — and costs nothing on a device where keys do
 * arrive, because focusing a card inside a section does not fire the section's own handler.
 */
const SECTION_SELECTOR = "main > section, .shelf, .anime-grid, .discover-section, .spotlight";

function markSections() {
  for (const el of document.querySelectorAll(SECTION_SELECTOR)) {
    if (el.dataset.tvStop === "1") continue;
    el.dataset.tvStop = "1";
    if (!el.hasAttribute("tabindex")) el.tabIndex = 0;
    el.classList.add("tv-stop");
  }
}

/**
 * Wire a television up. Returns a function that detaches everything, which the checks use.
 */
function boot() {
  const root = document.documentElement;
  root.classList.add("tv");
  root.dataset.pointer = "remote";
  // React decides what to draw from this, and it is not watching the class.
  try { document.dispatchEvent(new CustomEvent("ct-tv-on")); } catch { /* an engine without CustomEvent */ }

  // Anything that behaves like a button should be able to *hold* focus, which a plain element with
  // a role cannot do until it is given a tab index. Sections are marked for the same reason: they
  // are the only stops a D-pad that never sends key events can still reach.
  const adopt = () => {
    for (const el of document.querySelectorAll('[role="button"]:not([tabindex])')) el.tabIndex = 0;
    markSections();
    // A narrow window puts the whole navigation behind a hamburger and marks it `inert`; on a set
    // the bar is always on screen, so it must be focusable again.
    document.getElementById("site-navigation")?.removeAttribute("inert");
  };
  adopt();
  const adoptTimer = setInterval(adopt, 3000);
  const pad = buildPad();

  // The browser's own focus cursor is the only pointer a Silk remote gives us. Whatever it lands
  // on, bring it into view by hand — this is what makes a set whose arrows never reach the page
  // still able to travel down a long page.
  const onFocus = (event) => {
    const target = event.target;
    if (!target || target === document.body) return;
    if (target.closest?.(".tv-pad")) return; // the buttons are fixed in place
    reveal(target);
    pad.sync();
  };
  document.addEventListener("focusin", onFocus, true);

  const directions = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
  // Not every set agrees on `event.key`: the older remotes only fill in a key code.
  const byCode = { 37: "left", 38: "up", 39: "right", 40: "down" };

  const onKey = (event) => {
    noteInput(`key:${event.key || "?"}/${event.keyCode || 0}`);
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
        // Scroll by hand rather than trusting scrollIntoView: on a set-top browser the native call
        // often does nothing, which is why the page would not move at all.
        reveal(next.el);
        next.el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
        return;
      }
      // Nowhere to go: move the page instead of doing nothing.
      event.preventDefault();
      scrollPage(direction);
      return;
    }

    // Some remotes have a page key as well as the four arrows.
    if (event.key === "PageDown" || event.keyCode === 34) { event.preventDefault(); scrollPage("down"); return; }
    if (event.key === "PageUp" || event.keyCode === 33) { event.preventDefault(); scrollPage("up"); return; }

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
  // Silk may never send a key at all; a press of its cursor still shows up here, which is how the
  // panel on the home screen can say whether the remote reaches the page.
  const onPress = (event) => noteInput(`press:${event.target?.tagName || "?"}`);
  document.addEventListener("click", onPress, true);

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
    document.removeEventListener("click", onPress, true);
    document.removeEventListener("focusin", onFocus, true);
    pad.remove();
    root.classList.remove("tv");
  };
}

/**
 * Called once, from main.jsx, after the app has mounted.
 *
 * A set we recognise is wired straight up. A device that merely *might* be one — a set whose user
 * agent we do not know, a Fire TV whose model name changed — gets one large button instead, because
 * being wrong about detection must never be the difference between a working site and a dead one.
 */
export function installTv() {
  if (typeof document === "undefined") return () => {};
  if (isTv()) return boot();
  if (!looksLikeTv()) return () => {};

  const offer = document.createElement("button");
  offer.type = "button";
  offer.className = "ct-tv-offer";
  offer.textContent = "TV mode";
  offer.title = "Switch on the television layout";
  let stop = null;
  offer.addEventListener("click", (event) => {
    event.preventDefault();
    try { localStorage.setItem("ct-tv", "1"); } catch { /* private mode */ }
    offer.remove();
    stop = boot();
  });
  document.body.append(offer);
  return () => { offer.remove(); stop?.(); };
}
