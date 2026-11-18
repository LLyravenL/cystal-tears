// Run against `npm run dev`. The entrance is real; catalogue fixtures keep this
// visual/interaction check independent of third-party uptime and rankings.
import "dotenv/config";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium, expect } from "@playwright/test";

const base = process.env.TEST_BASE_URL || "http://localhost:5173";
const password = process.env.SITE_PASSWORD;
if (!password) throw Error("Set SITE_PASSWORD before running the mobile Home check.");
const featured = JSON.parse(readFileSync(new URL("../src/featured.json", import.meta.url), "utf8"));
const listings = featured.map(a => ({ mal_id: a.idMal, title: a.title.english, type: a.format, year: a.seasonYear,
  images: { jpg: { large_image_url: a.coverImage.large } } }));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const access = await (await p.request.get(base + "/api/access")).json();
  assert.equal((await p.request.post(base + "/api/access/unlock", {
    headers: { "X-CSRF-Token": access.csrf }, data: { password },
  })).status(), 200);
  let offline = false;
  await p.route("**/tenrai-api/**", r => r.fulfill(offline ? { status: 503, json: {} } : {
    json: { data: r.request().url().endsWith("/full") ? listings[0] : listings },
  }));
  await p.route("**/api/anilist", r => r.fulfill({ json: { data: { Page: { media: [] } } } }));
  await p.route("https://**", r => new URL(r.request().url()).origin === new URL(base).origin ? r.fallback() : r.abort());
  await p.addInitScript(() => localStorage.setItem("ct-music-enabled", "false"));
  const errors = [], mobileImages = new Set();
  p.on("pageerror", e => errors.push(e.message));
  p.on("request", r => { if (r.url().includes("/featured/skywater/")) mobileImages.add(new URL(r.url()).pathname); });
  await p.clock.install();
  await p.goto(base, { waitUntil: "domcontentloaded" });
  const button = name => p.getByRole("button", { name, exact: true });
  const title = p.locator(".sky-copy h2");
  const artLoaded = url => p.waitForFunction(path => {
    const img = document.querySelector(".spotlight-image.active img");
    return img?.currentSrc.endsWith(path) && img.complete && img.naturalWidth > 0;
  }, url);
  await artLoaded(featured[0].mobileArtwork);
  assert.deepEqual([...mobileImages].filter(path => !path.endsWith("/shore.webp")), [featured[0].mobileArtwork]);
  await expect(p.locator(".home-shelves h2").first()).toHaveText("Popular");
  await p.clock.fastForward(11001);
  await expect(title).toHaveText("K-ON!");
  await button("Pause featured slideshow").click();
  await p.clock.fastForward(12000);
  await expect(title).toHaveText("K-ON!");
  await button("Previous featured anime").click();
  for (const anime of featured) {
    await button(`Feature ${anime.title.english}`).click();
    await artLoaded(anime.mobileArtwork);
    await expect(title).toHaveText(anime.shortTitle || anime.title.english);
  }
  await button("Next featured anime").click(); // wrap to Air
  const save = p.locator(".sky-actions").getByRole("button", { name: "My List" });
  await save.click(); await expect(save).toHaveAttribute("aria-pressed", "true");
  await save.click(); await expect(save).toHaveAttribute("aria-pressed", "false");
  await button("Toggle navigation").click(); await expect(p.locator(".sidebar")).toBeVisible();
  await p.keyboard.press("Escape"); await expect(button("Toggle navigation")).toBeFocused();
  await p.locator(".sky-actions .primary").click(); await expect(p.locator(".view-title")).toBeVisible();
  assert.equal(await p.locator(".skywater-home").count(), 0);
  await p.goBack();
  const search = p.getByRole("textbox", { name: "Search anime" });
  await search.fill("Air"); await search.press("Enter"); await expect(p.locator(".view-search")).toBeVisible();
  await p.goBack();
  await p.locator(".sky-mast .account-button").click(); await expect(p.locator(".view-profile")).toBeVisible();
  await p.goBack();

  for (const [width, height] of [[320, 568], [600, 870], [667, 375], [760, 930], [768, 1024], [1280, 800]]) {
    await p.setViewportSize({ width, height });
    await expect(p.locator(width <= 760 ? ".sky-mast" : ".hero.spotlight")).toBeVisible();
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `overflow at ${width}`);
  }
  mobileImages.clear();
  await p.reload(); await expect(p.locator(".hero.spotlight")).toBeVisible();
  assert.equal(mobileImages.size, 0, "desktop does not fetch mobile plates");
  await p.goto(base + "/?tv=1");
  await p.setViewportSize({ width: 390, height: 844 });
  await expect(p.locator("html.tv .hero.spotlight")).toBeVisible();
  assert.equal(await p.locator(".sky-mast").count(), 0);
  assert.equal(mobileImages.size, 0, "TV does not fetch mobile plates");

  offline = true;
  await p.evaluate(() => localStorage.clear());
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.route("**/skywater/101.webp", r => r.abort());
  await p.goto(base);
  await expect(button("Play featured slideshow")).toBeVisible();
  await artLoaded(featured[0].bannerImage); // missing mobile plate
  await expect(p.locator(".home-shelves h2").first()).toHaveText("From the spotlight");
  await expect(p.getByRole("alert").filter({ hasText: "Error loading anime" })).toBeVisible();
  assert.deepEqual(errors, []);
  console.log("PASS: Skywater responsive Home, all five slides, timer/pause, drawer/search/profile/list/title, desktop/TV, reduced motion and offline fallbacks.");
} finally { await browser.close(); }
