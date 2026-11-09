// Checks television support: an arrow press moves focus in that direction, the remote's back
// button goes back, and a television gets a ring it can see plus a cheaper page to paint.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isTv, pickNext, revealDelta, tvMode } from "../src/tv.js";

const tv = readFileSync(new URL("../src/tv.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/tv.css", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");

// A little grid: A at the top left, B to its right, C underneath A, D between the rows.
const A = { x: 0, y: 0, w: 100, h: 100 };
const B = { x: 200, y: 0, w: 100, h: 100 };
const C = { x: 0, y: 220, w: 100, h: 100 };
const D = { x: 120, y: 120, w: 100, h: 100 };
const grid = [A, B, C, D];

assert.equal(pickNext(A, grid, "right"), B, "right goes right");
assert.equal(pickNext(B, grid, "left"), A, "and back again");
assert.equal(pickNext(A, grid, "down"), C, "down takes the card directly below, not the one off to the side");
assert.equal(pickNext(D, grid, "down"), C, "and a card between rows still finds its way down");
assert.equal(pickNext(A, grid, "up"), null, "there is nothing above the top row");
assert.equal(pickNext(A, grid, "left"), null, "nor to the left of the first column");
assert.equal(pickNext(A, grid, "sideways"), null, "an unknown direction moves nowhere");

// Scrolling arithmetic: a card already comfortably on screen is not scrolled to at all.
assert.equal(revealDelta({ top: 200, bottom: 260 }, { top: 0, height: 540 }), 0, "a card in the middle stays put");
assert.ok(revealDelta({ top: 900, bottom: 960 }, { top: 0, height: 540 }) > 0, "one below the fold pulls the page down");
assert.ok(revealDelta({ top: -200, bottom: -140 }, { top: 0, height: 540 }) < 0, "one above it pushes the page up");
assert.equal(revealDelta(null, { top: 0, height: 540 }), 0, "and nothing is nothing");

// Straight ahead beats off to the side, even when the side one is slightly nearer.
const straight = { x: 0, y: 300, w: 100, h: 100 };
const diagonal = { x: 400, y: 260, w: 100, h: 100 };
assert.equal(pickNext(A, [straight, diagonal], "down"), straight, "the card underneath wins over one three columns over");

// What counts as a television.
assert.equal(isTv("Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7233) AppleWebKit/537.36 Silk/116.4", ""), true, "a Fire TV Stick on Silk");
assert.equal(isTv("Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) AppleWebKit/537.36", ""), true, "a Samsung set");
assert.equal(isTv("Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36", ""), true, "an LG set");
assert.equal(isTv("Mozilla/5.0 (Linux; Android 13; Pixel 7) Chrome/120", ""), false, "a phone is not");
assert.equal(isTv("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120", ""), false, "nor is a computer");
assert.equal(isTv("Mozilla/5.0 (Macintosh) Chrome/120", "?tv=1"), true, "and a desk can ask for it");

// A Fire *tablet* also says Silk; a finger is not a remote.
const fireTab = "Mozilla/5.0 (Linux; Android 9; KFTRWI) Silk/116.4";
assert.equal(isTv(fireTab, "", (q) => ({ matches: q.includes("coarse") })), false, "a Fire tablet with a finger is left alone");
assert.equal(isTv(fireTab, "", (q) => ({ matches: q.includes("none") })), true, "the same browser with no pointer at all is a set");

// The wiring.
assert.ok(/installTv\(\)/.test(main), "the app installs it on boot");
assert.ok(/import "\.\/tv\.css"/.test(main), "and its style sheet");
assert.ok(/root\.classList\.add\("tv"\)/.test(tv), "a set gets a class to hang the layout on");
assert.ok(/if \(!isTv\(\)\) return \(\) => \{\};/.test(tv) && /return boot\(\);/.test(tv), "a set is wired up, and everything else is left alone");
assert.ok(/document\.addEventListener\("keydown", onKey, true\)/.test(tv), "one listener, at the top");
assert.ok(/byCode = \{ 37: "left", 38: "up", 39: "right", 40: "down" \}/.test(tv), "older remotes only send key codes");
assert.ok(/if \(typing\(active\)\) return;/.test(tv), "a text field keeps its arrows");
assert.ok(/scrollIntoView\?\.\(\{ block: "nearest", inline: "nearest" \}\)/.test(tv), "and focus scrolls itself into view");
    assert.ok(/function reveal\(el\)/.test(tv), "by hand first: scrollIntoView is unreliable on a set-top browser");
    assert.ok(/function scrollPage\(direction\)/.test(tv), "and with nowhere to focus, the page itself moves");
    assert.ok(/event.key === "PageDown" \|\| event.keyCode === 34/.test(tv), "a page key scrolls a page");
    assert.ok(/function scrollerOf\(el, axis = "y"\)/.test(tv), "the nearest column or row is found per axis");
assert.ok(/history\.back\(\)/.test(tv), "back goes back");
assert.ok(/document\.dispatchEvent\(new KeyboardEvent\("keydown", \{ key: "Escape"/.test(tv), "and closes a room first");
assert.ok(/el\.closest\("\.mr-host"\)/.test(tv), "the hidden players are not stops");
assert.ok(/closest\('\[aria-hidden="true"\]'\)/.test(tv), "hidden things are not stops");
const activeRoleTest = /getAttribute\?\.\("role"\) === "button"/.test(tv) && /\.click\(\)/.test(tv);
assert.ok(/role="button"\]\:not\(\[tabindex\]\)/.test(tv), "a control that only looks like a button is given a tab index");
assert.ok(activeRoleTest, "and the select button clicks it");
assert.ok(/\["checkbox", "radio", "button", "submit"\]/.test(tv), "while a slider and a text field keep their arrows");

// The picture: a ring, the hover affordances, less paint.
assert.ok(/\.tv :focus \{[\s\S]{0,240}outline: 4px solid/.test(css), "a ring you can see from the sofa");
assert.ok(/\.tv \.poster-link:focus \.poster-play/.test(css), "and hover-only affordances answer to focus");
assert.ok(/backdrop-filter: none !important/.test(css), "the frosted glass is turned off: it is what a set cannot afford");
assert.ok(/\.tv \.nav-item \{ font-size: 15px; \}/.test(css), "text sized for a distance");

// Silk keeps the D-pad for itself, so these are the parts that must work with no key events at all.
const focusin = /document\.addEventListener\("focusin", onFocus, true\)/.test(tv);
const revealsOnFocus = /const onFocus = \(event\) => \{[\s\S]{0,260}reveal\(target\)/.test(tv);
assert.ok(focusin && revealsOnFocus, "whatever the browser's own cursor lands on is brought into view");
assert.ok(/const SECTION_SELECTOR = "main > section, \.shelf, \.anime-grid, \.discover-section, \.spotlight"/.test(tv), "every section is a place the cursor can stop");
assert.ok(/if \(!el\.hasAttribute\("tabindex"\)\) el\.tabIndex = 0;/.test(tv), "and can hold focus");
assert.ok(/function nudge\(fraction\)/.test(tv), "the on-screen buttons move the page a fraction of a screen");
assert.ok(/pad\.append\(button\("up", "▲", "Scroll up"\), button\("down", "▼", "Scroll down"\)\)/.test(tv), "two large buttons, one for each way");
assert.ok(/el\.addEventListener\("pointerdown", \(\) => \{ stop\(\); hold = setInterval/.test(tv), "and a held press keeps going");
assert.ok(/pad\.dataset\.atTop/.test(tv) && /\.tv-pad\[data-at-top="1"\]/.test(css), "a button with nothing left to do is taken away");
assert.ok(/getElementById\("site-navigation"\)\?\.removeAttribute\("inert"\)/.test(tv), "the navigation is focusable on a set even in a narrow window");
// The sidebar keeps the place and the shape it has everywhere else; it may only scroll inside itself.
assert.ok(/\.tv \.sidebar \{\n  max-height: calc\(100vh - 48px\);\n  overflow-y: auto;/.test(css), "the sidebar stays on the left, and can be scrolled inside itself");
assert.ok(!/\.tv \.app-frame \{/.test(css), "and the frame is not reshaped on a set");
assert.ok(!/position: static;/.test(css), "nor is anything unpinned");
assert.ok(/content-visibility: auto;/.test(css), "shelves below the fold are not laid out until they arrive");
assert.ok(/box-shadow: none !important;/.test(css), "blurred shadows are flat on a set");

assert.ok(/function columnScroller\(\)/.test(tv), "a scroll gesture moves the column the focused control lives in");
assert.ok(/const inRoom = room \? scrollerOf\(room, "y"\) : null;/.test(tv), "the room on screen before the page behind it");
assert.ok(/\/\* The flat-fill rule above[\s\S]{0,200}box-shadow: 0 0 0 8px/.test(css), "and the focus ring keeps its glow after the shadows are flattened");


// The site looks like itself on a set. The one navigation that is kept for televisions is the pair
// of scroll buttons, and it exists only in that mode.
assert.ok(!/tv-hub|tv-box|tvReport|jumpTo|looksLikeTv|ct-tv-offer/.test(tv + css), "no boxes, no mode switch, no diagnostics panel");
assert.ok(/if \(!isTv\(\)\) return \(\) => \{\};/.test(tv), "detection is automatic: nothing offers to switch the layout on");
assert.ok(/const pad = buildPad\(\);/.test(tv), "the scroll buttons are built inside television mode only");
assert.ok(!/\.ct-tv-offer/.test(css) && !/tv-pad-home/.test(css), "and no other control was added anywhere");
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
assert.ok(!/TvHub|TV_BOXES|tv-hub/.test(app), "the home screen is the home screen again");

// A Fire TV Stick reports a coarse pointer through Silk; that must never switch the set off.
assert.equal(isTv("Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7233) AppleWebKit/537.36 Silk/116.4", "", (q) => ({ matches: q.includes("coarse") })), true, "a named Fire TV is a set even when it claims a coarse pointer");
assert.equal(isTv("Mozilla/5.0 (Linux; Android 9; AFTKA) Silk/120.3", ""), true, "and so is every other Fire TV model");
assert.equal(isTv("Mozilla/5.0 (Linux; Android 9; KFTRWI) Silk/116.4", "", (q) => ({ matches: q.includes("coarse") })), false, "while a Fire tablet still gets the ordinary site");

// The buttons are cut from the site's own glass: the panel tint, the white hairline, the highlight
// along the top, the soft cast shadow — and no blur, because a frosted panel over a scrolling page
// has to be re-blurred every frame, which is the one cost a stick cannot pay.
const rail = (css.match(/\.tv \.tv-pad \{[\s\S]*?\}/) || [""])[0];
const key = (css.match(/\.tv \.tv-pad-btn \{[\s\S]*?\}/) || [""])[0];
assert.ok(/linear-gradient\(160deg, rgba\(241, 255, 255/.test(rail) && /border: 1px solid rgba\(255, 255, 255, 0.72\)/.test(rail), "the rail drinks the same tint as every other pane");
assert.ok(/inset 0 1px 0 rgba\(255, 255, 255, 0.92\)/.test(rail) && /0 18px 44px rgba\(22, 78, 103, 0.16\) !important/.test(rail), "with the highlight and the soft shadow the glass here always has");
assert.ok(/backdrop-filter: none/.test(rail), "and no blur, which would have to redraw on every frame of the scroll");
assert.ok(/border-radius: 20px/.test(key) && /inset 0 1px 0 #ffffff/.test(key) && /::before/.test(css), "each key is the same rounded glass, with a sheen along its top edge");
assert.ok(/opacity: 1;/.test(key) && /opacity: 0\.24;/.test(css), "opaque enough to read, and only dimmed at the end of the page");

console.log("tv (58 cases)");
