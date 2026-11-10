// Checks that a title page can draw its pictures when a CDN refuses one.
//
// The card grid has always walked a ladder of addresses and fallen back to this site's own copy;
// the title page used to ask once and give up with a placeholder, which is exactly what "the anime
// picture is missing" looks like. These cases pin the same behaviour onto the page.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { artChain, artLadder, artProxy } from "../src/art.js";

const page = readFileSync(new URL("../src/TitlePage.jsx", import.meta.url), "utf8");

const cases = [
  ["the title page walks addresses instead of asking once", () => {
    assert.ok(/import \{ artChain, artLadder \} from "\.\/art\.js"/.test(page), "it uses the shared ladder");
    assert.ok(/function pictureChain\(/.test(page), "one place builds the list");
    assert.ok(/\[\.\.\.artChain\(ladder\), PLACEHOLDER\]/.test(page), "the placeholder is the last address");
    assert.ok(
      /if \(step \+ 1 < sources\.length\) setStep\(step \+ 1\)/.test(page),
      "a failed picture moves to the next address",
    );
  }],
  ["the next address gets a head start, so a refusal costs a moment and not the load", () => {
    const hook = page.slice(page.indexOf("function usePictureWinner("), page.indexOf("function Poster("));
    assert.ok(/setTimeout\(launch, staggerMs\)/.test(hook), "the next address is already on its way");
    assert.ok(/picture\.onerror = \(\) => launch\(\)/.test(hook), "and a prompt refusal skips the stagger");
    assert.ok(/const winner = usePictureWinner\(sources\)/.test(page), "the poster adopts the address that arrives");
    assert.ok(
      /const src = \(!winnerFailed && winner\) \|\| sources\[/.test(page),
      "while the head of the ladder shows at once",
    );
    assert.ok(/setWinnerFailed\(true\)/.test(page), "a winner that later breaks goes back to the ladder");
    assert.ok(!/key=\{`\$\{src\}/.test(page), "the element is not rebuilt, so the picture never blinks to a placeholder");
  }],
  ["the poster keeps every size it knows", () => {
    const poster = page.slice(page.indexOf("function Poster("), page.indexOf("function useFirstPicture("));
    assert.ok(/anime\?\.coverImage\?\.sharp/.test(poster), "the sharpened cover");
    assert.ok(/anime\?\.coverImage\?\.large/.test(poster), "the cover the catalogue gave");
    assert.ok(/anime\?\.cover\b/.test(poster), "and the plain address saved with the entry");
  }],
  ["the backdrop paints at once and repairs itself if it refuses", () => {
    assert.ok(/new Image\(\)/.test(page), "a detached picture asks as well");
    assert.ok(
      /const bannerUrl = bannerWinner \|\| bannerSources\[0\]/.test(page),
      "the first address goes into the stylesheet immediately",
    );
    assert.ok(/"--title-banner": bannerUrl \? /.test(page), "and the gradient shows when there is none at all");
    assert.ok(/\"\/aero-world\.jpg\",\s*\n\s*\];/.test(page), "the wide artwork this site ships is the last fallback");
  }],
  ["the ladder itself gives a refused picture a second address", () => {
    const cover = "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1-abc.jpg";
    const ladder = artLadder(cover);
    assert.equal(ladder[0], cover);
    const chain = artChain(ladder);
    assert.equal(chain[0], cover, "the browser tries the CDN first");
    assert.equal(chain[1], artProxy(cover), "and this site's copy is right behind it");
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
