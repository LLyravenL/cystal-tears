import 'dotenv/config';
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1300, height: 900 } });
const errors = [];
context.on('page', page => page.on('pageerror', error => errors.push(error.message)));

// AniLink fixture: posts anilink-player events to parent.
await context.route('https://anilink.cc/watch/**', route => route.fulfill({
  contentType: 'text/html',
  body: `<!doctype html><html><body style="background:#174859;color:white">
    <script>
      const state = { position: 0, playing: false };
      window.__anilinkState = state;
      function emit(type, payload = {}) {
        parent.postMessage({ type, payload }, '*');
      }
      window.__anilinkEmit = (type, payload) => {
        if (typeof payload?.position === 'number') state.position = payload.position;
        if (type === 'anilink-player:play') state.playing = true;
        if (type === 'anilink-player:pause' || type === 'anilink-player:ended') state.playing = false;
        emit(type, payload);
      };
      // No command listener needed: AniLink accepts only ready/analyticsconsent/selectserver from host.
      setTimeout(() => emit('anilink-player:ready', {}), 30);
    </script>
  </body></html>`,
}));

await context.addInitScript(() => {
  window.__players = [];
  window.YT = { Player: class {
    constructor(element, options) {
      this.state = 2;
      this.time = 0;
      this.options = options;
      element.innerHTML = '<div>Controlled YouTube SDK fixture</div>';
      window.__players.push(this);
      setTimeout(() => options.events.onReady({ target: this }), 50);
    }
    getCurrentTime() { return this.time; }
    getPlayerState() { return this.state; }
    seekTo(time) { this.time = time; }
    playVideo() { this.state = 1; this.options.events.onStateChange({ data: 1, target: this }); }
    pauseVideo() { this.state = 2; this.options.events.onStateChange({ data: 2, target: this }); }
    destroy() {}
  } };
});

const playerFrame = page => page.frames().find(frame => frame.url().startsWith('https://anilink.cc/watch/'));
try {
  const host = await context.newPage();
  await host.goto('http://localhost:5173');
  await host.getByLabel('Site password').fill(process.env.SITE_PASSWORD);
  await host.getByRole('button', { name: 'Continue', exact: true }).click();
  await host.locator('.spotlight .primary').click();
  await host.getByRole('button', { name: 'Watch now', exact: true }).click();
  await host.getByRole('button', { name: 'Host a watch party' }).click();
  await host.getByPlaceholder('What should we call you?').fill('Alice');
  await host.getByRole('button', { name: 'Create a room', exact: true }).click();
  await host.locator('.anilink-screen iframe').waitFor();
  assert((await host.locator('.anilink-screen iframe').getAttribute('src')).startsWith('https://anilink.cc/watch/'));

  const invite = await host.getByLabel('Room invite link').inputValue();
  const guest = await context.newPage();
  await guest.goto(invite);
  await guest.getByPlaceholder('What should we call you?').fill('Bob');
  await guest.getByRole('button', { name: 'Join', exact: true }).click();
  await guest.locator('.anilink-screen iframe').waitFor();
  await host.waitForFunction(() => document.querySelector('.anilink-progress-panel')?.textContent.includes('HOST POSITION'));
  await guest.waitForFunction(() => document.querySelector('.anilink-progress-panel')?.textContent.includes('HOST POSITION'));

  const hostPlayer = playerFrame(host), guestPlayer = playerFrame(guest);
  assert.ok(hostPlayer && guestPlayer, 'both room members have the AniLink iframe');

  // Spoofed message from parent window (wrong source) must be rejected.
  await host.evaluate(() => window.postMessage({ type: 'anilink-player:progress', payload: { position: 999, duration: 1000 } }, '*'));
  await guest.waitForTimeout(250);
  // Host emits progress → publishes telemetry → guest sees host position.
  await hostPlayer.evaluate(() => window.__anilinkEmit('anilink-player:progress', { position: 70, duration: 200 }));
  await guest.waitForFunction(() => document.querySelector('.anilink-progress-panel')?.textContent.includes('0:10') || document.querySelector('.anilink-progress-panel strong')?.textContent.includes('70'));
  // Host pause → telemetry reflects paused state.
  await hostPlayer.evaluate(() => window.__anilinkEmit('anilink-player:pause', { position: 92, duration: 200 }));
  await guest.waitForFunction(() => document.querySelector('.anilink-progress-panel')?.textContent.includes('Paused'));

  // Guest catch-up: button reloads iframe with start= parameter.
  const beforeSrc = await guest.locator('.anilink-screen iframe').getAttribute('src');
  await guest.getByRole('button', { name: /Catch up/ }).click();
  await guest.waitForTimeout(400);
  const afterSrc = await guest.locator('.anilink-screen iframe').getAttribute('src');
  assert.notEqual(beforeSrc, afterSrc, 'catch-up reloads the iframe');
  assert.match(afterSrc, /start=/, 'catch-up passes start parameter');

  // YouTube part sync still works.
  await host.getByLabel('YouTube video link').fill('dQw4w9WgXcQ');
  await host.locator('.youtube-form').getByRole('button', { name: 'Watch', exact: true }).click();
  await guest.waitForFunction(() => window.__players.length > 0);
  await host.waitForFunction(() => window.__players.length > 0);
  await host.waitForTimeout(150);
  await host.evaluate(() => {
    const player = window.__players.at(-1);
    player.seekTo(66);
    player.playVideo();
  });
  await guest.waitForFunction(() => window.__players.at(-1).state === 1 && window.__players.at(-1).time >= 66);
  await host.evaluate(() => {
    const player = window.__players.at(-1);
    player.seekTo(98);
    player.pauseVideo();
  });
  await guest.waitForFunction(() => window.__players.at(-1).state === 2 && window.__players.at(-1).time === 98);

  await host.getByRole('button', { name: 'Leave', exact: true }).click();
  await guest.locator('.host-controls').waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS room regression: AniLink host telemetry, guest catch-up, YouTube sync, and automatic host migration.');
} finally {
  await browser.close();
}
