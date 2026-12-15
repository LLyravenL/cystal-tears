// Checks for the picture pipeline the title page (and every card) draws through.
//
// The bug this exists for: the ladder put this site's copy of a picture immediately behind each
// address, so a "sharper" size that does not exist spent a full round trip to our own server —
// failing at a URL the browser already knew was dead — before the browser was allowed to try the
// size it had in its cache. That is what "the picture appears after a while" was.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  artChain,
  artLadder,
  artOrder,
  artPicture,
  artProxy,
  createArtMemory,
  createArtOrder,
} from "../src/art.js";

const page = readFileSync(new URL("../src/TitlePage.jsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

const MAL_LARGE = "https://cdn.myanimelist.net/images/anime/1517/142072l.jpg";
const MAL_UPLOAD = "https://cdn.myanimelist.net/images/anime/1517/142072.jpg";
const ANILIST = "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1-abc.jpg";

// A storage stand-in that behaves like localStorage.
function memoryStorage() {
  const data = {};
  return {
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = String(value);
    },
  };
}

const cases = [
  ["every direct size comes before any copy this site serves", () => {
    const list = artPicture(MAL_LARGE);
    const firstHop = list.findIndex((url) => url.startsWith("/api/art"));
    assert.ok(firstHop > 0, "the copies are there");
    assert.ok(list.slice(firstHop).every((url) => url.startsWith("/api/art")), "and they all come last");
    assert.deepEqual(list.slice(0, firstHop), artLadder(MAL_LARGE), "the direct ladder is untouched and in order");
  }],
  ["two sizes of one picture never put a server round trip between them", () => {
    const list = artPicture(MAL_LARGE, MAL_UPLOAD);
    const firstHop = list.findIndex((url) => url.startsWith("/api/art"));
    assert.ok(firstHop > 0, "there is a copy");
    for (const url of list.slice(0, firstHop)) {
      assert.ok(!url.startsWith("/api/art"), "nothing before the copies costs a server round trip");
    }
    assert.ok(list.slice(0, firstHop).includes(MAL_UPLOAD), "the size the browser may already have is in front");
  }],
  ["a picture of our own has no copy to fall back to", () => {
    assert.deepEqual(artPicture("/aero-world.jpg"), ["/aero-world.jpg"]);
    assert.deepEqual(artPicture(""), []);
  }],
  ["an address that refused is not asked again", () => {
    const storage = memoryStorage();
    const memory = createArtMemory({ storage, now: () => 1_000_000 });
    assert.equal(memory.refused(MAL_LARGE), false, "nothing is known yet");
    memory.note(MAL_LARGE, false, 404);
    assert.equal(memory.refused(MAL_LARGE), true, "a 404 is remembered");
    memory.note(MAL_LARGE, true);
    assert.equal(memory.refused(MAL_LARGE), false, "and a picture that arrives is forgotten as a failure");
    const restored = createArtMemory({ storage, now: () => 1_000_000 });
    assert.equal(restored.refused(MAL_UPLOAD), false, "another address is unaffected");
  }],
  ["a rate limit is forgiven, a missing file is not", () => {
    const storage = memoryStorage();
    let t = 1_000_000;
    const memory = createArtMemory({ storage, now: () => t });
    memory.note(ANILIST, false, 429);
    assert.equal(memory.refused(ANILIST), true, "busy means: not right now");
    t += 121_000;
    assert.equal(memory.refused(ANILIST), false, "two minutes later it is worth asking again");
    memory.note(MAL_LARGE, false, 404);
    t += 6 * 86400000;
    assert.equal(memory.refused(MAL_LARGE), true, "a week later the file is still missing");
    t += 2 * 86400000;
    assert.equal(memory.refused(MAL_LARGE), false, "and eventually it is tried again");
  }],
  ["an unexplained failure is forgiven sooner than a missing file", () => {
    const storage = memoryStorage();
    let t = 1_000_000;
    const memory = createArtMemory({ storage, now: () => t });
    memory.note(ANILIST, false, 0); // a phone that lost its signal, a request it never answered
    assert.equal(memory.refused(ANILIST), true);
    t += 61 * 60 * 1000;
    assert.equal(memory.refused(ANILIST), false, "an hour is enough to stop trusting a blip");
  }],
  ["the order skips what this browser knows is dead, and never empties the list", () => {
    const storage = memoryStorage();
    const memory = createArtMemory({ storage, now: () => 1_000_000 });
    const order = createArtOrder(memory);
    memory.note(MAL_UPLOAD, false, 404); // the "sharper" size does not exist
    assert.ok(order(MAL_LARGE).length > 0);
    assert.ok(!order(MAL_LARGE).includes(MAL_UPLOAD), "the dead size is skipped");
    assert.ok(order(MAL_LARGE).includes(MAL_LARGE), "the one that works is still there");
    const bad = "https://s4.anilist.co/nope.jpg";
    // Everything refused: the list is returned anyway rather than leaving a card with nothing.
    const all = artPicture(bad);
    for (const url of all) memory.note(url, false, 404);
    assert.deepEqual(order(bad), all, "a remembered failure is a hint, not a verdict");
  }],
  ["the title page walks one address at a time", () => {
    const hook = page.slice(page.indexOf("function usePictureWalk("), page.indexOf("function useBackdrop("));
    assert.ok(/setStep\(\(current\) => Math\.min\(current \+ 1, last\)\)/.test(hook), "a refusal moves to the next address");
    assert.ok(/setTimeout\(\(\) => noteRefused\(src\), timeoutMs\)/.test(hook), "so does a stalled one, after its chance");
    assert.equal((hook.match(/new Image\(\)/g) || []).length, 1, "exactly one picture is asked for at a time");
    assert.ok(!/setTimeout\(launch/.test(hook), "nothing is raced against a second copy");
  }],
  ["the poster is only handed an address that has already loaded", () => {
    // An <img> paints the browser's broken-picture glyph for every address that fails. Two of
    // those, one after the other, is the blink this replaced.
    const hook = page.slice(page.indexOf("function usePictureWalk("), page.indexOf("function useBackdrop("));
    assert.ok(/const picture = new Image\(\);/.test(hook), "the page asks first, with something that paints nothing");
    assert.ok(/setShown\(url\)/.test(hook), "and remembers what arrived");
    const poster = page.slice(page.indexOf("function Poster("), page.indexOf("export default function TitlePage("));
    assert.ok(/if \(!shown\) return null;/.test(poster), "until then there is no element to show a broken frame");
    assert.ok(/src=\{shown\}/.test(poster), "the element only ever holds an address that arrived");
    assert.ok(!/key=\{/.test(poster), "and it is never rebuilt, so the picture does not blank between addresses");
  }],
  ["the backdrop is one address at a time too", () => {
    assert.ok(/function useBackdrop\(/.test(page), "the style rule gets a chooser of its own");
    assert.ok(/chooseBackdrop\(sources/.test(page), "which ranks its addresses");
    const chooser = readFileSync(new URL("../src/backdrop-choice.js", import.meta.url), "utf8");
    assert.ok(/load\(url\)\.then\(\(ok\) => \{[\s\S]*fail\(i\)/.test(chooser), "a refused backdrop moves on at once");
    assert.ok(/useBackdrop\(bannerSources, tmdbKey, 2600, customBannerSources\)/.test(page), "and the stylesheet follows it");
    assert.ok(/"--title-banner": bannerUrl \? /.test(page), "with the gradient alone when there is nothing at all");
  }],
  ["the page and the cards share one memory of what works", () => {
    assert.ok(/import \{ artMemory, artOrder, artPicture \} from "\.\/art\.js"/.test(page), "the title page uses it");
    assert.ok(/artMemory\.refused\(url\)/.test(app), "the cards skip what it remembers as dead");
    assert.ok(/artMemory\.note\(src, true\)/.test(app), "and record what does arrive");
    assert.ok(/artMemory\.note\(src, false\)/.test(app), "and what does not");
  }],
  ["a card does not flash a broken picture either", () => {
    const thumb = app.slice(app.indexOf("function Thumb("), app.indexOf("class Boundary"));
    assert.ok(/const \[readyFor, setReadyFor\] = useState\(""\)/.test(thumb), "it remembers the address that arrived");
    assert.ok(/opacity: readyFor === src \? 1 : 0/.test(thumb), "and stays transparent until one has");
    assert.ok(/setReadyFor\(src\)/.test(thumb), "a load reveals it");
  }],
  ["the music room still gets its copy first", () => {
    // A CSS background cannot walk, so the room keeps the interleaved order it depends on.
    assert.deepEqual(artChain([ANILIST], true), [artProxy(ANILIST), ANILIST]);
  }],
];

let failures = 0;
for (const [name, fn] of cases) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL: ${name}\n  ${error.message}`);
  }
}
console.log(failures ? `${failures} failed` : `title art (${cases.length} cases)`);
process.exit(failures ? 1 : 0);
