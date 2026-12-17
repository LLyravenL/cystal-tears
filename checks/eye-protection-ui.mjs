// Renders the real Settings page, opens the Eye protection panel, turns the switch on, and checks that
// the saved graphics preference changes and the tint follows it.
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Event = dom.window.Event;
globalThis.CustomEvent = dom.window.CustomEvent;
globalThis.localStorage = dom.window.localStorage;
globalThis.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
window.matchMedia = globalThis.matchMedia;
window.scrollTo = () => {};
dom.window.Element.prototype.scrollIntoView = function () {};

const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
let root;
try {
  const { default: SettingsPage } = await vite.ssrLoadModule('/src/SettingsPage.jsx');
  const { GRAPHICS_DEFAULTS } = await vite.ssrLoadModule('/src/site-preferences.js');
  const { LangContext, translator } = await vite.ssrLoadModule('/src/i18n.js');
  const { setEyeShade } = await vite.ssrLoadModule('/src/eye-protection.js');

  let graphics = { ...GRAPHICS_DEFAULTS };
  const applied = [];
  const container = document.getElementById('root');
  root = createRoot(container);
  const render = () => act(async () => {
    root.render(React.createElement(LangContext.Provider, { value: translator('en') },
      React.createElement(SettingsPage, {
        onClose: () => {}, reducedMotion: false, setReducedMotion: () => {},
        graphics, setGraphics: (update) => {
          graphics = typeof update === 'function' ? update(graphics) : update;
          setEyeShade({ enabled: graphics.eyeProtection === true, strength: graphics.eyeProtectionStrength });
          applied.push({ enabled: graphics.eyeProtection === true, strength: graphics.eyeProtectionStrength });
        },
        musicEnabled: true, setMusicEnabled: () => {}, musicVolume: 70, setMusicVolume: () => {},
        interfaceSounds: true, setInterfaceSounds: () => {}, interfaceVolume: 35, setInterfaceVolume: () => {},
        watchPreferences: {}, setWatchPreferences: () => {},
      })));
  });
  await render();

  // Open the panel the way a user does: find its entry and click it.
  const start = container.querySelector('.ct-splash-start');
  if (start) await act(async () => start.click());
  await act(async () => new Promise((resolve) => setTimeout(resolve, 900)));
  const entry = [...container.querySelectorAll("button")].find((b) => /Eye protection/.test(b.textContent) || b.getAttribute("aria-label") === "Eye protection");
  assert.ok(entry, 'the Eye protection entry is listed in Settings');
  await act(async () => entry.click());
  const toggle = [...container.querySelectorAll('[role="switch"]')].find((b) => b.getAttribute('aria-label') === 'Eye protection');
  assert.ok(toggle, 'the Eye protection switch is in the panel');
  assert.equal(toggle.getAttribute('aria-checked'), 'false', 'off by default');
  await act(async () => toggle.click());
  assert.equal(graphics.eyeProtection, true, 'turning it on sets the preference');
  assert.equal(document.getElementById('ct-eye-shade')?.style.opacity, '0.35', 'and the tint shows at the default strength');
  const strength = [...container.querySelectorAll('input[type="range"]')].find((i) => i.getAttribute('aria-label') === 'Tint strength');
  assert.ok(strength, 'the strength slider is in the panel');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(strength, '60');
    strength.dispatchEvent(new window.Event('input', { bubbles: true }));
    strength.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  assert.equal(graphics.eyeProtectionStrength, 60, 'the slider sets the strength');
  assert.equal(document.getElementById('ct-eye-shade')?.style.opacity, '0.6');
  console.log('ok   - the Eye protection panel is listed, toggles the tint, and sets its strength');
  console.log('1/1 passed');
  process.exit(0);
} catch (error) {
  console.log('FAIL -', error.message);
  process.exit(1);
} finally {
  if (root) root.unmount();
  await vite.close();
}
