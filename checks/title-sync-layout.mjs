// Browser regression: the whole artwork is visible at the largest size that fits, and controls fit without scrolling.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";

const server = await createServer({ configFile: false, plugins: [react()], server: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  await server.listen();
  const port = server.httpServer.address().port;
  browser = await chromium.launch(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH, args: ["--no-sandbox"] } : {});
  for (const viewport of [{ width: 1440, height: 900 }, { width: 895, height: 539 }, { width: 606, height: 1024 }, { width: 390, height: 844 }, { width: 320, height: 568 }, { width: 844, height: 390 }]) {
    for (const [width, height] of [[1600, 900], [2400, 500], [600, 1200]]) {
      const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
      await page.route("https://s4.anilist.co/banner/example.svg", route => route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#64a8bd"/></svg>` }));
      await page.route("**/api/**", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ user: null, configured: true }) }));
      await page.goto(`http://127.0.0.1:${port}/checks/fixtures/title-sync-layout.html?notice=${encodeURIComponent("Saved locally. Ready to sync your list.")}`);
      await page.locator(".title-sync-hero-image").waitFor();
      await page.locator(".title-sync-hero-image").evaluate(image => image.decode());
      const geometry = await page.evaluate(() => {
        const dialog = document.querySelector(".title-sync-dialog");
        const content = document.querySelector(".title-sync-content");
        const image = document.querySelector(".title-sync-hero-image");
        const art = document.querySelector(".title-sync-hero-art");
        const heading = document.querySelector(".title-sync-heading");
        const close = document.querySelector(".title-sync-close");
        const dock = document.querySelector(".title-sync-control-dock");
        const scrim = document.querySelector(".title-sync-scrim");
        const dialogRect = dialog.getBoundingClientRect();
        const heroRect = document.querySelector(".title-sync-hero").getBoundingClientRect();
        const contentRect = content.getBoundingClientRect();
        const scrimStyle = getComputedStyle(scrim);
        const items = [...dialog.querySelectorAll(".title-sync-hero, .title-sync-feedback, select, input, textarea, button")].map(el => ({ name: el.getAttribute("aria-label") || el.textContent.trim() || el.tagName, rect: el.getBoundingClientRect().toJSON() }));
        const statusWidth = dialog.querySelector(".title-sync-field-status select").getBoundingClientRect().width;
        const trackingWidths = [...dialog.querySelectorAll(".title-sync-tracking-fields .title-sync-field input")].map(el => el.getBoundingClientRect().width);
        return { dialog: dialogRect.toJSON(), content: { clientHeight: content.clientHeight, scrollHeight: content.scrollHeight }, contentRect: contentRect.toJSON(), hero: heroRect.toJSON(), art: art.getBoundingClientRect().toJSON(), dock: dock.getBoundingClientRect().toJSON(), statusWidth, trackingWidths, heading: heading.getBoundingClientRect().toJSON(), close: close.getBoundingClientRect().toJSON(), imageSize: { width: image.naturalWidth, height: image.naturalHeight, box: image.getBoundingClientRect().toJSON() }, fit: getComputedStyle(image).objectFit, maxDialog: scrim.getBoundingClientRect().height - parseFloat(scrimStyle.paddingTop) - parseFloat(scrimStyle.paddingBottom), chrome: dialogRect.height - heroRect.height - contentRect.height, duplicate: Boolean(document.querySelector(".title-sync-hero-backdrop")), items };
      });
      assert.equal(geometry.imageSize.width, width);
      assert.equal(geometry.imageSize.height, height);
      assert.equal(geometry.duplicate, false, "no softened duplicate is displayed");
      const image = geometry.imageSize.box;
      const desktopCanvas = viewport.width >= 840 && viewport.width >= viewport.height;
      if (desktopCanvas) {
        assert.equal(geometry.fit, "cover", "desktop uses a full-bleed art canvas");
        assert(Math.abs(geometry.art.width - geometry.dialog.width) <= 1 && Math.abs(geometry.art.height - geometry.dialog.height) <= 1, "art fills the desktop dialog");
        assert(geometry.dock.width > 0 && geometry.dock.height > 0, "the grouped control dock is visible");
        assert(geometry.dock.left >= geometry.dialog.left && geometry.dock.right <= geometry.dialog.right, "the dock stays inside the dialog");
        assert(geometry.dialog.width <= 980, "desktop dialog remains medium-sized");
        assert(geometry.dialog.width > 600, "desktop dialog remains usable rather than becoming too small");
        assert(geometry.statusWidth >= 120, "the status selector has room for its full label");
        assert(Math.max(...geometry.trackingWidths) - Math.min(...geometry.trackingWidths) <= 1, "the three numeric controls stay evenly sized");
      } else {
        assert.equal(geometry.fit, "contain", "mobile artwork remains fully visible");
        assert(image.width <= geometry.art.width + 1 && image.height <= geometry.art.height + 1, "the artwork stays inside the banner");
        const natural = Math.min(380, geometry.art.width * (height / width));
        const room = geometry.maxDialog - geometry.chrome - geometry.contentRect.height;
        const expected = Math.max(50, Math.min(natural, room));
        assert(Math.abs(geometry.hero.height - expected) <= 2, `${viewport.width}x${viewport.height}: banner is ${geometry.hero.height}px high; ${expected}px was available for it`);
        assert(geometry.heading.bottom > geometry.hero.top + geometry.hero.height / 2, "title is at the lower edge");
        assert(geometry.close.bottom > geometry.hero.top + geometry.hero.height / 2, "close button is at the lower edge");
        assert(geometry.hero.height <= 380, "banner reaches the Kitsu banner size and stays bounded");
      }
      assert(geometry.dialog.top >= -0.5 && geometry.dialog.bottom <= viewport.height + 0.5, `${viewport.width}x${viewport.height}: dialog outside viewport`);
      assert(geometry.content.scrollHeight <= geometry.content.clientHeight + 1, `${viewport.width}x${viewport.height}: editor content is clipped`);
      for (const { name, rect } of geometry.items) {
        if (!rect.width && !rect.height) continue; // hidden helpers (keyboard's Done editing) have no box
        assert(rect.top >= geometry.dialog.top - 1 && rect.bottom <= geometry.dialog.bottom + 1 && rect.left >= geometry.dialog.left - 1 && rect.right <= geometry.dialog.right + 1, `${viewport.width}x${viewport.height}: ${name} outside dialog`);
      }
      await page.close();
    }
  }
  // Simulate a soft keyboard shrinking the viewport after focusing a note on a phone.
  for (const [initial, keyboard] of [
    [{ width: 390, height: 844 }, { width: 390, height: 300 }],
    [{ width: 320, height: 568 }, { width: 320, height: 230 }],
    [{ width: 844, height: 390 }, { width: 844, height: 240 }],
  ]) {
    const page = await browser.newPage({ viewport: initial, reducedMotion: "reduce" });
    await page.route("**/api/**", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ user: null, configured: true }) }));
    await page.goto(`http://127.0.0.1:${port}/checks/fixtures/title-sync-layout.html`);
    const note = page.getByLabel("List note");
    await note.focus();
    await note.fill("A longer note that should remain comfortable to edit.");
    await page.setViewportSize(keyboard);
    await note.scrollIntoViewIfNeeded();
    const box = await note.boundingBox();
    const dialog = await page.locator('.title-sync-dialog').boundingBox();
    assert(box.width > dialog.width * 0.8, 'the note uses almost all available width');
    assert(box.height >= 68, 'the note stays tall enough to edit with a keyboard');
    assert.equal(await note.evaluate(el => getComputedStyle(el).fontSize), '16px');
    assert(await page.getByRole('button', { name: 'Done editing' }).isVisible());
    await page.getByRole('button', { name: 'Done editing' }).click();
    assert(!(await page.locator('.title-sync-dialog').evaluate(el => el.classList.contains('is-editing-note'))));
    assert.equal(await note.inputValue(), 'A longer note that should remain comfortable to edit.');
    await page.close();
  }
  console.log("Title sync layout: whole artwork at the largest fitting size, lower controls and mobile note editing fit desktop, landscape and phones.");
} finally {
  await browser?.close();
  await server.close();
}
