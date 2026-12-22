import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const server = await createServer({ configFile: false, plugins: [react()], server: { host: '127.0.0.1', port: 0 } });
const account = { id: 1, name: 'Léloill', avatar: { large: '/site-icon.jpg' }, statistics: { anime: { count: 87, episodesWatched: 1384, minutesWatched: 33240 } } };
const entries = [
  { id: 1, status: 'CURRENT', score: 0, progress: 20, media: { id: 1, idMal: 1, title: { english: 'Oh! My Goddess: Flights of Fancy' }, coverImage: { large: '/site-icon.jpg' }, episodes: 22, format: 'TV', seasonYear: 2006 } },
  { id: 2, status: 'CURRENT', score: 10, progress: 147, media: { id: 2, idMal: 2, title: { english: 'Dragon Ball' }, coverImage: { large: '/site-icon.jpg' }, episodes: 153, format: 'TV', seasonYear: 1986 } },
];
let browser;
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || process.env.CHROMIUM_EXECUTABLE_PATH, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  for (const [width, height] of [[320, 568], [360, 640], [390, 844], [615, 900], [760, 900], [667, 375], [844, 390], [1280, 720]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    await page.route('**/api/**', route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === '/api/access') return route.fulfill({ json: { allowed: true, csrf: 'test' } });
      if (pathname === '/api/anilist') {
        const body = route.request().postDataJSON() || {};
        return route.fulfill({ json: body.query?.includes('MediaListCollection(userName:') ? { data: { User: account, MediaListCollection: { lists: [{ entries }] } } } : { data: { Page: { media: [] } } } });
      }
      return route.fulfill({ json: { user: null, configured: true, data: [], results: [] } });
    });
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: `@font-face{font-family:Manrope;src:url('${origin}/node_modules/@fontsource/manrope/files/manrope-latin-400-normal.woff2')} @font-face{font-family:Manrope;font-weight:600 800;src:url('${origin}/node_modules/@fontsource/manrope/files/manrope-latin-700-normal.woff2')}` }));
    await page.addInitScript(({ account, entries }) => {
      localStorage.setItem('ct-christmas-decor', 'on');
      localStorage.setItem('ct-music-enabled', 'false');
      localStorage.setItem('ct-anime-account-provider', 'anilist');
      localStorage.setItem('ct-anilist-username', 'test');
      sessionStorage.setItem('ct-profile-snapshot-v1:anilist:test', JSON.stringify({ provider: 'anilist', username: 'test', user: account, entries, updatedAt: Date.now() }));
      history.replaceState({ ctNav: { view: 'profile' } }, '', '/');
    }, { account, entries });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.locator('.xmas-pb-right').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const geometry = await page.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
      const snow = box('.xmas-pb-right');
      return { banner: box('.profile-banner'), snow, stats: box('.profile-stats'), lastStat: box('.profile-stats > span:last-child'), signout: box('.profile-banner > .soft-button'), style: getComputedStyle(document.querySelector('.xmas-pb-right')).backgroundImage, overflow: document.documentElement.scrollWidth > innerWidth };
    });
    const { banner, snow, stats, lastStat, signout } = geometry;
    assert.match(geometry.style, /snowman\.svg/);
    assert.equal(geometry.overflow, false, `${width}: no horizontal overflow`);
    assert(snow.left >= banner.left && snow.right <= banner.right && snow.top >= banner.top && snow.bottom <= banner.bottom, `${width}: snowman stays inside the banner`);
    if (width <= 480 && width < height) {
      assert.equal(snow.width, 52, `${width}: small portrait phones retain the original size`);
      assert(Math.abs(snow.top - banner.top - 7) <= 1 && Math.abs(banner.right - snow.right - 7) <= 1, `${width}: small portrait phones retain the original top-right spot`);
    } else if (width < height) {
      const size = Math.max(76, Math.min(96, width * .24));
      assert(Math.abs(snow.width - size) <= 1 && Math.abs(snow.height - size) <= 1, `${width}: portrait snowman is ${size}px`);
      assert(snow.top > signout.bottom, `${width}: snowman stays below Sign out`);
      assert(Math.abs((banner.bottom - snow.bottom) - Math.max(18, Math.min(36, width * .06))) <= 1, `${width}: snowman is anchored in the lower banner`);
      const center = (snow.left + snow.right) / 2;
      assert(center > banner.left + banner.width * .72, `${width}: snowman stays in the lower-right area`);
      if (width === 615) assert(Math.abs((center - banner.left) / banner.width - .8) < .04, 'snowman aligns with the marked spot in the screenshot');
      // The SVG itself occupies 40% of its square horizontally (the rest is transparent).
      const artLeft = snow.left + snow.width * .3;
      assert(artLeft > lastStat.right + 3, `${width}: painted snowman clears the Hours watched label (${artLeft} vs ${lastStat.right})`);
      assert(snow.top < stats.bottom && snow.bottom > stats.top, `${width}: snowman shares the stats area without covering it`);
    } else if (width <= 760) {
      assert.equal(snow.width, 52, `${width}: existing narrow landscape size remains`);
      assert(Math.abs(snow.top - banner.top - 7) <= 1, `${width}: existing narrow landscape position remains`);
    } else {
      assert.equal(snow.width, 96, `${width}: existing desktop/landscape size remains`);
      assert(Math.abs(banner.bottom - snow.bottom - 7) <= 1 && Math.abs(banner.right - snow.right - 41) <= 1, `${width}: existing landscape position remains`);
    }
    if (process.env.PROFILE_SCREENSHOTS && width === 615) await page.screenshot({ path: `${process.env.PROFILE_SCREENSHOTS}/profile-mobile.png` });
    await page.close();
  }
  console.log('Profile snowman: screenshot placement, original small-phone spot and unchanged landscape layouts passed.');
} finally {
  await browser?.close();
  await server.close();
}
