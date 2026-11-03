// Virtual browser for Watch2Gether rooms (EXPERIMENTAL).
// One headless Chromium per room, driven over CDP:
//   - screencast frames are pushed to the room over Socket.IO ("room:screen")
//   - mouse/keyboard input from members who hold control ("room:input")
//   - the host can hand control to other members ("room:control")
// Pure helpers (normalizeBrowserUrl / validateInput) are exported for checks;
// puppeteer is imported lazily so the server runs fine without a browser binary.

import { execSync } from "node:child_process";

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const MAX_BROWSER_ROOMS = Math.max(1, Number(process.env.MAX_BROWSER_ROOMS || 3));

const BLOCKED_HOSTS = new Set([
  "localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]",
  "169.254.169.254", "metadata.google.internal",
]);
// Loopback / private / link-local ranges — the virtual browser runs on OUR server,
// so it must never be aimed at internal services (SSRF).
const PRIVATE_HOST = /^(10\.|127\.|0\.0\.0\.0|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1|\[?::1\]?|fc[0-9a-f]{2}:|fd[0-9a-f]{2}:)/i;

/** Validate + normalize a user-supplied URL for the virtual browser. Throws on bad input. */
export function normalizeBrowserUrl(value) {
  const raw = String(value || "").trim().slice(0, 2048);
  if (!raw) throw new Error("Enter a web address first.");
  // Reject any explicit non-http(s) scheme BEFORE prefixing (file:, ftp:, javascript:, ...).
  const scheme = raw.match(/^([a-z][a-z0-9+.-]*):/i);
  if (scheme && !/^https?$/i.test(scheme[1]))
    throw new Error("Only http(s) pages can be opened in the virtual browser.");
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(raw) ? raw : "https://" + raw);
  } catch {
    throw new Error("That address doesn't look valid.");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:")
    throw new Error("Only http(s) pages can be opened in the virtual browser.");
  const host = u.hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(host) || PRIVATE_HOST.test(host))
    throw new Error("Local and private network addresses are blocked.");
  if (u.username || u.password)
    throw new Error("Addresses with embedded credentials are blocked.");
  return u.toString();
}

export function isSafeNavigation(url) {
  try { normalizeBrowserUrl(url); return true; } catch { return false; }
}

const clamp = (v, max) => {
  const x = Number(v);
  if (!Number.isFinite(x)) throw new Error("Bad input.");
  return Math.max(-max, Math.min(max, Math.round(x)));
};
const clampCoord = (v, max) => {
  const x = Number(v);
  if (!Number.isFinite(x)) throw new Error("Bad input.");
  return Math.max(0, Math.min(max, Math.round(x)));
};

/** Validate + normalize a room:input payload before it touches the page. Throws on bad input. */
export function validateInput(d) {
  if (!d || typeof d !== "object") throw new Error("Bad input.");
  switch (d.kind) {
    case "mouse": {
      const types = ["mousePressed", "mouseReleased", "mouseMoved"];
      const buttons = ["none", "left", "right", "middle"];
      if (!types.includes(d.type)) throw new Error("Bad input.");
      const button = buttons.includes(d.button) ? d.button : "none";
      const cc = Number(d.clickCount);
      const mask = Number.isInteger(d.buttons) && d.buttons >= 0 && d.buttons <= 7 ? d.buttons : 0;
      return {
        kind: "mouse", type: d.type, x: clampCoord(d.x, VIEW_W), y: clampCoord(d.y, VIEW_H),
        button, buttons: mask, clickCount: [0, 1, 2].includes(cc) ? cc : 0,
      };
    }
    case "wheel": {
      const p = validateInput({ kind: "mouse", type: "mouseMoved", x: d.x, y: d.y, button: "none", buttons: 0, clickCount: 0 });
      return { kind: "wheel", x: p.x, y: p.y, deltaX: clamp(d.deltaX, 2000), deltaY: clamp(d.deltaY, 2000) };
    }
    case "key": {
      const keyTypes = ["rawKeyDown", "keyDown", "keyUp", "char"];
      if (!keyTypes.includes(d.keyType)) throw new Error("Bad input.");
      const key = String(d.key || "").slice(0, 32);
      const code = String(d.code || "").slice(0, 32);
      if (!key && !code) throw new Error("Bad input.");
      const vk = Number.isInteger(d.vk) && d.vk >= 0 && d.vk <= 255 ? d.vk : 0;
      const mods = Number.isInteger(d.modifiers) && d.modifiers >= 0 && d.modifiers <= 15 ? d.modifiers : 0;
      const text = d.text == null ? undefined : String(d.text).slice(0, 64);
      return { kind: "key", keyType: d.keyType, key, code, vk, modifiers: mods, text };
    }
    case "text": {
      const text = String(d.text || "");
      if (!text) throw new Error("Bad input.");
      return { kind: "text", text: text.slice(0, 512) };
    }
    default:
      throw new Error("Bad input.");
  }
}

// ---------------------------------------------------------------------------
// Live browser sessions (one per room code).
// ---------------------------------------------------------------------------

const sessions = new Map(); // code -> { browser, page, cdp, lastFrameAt }
let puppeteerModule; // undefined = not tried, null = failed

async function loadPuppeteer() {
  if (puppeteerModule !== undefined) return puppeteerModule;
  try {
    puppeteerModule = (await import("puppeteer-core")).default;
  } catch {
    puppeteerModule = null;
  }
  return puppeteerModule;
}

function findChrome() {
  const fromEnv = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH;
  if (fromEnv) return fromEnv;
  for (const name of ["google-chrome-stable", "google-chrome", "chromium", "chromium-browser", "chrome"]) {
    try {
      const p = execSync(`command -v ${name}`, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
      if (p) return p;
    } catch {}
  }
  return null;
}

export function hasBrowser(code) { return sessions.has(code); }
export function browserCount() { return sessions.size; }

export async function ensureBrowser(code, url, onFrame) {
  const existing = sessions.get(code);
  if (existing) {
    await existing.page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => {});
    return existing;
  }
  if (sessions.size >= MAX_BROWSER_ROOMS)
    throw new Error("All virtual browsers are busy right now. Try again shortly.");
  const pp = await loadPuppeteer();
  if (!pp) throw new Error("puppeteer-core is not installed on this server.");
  const executablePath = findChrome();
  if (!executablePath)
    throw new Error("No Chrome/Chromium executable on this server (set CHROME_PATH).");

  const browser = await pp.launch({
    executablePath,
    headless: true,
    args: [
      "--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage",
      "--disable-gpu", "--mute-audio", "--hide-scrollbars",
      `--window-size=${VIEW_W},${VIEW_H}`, "--force-device-scale-factor=1",
    ],
  });
  const context = browser.createBrowserContext
    ? await browser.createBrowserContext()
    : await browser.createIncognitoBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: VIEW_W, height: VIEW_H, deviceScaleFactor: 1 });

  // Sandbox: only public http(s) documents; no file/chrome/devtools; no downloads; no popups.
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    const u = req.url();
    if (req.resourceType() === "document") {
      if (/^https?:/i.test(u) && isSafeNavigation(u)) return req.continue();
      return req.abort();
    }
    if (/^(file|chrome|chrome-extension|devtools):/i.test(u)) return req.abort();
    req.continue();
  });
  page.on("popup", (p) => p.close().catch(() => {}));
  await page.evaluateOnNewDocument(() => { window.open = () => null; });
  try {
    const bc = await browser.target().createCDPSession();
    await bc.send("Browser.setDownloadBehavior", { behavior: "deny", eventsEnabled: true });
  } catch {}

  const cdp = await page.createCDPSession();
  await cdp.send("Page.enable");
  await cdp.send("Page.startScreencast", {
    format: "jpeg", quality: 70, maxWidth: VIEW_W, maxHeight: VIEW_H, everyNthFrame: 1,
  });
  const session = { browser, page, cdp, lastFrameAt: 0 };
  sessions.set(code, session);
  browser.on("disconnected", () => { if (sessions.get(code) === session) sessions.delete(code); });
  cdp.on("Page.screencastFrame", (ev) => {
    cdp.send("Page.screencastFrameAck", { sessionId: ev.sessionId }).catch(() => {});
    const now = Date.now();
    if (now - session.lastFrameAt < 80) return; // ~12 fps cap
    session.lastFrameAt = now;
    try { onFrame(Buffer.from(ev.data, "base64")); } catch {}
  });

  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => {});
  return session;
}

export async function navigateBrowser(code, url) {
  const s = sessions.get(code);
  if (!s) throw new Error("The virtual browser is not running.");
  await s.page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
}

export async function inputBrowser(code, ev) {
  const s = sessions.get(code);
  if (!s) throw new Error("The virtual browser is not running.");
  switch (ev.kind) {
    case "mouse":
      await s.cdp.send("Input.dispatchMouseEvent", {
        type: ev.type, x: ev.x, y: ev.y, button: ev.button, buttons: ev.buttons, clickCount: ev.clickCount,
      });
      break;
    case "wheel":
      await s.cdp.send("Input.dispatchMouseEvent", {
        type: "mouseWheel", x: ev.x, y: ev.y, deltaX: ev.deltaX, deltaY: ev.deltaY,
      });
      break;
    case "key":
      await s.cdp.send("Input.dispatchKeyEvent", {
        type: ev.keyType, key: ev.key, code: ev.code, text: ev.text,
        windowsVirtualKeyCode: ev.vk, nativeVirtualKeyCode: ev.vk, modifiers: ev.modifiers,
      });
      break;
    case "text":
      await s.cdp.send("Input.insertText", { text: ev.text });
      break;
  }
}

export async function closeBrowser(code) {
  const s = sessions.get(code);
  if (!s) return;
  sessions.delete(code);
  try { await s.cdp.send("Page.stopScreencast"); } catch {}
  await s.browser.close().catch(() => {});
}
