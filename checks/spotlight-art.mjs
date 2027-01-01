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

// ── data and assets ───────────────────────────────────────────────────────────
assert.equal(featured.length, 5, "the featured set still has five series");
assert.equal(featured[0].id, 477, "Aria leads the spotlight");
for (const anime of featured) {
  const s = anime.spotlight;
  assert.ok(s, `${anime.id} has spotlight artwork configured`);
  for (const key of ["logo", "keepsake"]) {
    const url = s[key];
    assert.ok(url && url.startsWith("/featured/"), `${key} for ${anime.id} is a local asset`);
    const file = new URL(`public${url}`, root);
    assert.ok(existsSync(file), `${url} exists in public/`);
    assert.ok(statSync(file).size > 1000, `${url} is not an empty placeholder`);
    assert.match(url, /\.webp$/, `${url} is the optimised raster copy`);
  }
  if (anime.id === 477) assert.equal(s.keepsake, "/featured/keepsakes/gondola.webp", "Aria uses the gondola");
  if (anime.id === 512) assert.equal(s.keepsake, "/featured/keepsakes/broom.webp", "Kiki uses her broom");
  if (anime.id === 223) assert.equal(s.keepsake, "/featured/keepsakes/four-star-ball.webp", "Dragon Ball uses the Four-Star Ball");
  if (anime.id === 431) assert.equal(s.keepsake, "/featured/keepsakes/moving-castle.webp", "Howl uses the walking castle");
  if (anime.id === 1943) assert.equal(s.keepsake, "/featured/keepsakes/parade-refrigerator.webp", "Paprika uses the dream-parade refrigerator");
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
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--force-device-scale-factor=2"],
  });
  try {
    for (const [label, width, height] of [
      ["wide desktop", 1920, 1080], ["desktop", 1280, 1000], ["landscape tablet", 1000, 600],
      ["portrait tablet", 800, 1200], ["landscape phone", 740, 390], ["poster with inline actions", 601, 990],
      ["portrait phone", 390, 844], ["small phone", 320, 568],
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
        const intrinsic = await ornament.evaluate(async (img) => {
          await img.decode();
          return { width: img.naturalWidth, height: img.naturalHeight };
        });
        const intrinsicRatio = intrinsic.width / intrinsic.height;
        await hero.locator(".spotlight-image.active picture img").evaluate((img) => img.decode());
        assert.ok(requested.length <= i + 1, `${slide}: only visited ornaments have been requested`);

        const { object, art, card, buttons, undecoratedButtons, controls } = await hero.evaluate((el) => {
          const rect = (node) => node.getBoundingClientRect().toJSON();
          const actionRects = () => Array.from(el.querySelectorAll(".hero-actions button"), rect);
          const stage = el.querySelector(".spotlight-artwork");
          const prop = stage.querySelector(".spotlight-ornament");
          const layout = {
            object: rect(prop.querySelector("img")), art: rect(stage.querySelector(".spotlight-image.active")),
            card: rect(el), buttons: actionRects(), controls: rect(el.querySelector(".spotlight-controls")),
          };
          // Compare with the same slide without decoration. Only stacked banners reserve
          // an extra 36px row gap; phone and desktop action positions stay unchanged.
          stage.classList.remove("has-keepsake");
          prop.style.display = "none";
          const scrollShift = layout.card.top - el.getBoundingClientRect().top;
          layout.undecoratedButtons = actionRects().map(b => ({ ...b,
            y: b.y + scrollShift, top: b.top + scrollShift, bottom: b.bottom + scrollShift }));
          prop.style.removeProperty("display");
          stage.classList.add("has-keepsake");
          return layout;
        });
        if (width <= 760) {
          const phoneHeight = Math.min(intrinsic.height, 116, Math.min(144, art.width * 0.42) / intrinsicRatio);
          assert.ok(Math.abs(object.height - phoneHeight) < 1, `${slide}: the phone keepsake retains its size`);
        } else {
          assert.ok(object.width <= (width >= 1101 ? 111 : 161) && object.height <= (width >= 1101 ? 75 : 101) && Math.max(object.width, object.height) >= (width >= 1101 ? 50 : 95), `${slide}: readable, bounded banner keepsake`);
        }
        assert.ok(Math.abs(object.width - object.height * intrinsicRatio) < 1, `${slide}: the cutout isn't stretched`);
        assert.ok(Math.abs(object.top + object.height / 2 - art.bottom) < 1, `${slide}: half the keepsake hangs below the artwork`);
        const onLeft = width > 760 && width < 1101 && [431, 1943].includes(anime.id);
        const inset = onLeft ? object.left - art.left : art.right - object.right;
        assert.ok(inset >= 0 && inset <= 24, `${slide}: keepsake is on the ${onLeft ? "left" : "right"}`);
        if (onLeft) {
          const wordmark = await hero.locator('.hero-logo').boundingBox();
          assert.ok(object.bottom <= wordmark.y || object.right <= wordmark.x || object.left >= wordmark.x + wordmark.width,
            `${slide}: left keepsake does not cover the wordmark`);
        }
        assert.ok(object.bottom <= card.bottom, `${slide}: the keepsake fits in the slide`);
        const visibleFraction = await ornament.evaluate((img) => new Promise((resolve) => {
          const observer = new IntersectionObserver(([entry]) => {
            observer.disconnect();
            resolve(entry.intersectionRatio);
          }, { root: img.closest(".hero.spotlight") });
          observer.observe(img);
        }));
        assert.ok(visibleFraction > 0.99, `${slide}: the overhanging half isn't clipped`);
        if (width > 760 && width < 1101) {
          for (let j = 0; j < buttons.length; j++) {
            assert.equal(buttons[j].x, undecoratedButtons[j].x, `${slide}: action horizontal position unchanged`);
            assert.equal(buttons[j].width, undecoratedButtons[j].width, `${slide}: action size unchanged`);
            assert.ok(Math.abs(buttons[j].y - undecoratedButtons[j].y - 36) < 1, `${slide}: extra clearance, not a cropped banner`);
          }
        } else {
          assert.deepEqual(buttons, undecoratedButtons, `${slide}: Explore anime and My List keep their positions`);
        }
        for (const b of [...buttons, controls]) {
          assert.ok(object.right <= b.left || object.left >= b.right || object.bottom <= b.top || object.top >= b.bottom, `${slide}: actions and controls are clear`);
        }
        for (const button of await hero.locator(".hero-actions button").all()) await button.click({ trial: true });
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
    // Mobile Chrome can have fractional layout widths even when innerWidth is rounded.
    // Exercise real mobile media queries, not rounded Playwright viewport dimensions.
    const mobile = await browser.newPage({ viewport: { width: 800, height: 1340 },
      isMobile: true, hasTouch: true, deviceScaleFactor: 1.33, reducedMotion: "reduce" });
    await mobile.goto(base, { waitUntil: "domcontentloaded" });
    if (process.env.SITE_PASSWORD) {
      await mobile.locator('input[type="password"]').fill(process.env.SITE_PASSWORD);
      await mobile.getByRole("button", { name: /continue/i }).click();
    }
    const hero = mobile.locator(".hero.spotlight");
    await hero.getByRole("button", { name: "Pause featured slideshow" }).click();
    for (const width of [600.5, 760.5, 1100.5]) {
      await mobile.locator('meta[name="viewport"]').evaluate((el, w) => {
        el.content = `width=${w}`;
      }, width);
      await mobile.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      if (width === 600.5) assert.equal(await mobile.evaluate(() =>
        !matchMedia('(max-width:600px)').matches && !matchMedia('(min-width:601px)').matches),
      true, "the fractional-width regression really exercises the old media-query gap");
      for (const anime of featured) {
        await hero.locator('.ornament-object').evaluate(img => img.decode());
        const position = await hero.evaluate(el => {
          const art = el.querySelector('.spotlight-artwork').getBoundingClientRect();
          const object = el.querySelector('.ornament-object').getBoundingClientRect();
          return { left: object.left - art.left, right: art.right - object.right };
        });
        const onLeft = width > 760 && [431, 1943].includes(anime.id);
        assert.ok(Math.abs(position[onLeft ? 'left' : 'right'] - 12) < 1,
          `${width}px, ${anime.id}: correct side at fractional banner boundaries`);
        const save = hero.locator('.hero-save');
        for (const saved of [true, false]) {
          await save.click();
          assert.equal(await save.locator('.lucide-check').count(), Number(saved));
          const gap = await hero.evaluate(el => {
            const object = el.querySelector('.ornament-object').getBoundingClientRect();
            const buttons = [...el.querySelectorAll('.hero-actions button')].map(b => b.getBoundingClientRect());
            return Math.min(...buttons.map(b => b.top - object.bottom));
          });
          assert.ok(gap >= 7, `${width}px, ${anime.id}, saved=${saved}: visible shadow clearance (${gap})`);
        }
        await hero.getByRole('button', { name: 'Next featured anime' }).click();
      }
    }
    await mobile.close();
  } finally {
    await browser.close();
  }
}

console.log("featured spotlight: wordmarks, keepsakes and one-at-a-time loading all pass");
