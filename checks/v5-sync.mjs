import 'dotenv/config';
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1300, height: 900 } });
const errors = [];
context.on('page', page => page.on('pageerror', error => errors.push(error.message)));

await context.route('https://plyr.animex.one/e/**', route => route.fulfill({
  contentType: 'text/html',
  body: `<!doctype html><html><body style="background:#174859;color:white">
    <script>
      const state = { time: 0, playing: false };
      window.__aniembedState = state;
      window.__aniembedCommands = [];
      function emit(name, data = {}) {
        parent.postMessage({ source: 'aniembed', version: 1, name, data }, '*');
      }
      window.__aniembedEmit = (name, data) => {
        if (typeof data?.time === 'number') state.time = data.time;
        if (typeof data?.playing === 'boolean') state.playing = data.playing;
        if (name === 'play') state.playing = true;
        if (name === 'pause' || name === 'ended') state.playing = false;
        emit(name, data || {});
      };
      addEventListener('message', event => {
        const message = event.data;
        if (message?.source !== 'aniembed' || message.type !== 'command') return;
        window.__aniembedCommands.push(message);
        if (message.name === 'seek') state.time = message.data.time;
        if (message.name === 'play') state.playing = true;
        if (message.name === 'pause') state.playing = false;
        const result = message.name === 'getState' ? { time: state.time, playing: state.playing } : undefined;
        parent.postMessage({
          source: 'aniembed', version: 1, name: 'command-result', requestId: message.requestId,
          data: { ok: true, state: result }
        }, '*');
        if (message.name === 'seek') emit('seeked', { time: state.time, playing: state.playing });
        if (message.name === 'play' || message.name === 'pause') emit(message.name, { time: state.time, playing: state.playing });
      });
      setTimeout(() => emit('ready'), 30);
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

const playerFrame = page => page.frames().find(frame => frame.url().startsWith('https://plyr.animex.one/e/'));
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
  await host.locator('.aniembed-screen iframe').waitFor();
  assert((await host.locator('.aniembed-screen iframe').getAttribute('src')).startsWith('https://plyr.animex.one/e/'));

  const invite = await host.getByLabel('Room invite link').inputValue();
  const guest = await context.newPage();
  await guest.goto(invite);
  await guest.getByPlaceholder('What should we call you?').fill('Bob');
  await guest.getByRole('button', { name: 'Join', exact: true }).click();
  await guest.locator('.aniembed-screen iframe').waitFor();
  await host.waitForFunction(() => document.querySelector('.aniembed-sync-status')?.textContent.includes('HOST CONTROLS'));
  await guest.waitForFunction(() => document.querySelector('.aniembed-sync-status')?.textContent.includes('FOLLOWING HOST'));

  const hostPlayer = playerFrame(host), guestPlayer = playerFrame(guest);
  assert.ok(hostPlayer && guestPlayer, 'both room members have the AniEmbed iframe');
  await host.evaluate(() => window.postMessage({ source: 'aniembed', version: 1, name: 'progress', data: { time: 999, playing: true } }, '*'));
  await guest.waitForTimeout(250);
  assert.deepEqual(await guestPlayer.evaluate(() => window.__aniembedCommands.map(command => command.name).filter(name => name !== 'getState')), [], 'messages from the parent page are rejected as the wrong sourceWindow');
  // Progress telemetry is deliberately throttled; do not race the first publish window.
  await host.waitForTimeout(1200);
  await hostPlayer.evaluate(() => window.__aniembedEmit('progress', { time: 70, playing: true }));
  await guestPlayer.waitForFunction(() => window.__aniembedState.playing && window.__aniembedState.time >= 70);
  const guestCommands = await guestPlayer.evaluate(() => window.__aniembedCommands);
  assert.ok(guestCommands.some(command => command.name === 'seek' && command.data.time >= 70), 'guest receives host position with the documented seek command');
  assert.ok(guestCommands.some(command => command.name === 'play'), 'guest receives host playback state with the documented play command');
  assert.ok(guestCommands.every(command => command.source === 'aniembed' && command.version === 1 && command.type === 'command' && typeof command.requestId === 'string'), 'commands follow the documented AniEmbed envelope and request ID contract');

  await new Promise(resolve => setTimeout(resolve, 500));
  await hostPlayer.evaluate(() => window.__aniembedEmit('pause', { time: 92, playing: false }));
  await guestPlayer.waitForFunction(() => !window.__aniembedState.playing && window.__aniembedState.time >= 91);
  assert.ok((await guestPlayer.evaluate(() => window.__aniembedCommands.map(command => command.name))).includes('pause'));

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
  console.log('PASS room regression: AniEmbed host/guest play-pause-seek sync, YouTube sync, and automatic host migration.');
} finally {
  await browser.close();
}
