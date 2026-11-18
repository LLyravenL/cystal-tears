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
assert.match(css, /\.spotlight-ornament\.is-left \{[\s\S]*?left:/, "the left side is a real placement");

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
  assert.ok(!/chiyo-chichi/.test(s.keepsake), `${anime.id} does not use the retired Chiyo-chichi charm`);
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

// ── one ornament painted at a time ────────────────────────────────────────────
assert.match(app, /const ornamentAt\b/, "the spotlight tracks which ornament may be painted");
assert.match(app, /ornamentAt === current &&/, "only the active slide mounts its ornament image");

// ── live page ─────────────────────────────────────────────────────────────────
// The decorative pieces are aria-hidden, so the heading remains the accessible name of the slide.
if (!process.env.CT_SKIP_BROWSER) {
  const executablePath = process.env.CHROMIUM_PATH;
  const browser = await chromium.launch({
    executablePath: executablePath || undefined,
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
  });
  try {
    for (const [label, width, height] of [["desktop", 1280, 1000], ["phone", 390, 844]]) {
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
      await page.waitForSelector(".spotlight .hero-copy", { timeout: 30000 });
      await page.waitForTimeout(1200);

      const hero = page.locator(".hero.spotlight").first();
      const heading = await hero.locator("h2").first().innerText();
      assert.ok(heading.trim().length > 1, `${label}: the slide still has a readable heading (${heading})`);

      const logo = hero.locator("img.hero-logo");
      assert.equal(await logo.count(), 1, `${label}: the wordmark is on the slide`);
      const logoLoaded = await logo.evaluate((img) => img.complete && img.naturalWidth > 0);
      assert.ok(logoLoaded, `${label}: the wordmark image decoded`);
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

      // The object rests in empty space: never on the poster art and never on the copy or the buttons.
      const box = await hero.evaluate(() => {
        const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
        return { object: r(".spotlight-ornament .ornament-object"), art: r(".spotlight-artwork"), copy: r(".spotlight .hero-copy"), primary: r(".spotlight .primary"), save: r(".spotlight .hero-save"), controls: r(".spotlight-controls"), hero: r(".hero.spotlight") };
      });
      const hit = (a, b) => a && b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      assert.ok(box.object.w > 8 && box.object.h > 8, `${label}: the object is drawn`);
      for (const key of ["art", "copy", "primary", "save"]) {
        assert.ok(!hit(box.object, box[key]), `${label}: the object clears the ${key}`);
      }
      assert.ok(box.object.x >= box.hero.x && box.object.y >= box.hero.y, `${label}: the object stays inside the slide`);
      assert.ok(box.object.x + box.object.w <= box.hero.x + box.hero.w + 1 && box.object.y + box.object.h <= box.hero.y + box.hero.h + 1, `${label}: and does not spill out`);

      if (label === "phone") {
        const fit = await hero.locator(".spotlight-image.active img").evaluate((img) => getComputedStyle(img).objectFit);
        assert.equal(fit, "cover", "phone: the poster fills its box instead of leaving gaps");
      }

      const ornamentCount = await hero.locator(".spotlight-ornament img.ornament-object").count();
      assert.equal(ornamentCount, 1, `${label}: exactly one ornament is mounted`);
      assert.ok(requested.length <= 1, `${label}: one ornament was downloaded, got ${requested.length}`);

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 1, `${label}: the ornament does not widen the page (${overflow}px)`);

      // Moving to the next series swaps the ornament in place.
      const dots = await hero.locator(".hero-dots button").count();
      if (dots > 1) {
        await hero.locator(".hero-dots button").nth(1).click();
        await page.waitForTimeout(700);
        await page.evaluate(async () => {
          const img = document.querySelector(".spotlight-ornament .ornament-object");
          if (img) await img.decode().catch(() => {});
        });
        const nextSrc = await hero.locator(".spotlight-ornament img.ornament-object").getAttribute("src");
        assert.match(nextSrc, /\/featured\/keepsakes\//, `${label}: the next slide has its own ornament`);
        assert.ok(requested.length <= 2, `${label}: stepping once only adds one more bitmap`);
      }

      assert.deepEqual(errors, [], `${label}: no page errors`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

console.log("featured spotlight: wordmarks, keepsakes and one-at-a-time loading all pass");
