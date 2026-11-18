// Checks the featured spotlight's wordmarks and keepsakes.
//
// Each featured series can carry its own logo and one small keepsake from the show. Two things
// have to stay true: the slide still has a real heading for screen readers and search engines, and
// a visit to Home downloads one ornament, not five.
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { chromium } from "playwright-core";

const root = new URL("../", import.meta.url);
const app = readFileSync(new URL("src/App.jsx", root), "utf8");
const css = readFileSync(new URL("src/watch-performance.css", root), "utf8");
const featured = JSON.parse(readFileSync(new URL("src/featured.json", root), "utf8"));
const base = process.env.CT_BASE_URL || "http://localhost:5173";

// ── the object is bare: no case, no card, no caption ─────────────────────────
assert.doesNotMatch(css, /ornament-caption|ornament-label/, "the keepsake carries no caption pill");
assert.doesNotMatch(css, /\.spotlight-ornament::before|\.spotlight-ornament::after/, "no glass case or shelf is drawn behind the keepsake");
assert.doesNotMatch(app, /ornament-caption|ornament-label/, "and no caption is rendered");
assert.match(css, /\.spotlight-ornament \.ornament-object \{[\s\S]*?drop-shadow/, "the object stands on its own shadow");

// ── each keepsake knows its side ─────────────────────────────────────────────
const sideOf = (id) => featured.find((a) => a.id === id)?.spotlight?.keepsakeSide;
assert.equal(sideOf(101), "right", "Air keeps its object on the right");
assert.equal(sideOf(5680), "right", "K-ON! keeps its object on the right");
assert.equal(sideOf(66), "right", "Azumanga keeps its object on the right");
assert.equal(sideOf(180425), "left", "With You and the Rain puts its object on the left");
assert.equal(sideOf(16742), "left", "WataMote puts its object on the left");
assert.match(app, /className=\{`spotlight-ornament is-\$\{keepsakeSide\(hero\)\}`\}/, "the slide places the object by its side");
assert.match(css, /@media \(orientation: landscape\)\s*\{\s*\.spotlight-ornament\.is-left/, "only landscape uses the title-specific corner");

// ── data and assets ───────────────────────────────────────────────────────────
assert.equal(featured.length, 5, "the featured set still has five series");
for (const anime of featured) {
  const s = anime.spotlight;
  assert.ok(s, `${anime.id} has spotlight artwork configured`);
  for (const key of ["logo", "keepsake"]) {
    const url = s[key];
    assert.ok(url && url.startsWith("/featured/"), `${key} for ${anime.id} is a local asset`);
    const file = new URL(`public${url}`, root);
    assert.ok(existsSync(file), `${url} exists in public/`);
    assert.ok(statSync(file).size > 1000, `${url} is not an empty placeholder`);
    assert.ok(/\.webp$/.test(url), `${url} is the optimised copy`);
  }
  assert.ok(s.keepsakeName && s.keepsakeName.length < 40, `${anime.id} still names its keepsake in the data`);
}

// ── markup keeps a real heading ───────────────────────────────────────────────
assert.match(app, /<h2 className="hero-wordmark">/, "the wordmark is still an h2");
assert.match(app, /<span className="hero-logo-name">\{titleOf\(hero\)\}<\/span>/, "the h2 contains the series title");
assert.match(app, /className="hero-logo"/, "the logo sits inside the heading");
assert.match(app, /logo-missing/, "a broken logo falls back to the typed title");
assert.match(css, /\.hero-logo-name\s*\{[\s\S]*?clip-path: inset\(50%\)/, "the typed title is visually hidden, not removed");
assert.match(css, /h2\.logo-missing \.hero-logo-name\s*\{[\s\S]*?clip-path: none/, "the fallback makes it visible again");
// ── the phone poster fills its box instead of leaving slivers of sky ─────────
assert.match(css, /@media \(max-width: 760px\) \{[\s\S]*?\.spotlight \.spotlight-image picture img \{[\s\S]*?object-fit: cover !important/, "the phone poster covers its box");
assert.match(css, /@media \(max-width: 760px\) \{[\s\S]*?width: 104% !important/, "and the fill is a slight overscan, not a heavy crop");

// ── live page ─────────────────────────────────────────────────────────────────
// The decorative pieces are aria-hidden, so the heading remains the accessible name of the slide.
if (!process.env.CT_SKIP_BROWSER) {
  const executablePath = process.env.CHROMIUM_PATH;
  const browser = await chromium.launch({
    executablePath: executablePath || undefined,
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
  });
  try {
    for (const [label, width, height] of [
      ["desktop", 1280, 1000], ["landscape tablet", 1000, 600], ["portrait tablet", 800, 1200],
      ["landscape phone", 740, 390], ["portrait phone", 390, 844], ["small phone", 320, 568],
    ]) {
      const page = await browser.newPage({ viewport: { width, height } });
      const requested = [];
      page.on("request", (r) => {
        if (/\/featured\/keepsakes\//.test(r.url())) requested.push(r.url());
      });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));

      await page.goto(`${base}/`, { waitUntil: "domcontentloaded" });
      if (process.env.SITE_PASSWORD) {
        await page.locator('input[type="password"]').fill(process.env.SITE_PASSWORD);
        await page.getByRole("button", { name: /continue/i }).click();
      }
      const hero = page.locator(".hero.spotlight").first();
      await hero.getByRole("button", { name: "Pause featured slideshow" }).click();
      const heading = await hero.locator("h2").first().innerText();
      assert.ok(heading.trim().length > 1, `${label}: the slide still has a readable heading (${heading})`);

      const logo = hero.locator("img.hero-logo");
      assert.equal(await logo.count(), 1, `${label}: the wordmark is on the slide`);
      await logo.evaluate((img) => img.decode());
      const chrome = await hero.locator(".spotlight-ornament").evaluate((el) => {
        const before = getComputedStyle(el, "::before");
        const after = getComputedStyle(el, "::after");
        const s = getComputedStyle(el);
        return {
          casePainted: before.content !== "none" && before.content !== "normal",
          shelfPainted: after.content !== "none" && after.content !== "normal",
          framed: s.backgroundImage !== "none" || parseFloat(s.borderTopWidth) > 0,
          labels: el.querySelectorAll(".ornament-caption, .ornament-label").length,
          caption: el.textContent.trim(),
        };
      });
      assert.equal(chrome.casePainted + chrome.shelfPainted + Number(chrome.framed), 0, `${label}: the object has no case, shelf or card`);
      assert.equal(chrome.labels + chrome.caption.length, 0, `${label}: the object has no caption`);

      const ornament = hero.locator(".spotlight-ornament .ornament-object");
      for (const [i, anime] of featured.entries()) {
        if (i) await hero.getByRole("button", { name: "Next featured anime" }).click();
        const slide = `${label}, ${anime.title.english}`;
        assert.equal(await ornament.count(), 1, `${slide}: exactly one ornament is mounted`);
        assert.equal(await ornament.getAttribute("src"), anime.spotlight.keepsake, `${slide}: the ornament matches the slide`);
        const intrinsicRatio = await ornament.evaluate(async (img) => {
          await img.decode();
          return img.naturalWidth / img.naturalHeight;
        });
        await hero.locator(".spotlight-image.active picture img").evaluate((img) => img.decode());
        assert.ok(requested.length <= i + 1, `${slide}: only visited ornaments have been requested`);

        const { object, art, copy, controls } = await hero.evaluate((el) => {
          const rect = (s) => el.querySelector(s).getBoundingClientRect().toJSON();
          return { object: rect(".ornament-object"), art: rect(".spotlight-artwork"), copy: rect(".hero-copy"), controls: rect(".spotlight-controls") };
        });
        // Tall cutouts can use the height of a poster, but must also fit a shallow tablet banner.
        assert.ok(Math.max(object.width, object.height) >= Math.min(110, art.height * 0.8) - 1, `${slide}: the keepsake is large enough to see`);
        assert.ok(Math.abs(object.width - object.height * intrinsicRatio) < 1, `${slide}: the cutout isn't stretched`);
        const gaps = { left: object.left - art.left, right: art.right - object.right, top: object.top - art.top, bottom: art.bottom - object.bottom };
        assert.ok(Object.values(gaps).every((gap) => gap >= -1), `${slide}: the entire object is on the artwork`);
        const side = width > height ? anime.spotlight.keepsakeSide : "right";
        assert.ok(gaps[side] <= 24 && gaps.bottom <= 24, `${slide}: the object hugs the bottom-${side} corner`);
        for (const b of [copy, controls]) {
          assert.ok(object.right <= b.left || object.left >= b.right || object.bottom <= b.top || object.top >= b.bottom, `${slide}: copy and controls are clear`);
        }
      }
      if (width <= 760) {
        const fit = await hero.locator(".spotlight-image.active img").evaluate((img) => getComputedStyle(img).objectFit);
        assert.equal(fit, "cover", `${label}: the poster fills its box instead of leaving gaps`);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 1, `${label}: the ornament does not widen the page (${overflow}px)`);

      assert.deepEqual(errors, [], `${label}: no page errors`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

console.log("featured spotlight: wordmarks, keepsakes and one-at-a-time loading all pass");
