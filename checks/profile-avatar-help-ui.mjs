import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React, { act } from "react";
import { createServer } from "vite";
import reactPlugin from "@vitejs/plugin-react";

const dom = new JSDOM("<!doctype html><div id=\"root\"></div>", { url: "http://localhost/" });
for (const key of ["window", "document", "localStorage", "sessionStorage", "location", "history", "Image", "Event", "CustomEvent"]) {
  globalThis[key] = dom.window[key];
}
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const vite = await createServer({
  configFile: false,
  plugins: [reactPlugin()],
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true },
  appType: "custom",
});
let root;
try {
  const { createRoot } = await import("react-dom/client");
  const { AccountPage } = await vite.ssrLoadModule("/src/Community.jsx");
  const account = {
    auth: { loading: false, user: { provider: "mal", name: "Example", avatar: { large: "https://cdn.myanimelist.net/avatar.jpg" }, statistics: { anime: {} } } },
    entries: [], listLoading: false, listError: "", listUpdated: null,
    logout() {}, login() {}, refresh() {}, reloadList() {}, changeName() {}, changeAvatar() {},
  };
  root = createRoot(document.querySelector("#root"));
  await act(async () => root.render(React.createElement(AccountPage, { account })));

  const info = document.querySelector('[aria-label="How to get a MyAnimeList image URL"]');
  assert(info, "the picture tools include an accessible info button");
  assert.equal(info.getAttribute("aria-expanded"), "false");
  await act(async () => info.click());
  assert.equal(info.getAttribute("aria-expanded"), "true");
  const guidance = document.querySelector("#profile-avatar-url-help");
  assert(guidance, "clicking the info button displays URL guidance");
  assert.match(guidance.textContent, /Open image in new tab/i);
  assert.match(guidance.textContent, /Copy the URL from that tab.s address bar/i);
  await act(async () => info.click());
  assert.equal(info.getAttribute("aria-expanded"), "false");
  console.log("Profile avatar URL help: accessible info toggle and open-image/copy-URL instructions passed");
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close();
  dom.window.close();
}
