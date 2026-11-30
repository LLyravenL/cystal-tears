// Browser regression: the artwork fills the header and all editor controls fit without a scrolling pane.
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
    const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
    await page.route("https://s4.anilist.co/banner/example.svg", route => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="#64a8bd"/></svg>' }));
    await page.route("**/api/**", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ user: null, configured: true }) }));
    await page.goto(`http://127.0.0.1:${port}/checks/fixtures/title-sync-layout.html?notice=${encodeURIComponent("Saved locally. Ready to sync your list.")}`);
    await page.locator(".title-sync-hero-image").waitFor();
    const geometry = await page.evaluate(() => {
      const dialog = document.querySelector(".title-sync-dialog");
      const content = document.querySelector(".title-sync-content");
      const image = document.querySelector(".title-sync-hero-image");
      const backdrop = document.querySelector(".title-sync-hero-backdrop");
      const dialogRect = dialog.getBoundingClientRect();
      const items = [...dialog.querySelectorAll(".title-sync-hero, .title-sync-feedback, select, input, textarea, button")].map(el => ({ name: el.getAttribute("aria-label") || el.textContent.trim() || el.tagName, rect: el.getBoundingClientRect().toJSON() }));
      return { dialog: dialogRect.toJSON(), content: { clientHeight: content.clientHeight, scrollHeight: content.scrollHeight }, hero: document.querySelector(".title-sync-hero").getBoundingClientRect().toJSON(), imageFit: getComputedStyle(image).objectFit, backdropFit: getComputedStyle(backdrop).objectFit, backdropFilter: getComputedStyle(backdrop).filter, items };
    });
    assert.equal(geometry.imageFit, "cover", "the banner fills the width while keeping its proportions");
    assert.equal(geometry.backdropFit, "cover", "the backdrop fills the header width");
    assert.match(geometry.backdropFilter, /blur\(/, "the backdrop is softened");
    assert(geometry.hero.height <= 315, "banner stays bounded");
    assert(geometry.dialog.top >= -0.5 && geometry.dialog.bottom <= viewport.height + 0.5, `${viewport.width}x${viewport.height}: dialog outside viewport`);
    assert(geometry.content.scrollHeight <= geometry.content.clientHeight + 1, `${viewport.width}x${viewport.height}: editor content is clipped`);
    for (const { name, rect } of geometry.items) {
      assert(rect.top >= geometry.dialog.top - 1 && rect.bottom <= geometry.dialog.bottom + 1 && rect.left >= geometry.dialog.left - 1 && rect.right <= geometry.dialog.right + 1, `${viewport.width}x${viewport.height}: ${name} outside dialog`);
    }
    await page.close();
  }
  console.log("Title sync layout: full-width banner and controls fit desktop, mobile and landscape viewports.");
} finally {
  await browser?.close();
  await server.close();
}
