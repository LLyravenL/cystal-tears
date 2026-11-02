// Controlled browser regression. Start the dev server with SITE_PASSWORD and
// VITE_TMDB_API_KEY set, then run: npm run test:fullscreen:ui
// PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH can point at a sandbox-provided Chromium.
import "dotenv/config";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const base = process.env.TEST_BASE_URL || "http://localhost:5173";
const password = process.env.SITE_PASSWORD;
if (!password) throw new Error("Set SITE_PASSWORD before the fullscreen browser check.");

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
});
const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const errors = [];
const embedLoads = new Map();
context.on("page", (page) => page.on("pageerror", (error) => errors.push(error.message)));

const fixtures = new Map([
  [101, "Air"], [13517, "YouTube single"], [19533, "YouTube list"],
  [2075, "YouTube playlist"], [3313, "YouTube playlist two"], [9391, "Bilibili special"],
]);
const animeFixture = (id, name = fixtures.get(id) || "Air") => ({
  mal_id: id, title: name, title_english: name, synopsis: "Controlled player fixture.",
  images: { jpg: { large_image_url: `${base}/site-icon.jpg` } },
  episodes: 13, status: "Finished", type: "TV", year: 2005, score: 8,
  genres: [{ name: "Drama" }],
});
const embedHtml = (name) => `<!doctype html><body style="margin:0;background:#123;color:#fff;font:20px sans-serif"><p>Controlled ${name} embed</p></body>`;

await context.route("**/*", async (route) => {
  const request = route.request();
  const url = new URL(request.url());
  if (url.origin === base) {
    if (url.pathname.startsWith("/tenrai-api/")) {
      const path = url.pathname.slice("/tenrai-api/".length);
      const detail = path.match(/^anime\/(\d+)(?:\/full)?$/);
      let data;
      if (detail) data = animeFixture(Number(detail[1]));
      else if (/\/(characters|relations|recommendations)$/.test(path)) data = [];
      else if (url.searchParams.has("q")) data = [...fixtures].map(([id, name]) => animeFixture(id, name));
      else data = [animeFixture(101)];
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ data }) });
    }
    if (url.pathname.startsWith("/tmdb-api/")) {
      let data = { results: [] };
      if (url.pathname.includes("/search/tv")) data.results = [{
        id: 1429, name: url.searchParams.get("query"), original_name: url.searchParams.get("query"),
        original_language: "ja", genre_ids: [16], backdrop_path: "/air.jpg", poster_path: "/air.jpg",
        first_air_date: "2005-01-06",
      }];
      if (/\/tv\/1429$/.test(url.pathname)) data = { seasons: [{ season_number: 1, episode_count: 13 }] };
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(data) });
    }
    if (url.pathname.startsWith("/api/episodes/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [], sources: [] }) });
    if (url.pathname === "/api/anime-poster") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ poster: null }) });
    if (url.pathname.startsWith("/api/downloads/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify({ download: null }) });
    if (url.pathname.startsWith("/tmdb-img/") || url.pathname.startsWith("/catbox/")) return route.abort();
    return route.continue();
  }
  if (url.hostname === "ani.pm" && url.pathname.endsWith("sdk/v1.js")) {
    return route.fulfill({ contentType: "application/javascript", body: "window.AniPM={Player:class{constructor(s){document.querySelector(s).textContent='Controlled Pagani SDK'}destroy(){}}};" });
  }
  if (["www.youtube.com", "viduki.net", "anilink.cc", "anixo.buzz", "vidnest.fun", "megavid.buzz", "aniflow-api-production-c0b0.up.railway.app", "aniembed.se", "player.bilibili.com"].includes(url.hostname)) {
    embedLoads.set(url.href, (embedLoads.get(url.href) || 0) + 1);
    return route.fulfill({ contentType: "text/html", body: embedHtml(url.hostname) });
  }
  return route.abort();
});

await context.addInitScript(() => {
  window.__ytPlayers = [];
  window.__ytDestroys = 0;
  window.YT = { Player: class {
    constructor(element, options) {
      this.options = options; this.state = 2; this.time = 0;
      const frame = document.createElement("iframe");
      frame.src = `https://www.youtube.com/embed/${options.videoId}?enablejsapi=1`;
      frame.title = "Controlled YouTube SDK";
      element.replaceWith(frame);
      this.frame = frame;
      window.__ytPlayers.push(this);
      setTimeout(() => options.events.onReady({ target: this }), 30);
    }
    getCurrentTime() { return this.time; }
    getPlayerState() { return this.state; }
    seekTo(time) { this.time = time; }
    playVideo() { this.state = 1; this.options.events.onStateChange({ data: 1, target: this }); }
    pauseVideo() { this.state = 2; this.options.events.onStateChange({ data: 2, target: this }); }
    destroy() { window.__ytDestroys++; this.frame.remove(); }
  } };
});

async function unlock(page) {
  await page.goto(base);
  await page.getByLabel("Your invitation").fill(password);
  await page.getByRole("button", { name: "Let me in" }).click();
  await page.locator(".aero-app").waitFor();
}
async function openWatch(page, id = 101) {
  await page.goto(`${base}/?anime=${id}`);
  await page.getByRole("button", { name: "Watch now", exact: true }).click();
  await page.locator(".player-frame").waitFor();
}
async function chooseServer(page, name) {
  await page.locator(".server-folder-trigger").click();
  await page.getByRole("radio", { name: new RegExp(`^${name}`) }).click();
}
async function expectNoControl(page, selector) {
  assert.equal(await page.locator(`${selector} .player-fullscreen-button`).count(), 0, selector);
}
async function rememberFrame(page, selector) {
  return page.evaluate((sel) => {
    window.__rememberedFrame = document.querySelector(`${sel} iframe`);
    return !!window.__rememberedFrame;
  }, selector);
}
async function expectSameFrame(page, selector) {
  assert.equal(await page.evaluate((sel) => window.__rememberedFrame === document.querySelector(`${sel} iframe`), selector), true, "iframe was remounted");
}
async function enter(page, selector, mode = "native") {
  await page.locator(`${selector} .player-fullscreen-button`).click();
  await page.waitForFunction(({ sel, mode }) => document.querySelector(sel)?.dataset.playerFullscreen === mode, { sel: selector, mode });
  if (mode === "native") assert.equal(await page.evaluate((sel) => document.fullscreenElement === document.querySelector(sel), selector), true);
  const box = await page.locator(selector).boundingBox();
  const size = page.viewportSize();
  assert(box && Math.abs(box.x) < 2 && Math.abs(box.y) < 2 && Math.abs(box.width - size.width) < 2 && Math.abs(box.height - size.height) < 2, JSON.stringify(box));
  assert.equal(await page.locator(`${selector} .player-fullscreen-button`).isVisible(), true);
}
async function exit(page, selector, viaEscape = false) {
  if (viaEscape) await page.keyboard.press("Escape");
  else await page.locator(`${selector} .player-fullscreen-button`).click();
  await page.waitForFunction((sel) => document.querySelector(sel)?.dataset.playerFullscreen === "off", selector);
  assert.equal(await page.evaluate(() => document.fullscreenElement), null);
}
async function denyFullscreen(page, remove = false) {
  await page.evaluate((remove) => {
    window.__nativeRequest = Element.prototype.requestFullscreen;
    window.__nativeWebkit = Element.prototype.webkitRequestFullscreen;
    if (remove) {
      delete Element.prototype.requestFullscreen;
      delete Element.prototype.webkitRequestFullscreen;
    } else {
      Element.prototype.requestFullscreen = () => Promise.reject(new DOMException("Controlled permission denial", "NotAllowedError"));
      Element.prototype.webkitRequestFullscreen = undefined;
    }
  }, remove);
}
async function restoreFullscreen(page) {
  await page.evaluate(() => {
    if (window.__nativeRequest) Element.prototype.requestFullscreen = window.__nativeRequest;
    if (window.__nativeWebkit) Element.prototype.webkitRequestFullscreen = window.__nativeWebkit;
    else delete Element.prototype.webkitRequestFullscreen;
  });
}

try {
  const host = await context.newPage();
  await unlock(host);
  await openWatch(host);
  await expectNoControl(host, ".player-frame"); // McLaren
  await chooseServer(host, "Ferrari");
  await host.locator('.player-frame iframe[src*="viduki.net"]').waitFor();
  assert.equal(await host.locator(".player-frame .player-fullscreen-button").count(), 1);
  assert.equal(await rememberFrame(host, ".player-frame"), true);
  await enter(host, ".player-frame");
  await expectSameFrame(host, ".player-frame");
  await exit(host, ".player-frame");
  await enter(host, ".player-frame");
  await exit(host, ".player-frame", true);
  await expectSameFrame(host, ".player-frame");

  // Permission rejection and missing API both retain a visible exit control.
  await denyFullscreen(host);
  await enter(host, ".player-frame", "expanded");
  assert.equal(await host.evaluate(() => document.body.classList.contains("ct-player-expanded")), true);
  await expectSameFrame(host, ".player-frame");
  await exit(host, ".player-frame", true);
  assert.equal(await host.evaluate(() => document.body.classList.contains("ct-player-expanded")), false);
  await restoreFullscreen(host);
  await denyFullscreen(host, true);
  await host.setViewportSize({ width: 390, height: 844 });
  await enter(host, ".player-frame", "expanded");
  const mobileButton = await host.locator(".player-frame .player-fullscreen-button").boundingBox();
  assert(mobileButton.height >= 44);
  const hit = await host.evaluate(() => {
    const button = document.querySelector(".player-frame .player-fullscreen-button");
    const r = button.getBoundingClientRect();
    const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { ok: button.contains(target), target: target?.outerHTML?.slice(0, 200) };
  });
  assert.equal(hit.ok, true, `mobile chrome covers the exit control: ${hit.target}`);
  await exit(host, ".player-frame");
  await restoreFullscreen(host);
  await host.setViewportSize({ width: 1366, height: 900 });

  for (const name of ["McLaren", "Koenigsegg", "Bugatti", "Aston Martin", "Pagani", "Hennessey", "Porsche"]) {
    await chooseServer(host, name);
    await expectNoControl(host, ".player-frame");
  }
  for (const id of [13517, 19533, 2075, 3313]) {
    await openWatch(host, id);
    assert.equal(await host.locator(".player-frame .player-fullscreen-button").count(), 1, `YouTube special ${id}`);
    assert.match(await host.locator(".player-frame iframe").getAttribute("src"), /^https:\/\/www\.youtube\.com\/embed\//);
  }
  await rememberFrame(host, ".player-frame");
  await enter(host, ".player-frame");
  await exit(host, ".player-frame");
  await expectSameFrame(host, ".player-frame");
  await openWatch(host, 9391);
  await expectNoControl(host, ".player-frame"); // Bilibili

  // Ferrari in a real two-client room: both participants get their own control.
  await openWatch(host);
  await chooseServer(host, "Ferrari");
  await host.getByRole("button", { name: "Host a watch party" }).click();
  await host.getByPlaceholder("What should we call you?").fill("Alice");
  await host.getByRole("button", { name: "Create a room", exact: true }).click();
  await host.locator('.room-player iframe[src*="viduki.net"]').waitFor();
  const invite = await host.getByLabel("Room invite link").inputValue();
  const guest = await context.newPage();
  await guest.goto(invite);
  await guest.getByPlaceholder("What should we call you?").fill("Bob");
  await guest.getByRole("button", { name: "Join", exact: true }).click();
  await guest.locator('.room-player iframe[src*="viduki.net"]').waitFor();
  for (const page of [host, guest]) {
    assert.equal(await page.locator(".room-player .player-fullscreen-button").count(), 1);
    assert.equal(await rememberFrame(page, ".room-player"), true);
    await enter(page, ".room-player");
    await expectSameFrame(page, ".room-player");
    await exit(page, ".room-player");
  }

  // Synchronized YouTube: fullscreen must not destroy/recreate the SDK player.
  await host.getByLabel("YouTube video link").fill("dQw4w9WgXcQ");
  await host.locator(".youtube-form").getByRole("button", { name: "Watch", exact: true }).click();
  for (const page of [host, guest]) {
    await page.locator(".room-player .synced-youtube iframe").waitFor();
    await page.waitForFunction(() => window.__ytPlayers.length > 0);
    assert.equal(await page.locator(".room-player .player-fullscreen-button").count(), 1);
  }
  await host.evaluate(() => { window.__savedPlayer = window.__ytPlayers.at(-1); window.__savedFrame = window.__savedPlayer.frame; });
  await guest.evaluate(() => { window.__savedPlayer = window.__ytPlayers.at(-1); window.__savedFrame = window.__savedPlayer.frame; });
  await enter(host, ".room-player");
  await host.evaluate(() => { const p = window.__savedPlayer; p.seekTo(66); p.playVideo(); });
  await guest.waitForFunction(() => window.__savedPlayer.state === 1 && window.__savedPlayer.time >= 66);
  await exit(host, ".room-player");
  await denyFullscreen(guest);
  await enter(guest, ".room-player", "expanded");
  await host.evaluate(() => { const p = window.__savedPlayer; p.seekTo(98); p.pauseVideo(); });
  await guest.waitForFunction(() => window.__savedPlayer.state === 2 && window.__savedPlayer.time === 98);
  await exit(guest, ".room-player", true);
  await restoreFullscreen(guest);
  for (const page of [host, guest]) {
    assert.equal(await page.evaluate(() => window.__savedPlayer === window.__ytPlayers.at(-1) && window.__savedFrame === document.querySelector(".room-player iframe") && window.__ytDestroys === 0), true, "YouTube SDK was restarted by fullscreen");
  }

  // A remote host change to an excluded server exits a guest's fullscreen.
  await enter(guest, ".room-player");
  await host.getByRole("button", { name: /^Share Air/ }).click();
  await host.getByLabel("Room server").selectOption("bugatti");
  await guest.waitForFunction(() => document.querySelector(".room-player")?.dataset.playerFullscreen === "unsupported");
  await expectNoControl(guest, ".room-player");
  await guest.waitForFunction(() => document.fullscreenElement === null);
  await host.getByLabel("Room server").selectOption("ferrari");
  await guest.locator(".room-player .player-fullscreen-button").waitFor();
  for (const name of ["mclaren", "koenigsegg", "bugatti", "astonmartin", "pagani", "hennessey", "porsche"]) {
    await host.getByLabel("Room server").selectOption(name);
    // The host select is optimistic; wait for the room state to reach both clients.
    for (const page of [host, guest]) await page.waitForFunction(() => document.querySelector(".room-player")?.dataset.playerFullscreen === "unsupported");
    await expectNoControl(host, ".room-player");
    await expectNoControl(guest, ".room-player");
  }

  // YouTube specials selected as anime in rooms use the same eligibility policy.
  await host.getByLabel("Find anime for room").fill("YouTube playlist");
  await host.getByRole("button", { name: "Search", exact: true }).click();
  await host.locator(".room-search-results").getByText("YouTube playlist", { exact: true }).click();
  for (const page of [host, guest]) {
    await page.locator('.room-player iframe[src*="youtube.com/embed/videoseries"]').waitFor();
    assert.equal(await page.locator(".room-player .player-fullscreen-button").count(), 1);
  }
  await host.getByLabel("Find anime for room").fill("Bilibili special");
  await host.getByRole("button", { name: "Search", exact: true }).click();
  await host.locator(".room-search-results").getByText("Bilibili special", { exact: true }).click();
  await guest.locator('.room-player iframe[src*="player.bilibili.com"]').waitFor();
  await expectNoControl(host, ".room-player");
  await expectNoControl(guest, ".room-player");

  assert.deepEqual(errors, []);
  console.log("PASS fullscreen UI: Ferrari + all YouTube forms only; native enter/button/Escape exit; denied/missing-API mobile fallback; host+guest Ferrari; YouTube sync without SDK/iframe restart; remote provider change exits excluded fullscreen; no control on other servers or Bilibili.");
} finally {
  await browser.close();
}
