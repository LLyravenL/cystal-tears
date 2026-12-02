// Start Vite and supply CHROMIUM_PATH (and LD_LIBRARY_PATH when required).
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
const base=process.env.CT_BASE_URL||'http://127.0.0.1:5173';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
try {
  for (const viewport of [{width:320,height:240},{width:480,height:320},{width:667,height:375},{width:1340,height:800}]) {
    const page=await browser.newPage({viewport,reducedMotion:'reduce'});
    await page.route('**/*',route=>{
      const url=route.request().url();
      if (url.includes('/api/access')) return route.fulfill({json:{allowed:true}});
      if (url.includes('/api/')) return route.fulfill({status:503,json:{}});
      if (!url.startsWith(`${base}/`)) return route.abort();
      return route.continue();
    });
    await page.goto(`${base}/?vn=narcissu`,{waitUntil:'domcontentloaded'});
    const title=page.locator('.tp-title .tp-wordmark');
    await title.waitFor();
    assert.ok(await title.evaluate(img=>img.complete&&img.naturalWidth>0), 'Title wordmark loads');
    assert.equal(await title.getAttribute('src'),'/vn/logos/narcissu.webp');
    assert.equal(await page.locator('.tp-title-name').textContent(),'narcissu');
    await page.locator('.tp-go').click();
    const player=page.locator('.tp-player-narcissu');
    const mark=player.locator('.tp-themed-wordmark');
    await mark.waitFor();
    assert.ok(await mark.evaluate(img=>img.complete&&img.naturalWidth>0),'Player wordmark loads');
    assert.equal(await mark.getAttribute('src'),'/vn/logos/narcissu.webp');
    assert.equal(await mark.getAttribute('alt'),'narcissu');
    const [logo,heading,frame]=await Promise.all([mark.boundingBox(),player.locator('.tp-watch-heading').boundingBox(),player.locator('.tp-player-frame').boundingBox()]);
    assert.ok(logo && heading && frame && logo.x>=heading.x-1 && logo.x+logo.width<=heading.x+heading.width+1 && logo.y>=heading.y-1 && logo.y+logo.height<=frame.y,`${viewport.width}x${viewport.height}: wordmark fits the heading without covering the player`);
    assert.ok(frame.width>0 && frame.height>0 && frame.x>=0 && frame.y>=0 && frame.x+frame.width<=viewport.width+1 && frame.y+frame.height<=viewport.height+1,'Player remains visible in viewport');
    await page.close();
  }
  console.log('Narcissu: original title and player wordmarks load and fit emulated phone and desktop viewports');
} finally { await browser.close(); }
