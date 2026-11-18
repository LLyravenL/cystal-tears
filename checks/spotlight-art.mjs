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

// ── the case becomes a card once the slide stacks ────────────────────────────
assert.match(css, /@media \(max-width: 1100px\) \{[\s\S]*?\.spotlight-ornament \{[\s\S]*?position: relative/, "a stacked slide turns the case into its own card");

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
  assert.ok(s.keepsakeName && s.keepsakeName.length < 40, `${anime.id} has a short keepsake caption`);
}

// ── markup keeps a real heading ───────────────────────────────────────────────
assert.match(app, /<h2 className="hero-wordmark">/, "the wordmark is still an h2");
assert.match(app, /<span className="hero-logo-name">\{titleOf\(hero\)\}<\/span>/, "the h2 contains the series title");
assert.match(app, /className="hero-logo"/, "the logo sits inside the heading");
assert.match(app, /logo-missing/, "a broken logo falls back to the typed title");
assert.match(css, /\.hero-logo-name\s*\{[\s\S]*?clip-path: inset\(50%\)/, "the typed title is visually hidden, not removed");
assert.match(css, /h2\.logo-missing \.hero-logo-name\s*\{[\s\S]*?clip-path: none/, "the fallback makes it visible again");
assert.match(css, /\.spotlight-ornament::before/, "desktop draws the glass case");
assert.match(css, /\.spotlight-ornament::after/, "and its shelf");
assert.match(css, /\.spotlight-ornament::before,\n  \.spotlight-ornament::after \{ content: none; \}/, "and the stacked card switches both off");
assert.match(css, /@media \(max-width: 1100px\)[\s\S]*?\.spotlight-ornament \{[\s\S]*?border-radius: 12px/, "the stacked card has its own glass edge");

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
      if (label === "desktop") {
        const caseShown = await hero.locator(".spotlight-ornament").evaluate((el) => {
          const s = getComputedStyle(el, "::before");
          return s.content !== "none" && s.content !== "normal";
        });
        assert.ok(caseShown, "desktop: the display case is drawn");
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
