// Browser regression: the actual image fills the banner without side-cropping and controls fit.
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
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 568 }, { width: 844, height: 390 }]) {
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
        const dialogRect = dialog.getBoundingClientRect();
        const items = [...dialog.querySelectorAll(".title-sync-hero, .title-sync-feedback, select, input, textarea, button")].map(el => ({ name: el.getAttribute("aria-label") || el.textContent.trim() || el.tagName, rect: el.getBoundingClientRect().toJSON() }));
        return { dialog: dialogRect.toJSON(), content: { clientHeight: content.clientHeight, scrollHeight: content.scrollHeight }, hero: document.querySelector(".title-sync-hero").getBoundingClientRect().toJSON(), art: art.getBoundingClientRect().toJSON(), heading: heading.getBoundingClientRect().toJSON(), close: close.getBoundingClientRect().toJSON(), imageSize: { width: image.naturalWidth, height: image.naturalHeight, box: image.getBoundingClientRect().toJSON() }, duplicate: Boolean(document.querySelector(".title-sync-hero-backdrop")), items };
      });
      assert.equal(geometry.imageSize.width, width);
      assert.equal(geometry.imageSize.height, height);
      assert.equal(geometry.duplicate, false, "no softened duplicate is displayed");
      const image = geometry.imageSize.box;
      assert(Math.abs(image.width - geometry.art.width) < 1, "the actual image fills the banner width");
      assert(Math.abs(image.height / image.width - height / width) < 0.01, "the image is not stretched");
      assert(image.top <= geometry.art.top + 1 && image.bottom >= geometry.art.bottom - 1, "the image covers the banner vertically");
      assert(geometry.heading.bottom > geometry.hero.top + geometry.hero.height / 2, "title is at the lower edge");
      assert(geometry.close.bottom > geometry.hero.top + geometry.hero.height / 2, "close button is at the lower edge");
      assert(geometry.hero.height <= 315, "banner stays bounded");
      assert(geometry.dialog.top >= -0.5 && geometry.dialog.bottom <= viewport.height + 0.5, `${viewport.width}x${viewport.height}: dialog outside viewport`);
      assert(geometry.content.scrollHeight <= geometry.content.clientHeight + 1, `${viewport.width}x${viewport.height}: editor content is clipped`);
      for (const { name, rect } of geometry.items) {
        assert(rect.top >= geometry.dialog.top - 1 && rect.bottom <= geometry.dialog.bottom + 1 && rect.left >= geometry.dialog.left - 1 && rect.right <= geometry.dialog.right + 1, `${viewport.width}x${viewport.height}: ${name} outside dialog`);
      }
      await page.close();
    }
  }
  console.log("Title sync layout: full-width original artwork and lower controls fit desktop, mobile and landscape viewports.");
} finally {
  await browser?.close();
  await server.close();
}
