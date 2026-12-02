// Start the dev server, then run with CHROMIUM_PATH (and LD_LIBRARY_PATH if needed).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { VISUAL_NOVELS, EXTRA_WALKTHROUGHS } from '../src/visual-novels.js';
const base = process.env.CT_BASE_URL || 'http://localhost:5173';
const anime = JSON.parse(readFileSync(new URL('../src/featured.json',import.meta.url)))[0];
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
try {
  const page = await browser.newPage({viewport:{width:1340,height:800}});
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  // Offline APIs make this independent of catalogue availability and account credentials.
  await page.route('**/api/**',route=> route.request().url().endsWith('/api/access')
    ? route.fulfill({json:{allowed:true,csrf:'test'}})
    : route.fulfill({status:503,json:{error:'offline fixture'}}));
  await page.goto(base);
  await page.locator('.view-home').waitFor();
  await page.locator('.nav-item').filter({hasText:'My List'}).click();
  await page.locator('.view-list').waitFor();
  let count = await page.evaluate(()=>history.length);
  await page.reload();
  await page.locator('.view-list').waitFor();
  assert.equal(await page.evaluate(()=>history.length),count,'Refresh replaces, never pushes an entry');
  for (const view of ['discover','search','profile','title','watch']) {
    await page.evaluate(({view,anime})=>history.replaceState({ctNav:{view,selected:anime,episode:7,variant:'dub',provider:'porsche',section:'Trending',genre:'Drama',discoverSearch:false,search:'AIR',query:'AIR'}},''),{view,anime});
    await page.reload();
    await page.locator(`.view-${view}`).waitFor();
    const state=await page.evaluate(()=>history.state.ctNav);
    assert.equal(state.view,view);
    assert.equal(state.episode,7);
    assert.equal(state.variant,'dub');
    assert.equal(state.provider,'porsche');
  }
  await page.evaluate(novel=>history.replaceState({ctNav:{view:'visual-novels'},vn:'title',vnLens:'beloved',vnState:{novel}},''),VISUAL_NOVELS[1]);
  await page.reload();
  await page.locator('.tp-wordmark').waitFor();
  assert.equal(await page.locator('.tp-title-name').textContent(),'CLANNAD','Refresh restores the actual VN, not an empty title marker');
  assert.equal(await page.evaluate(()=>history.state.vn),'title');
  // A new sheet entry must still return correctly after opening and refreshing a title.
  await page.evaluate(()=>history.replaceState({ctNav:{view:'visual-novels'},vn:'sheet',vnLens:'home'},''));
  await page.reload();
  const print = page.locator('.vn-print').nth(1);
  await print.click(); await print.click();
  await page.locator('.tp:not(.is-entering)').waitFor();
  await page.reload();
  await page.locator('.tp-wordmark').waitFor();
  await page.getByRole('button',{name:'Back to the story gallery',exact:true}).click();
  await page.locator('.vn-print').first().waitFor();
  await page.goForward();
  await page.locator('.tp-wordmark').waitFor();
  await page.evaluate(()=>history.replaceState({ctNav:{view:'visual-novels'},vn:'sheet',vnLens:'popular'},''));
  await page.reload();
  await page.locator('.vn-section-sheet h1').waitFor();
  assert.match(await page.locator('.vn-section-sheet h1').textContent(),/Most popular/);
  assert.deepEqual(errors,[],'Restored screens render without page errors');
  for (const novel of [...VISUAL_NOVELS, ...EXTRA_WALKTHROUGHS]) {
    const shared = await browser.newPage();
    await shared.route('**/api/**',route=>route.request().url().endsWith('/api/access')?route.fulfill({json:{allowed:true}}):route.fulfill({status:503,json:{}}));
    await shared.goto(`${base}/share/vn/${novel.id}`);
    await shared.locator('.tp-title').waitFor();
    assert.equal(await shared.evaluate(()=>history.state.vnState.novel.id),novel.id);
    await shared.reload();
    await shared.locator('.tp-title').waitFor();
    await shared.goBack();
    await shared.locator('.vn-print').first().waitFor();
    await shared.goForward();
    assert.equal(await shared.evaluate(()=>history.state.vnState.novel.id),novel.id);
    await shared.close();
  }
  // Short landscape phones retain visible 44px targets even if the row wraps.
  for (const viewport of [{width:480,height:320},{width:568,height:320},{width:667,height:375}]) {
    const phone = await browser.newPage({viewport});
    await phone.route('**/api/**',route=>route.request().url().endsWith('/api/access')?route.fulfill({json:{allowed:true}}):route.fulfill({status:503,json:{}}));
    await phone.goto(`${base}/?vn=narcissu`);
    await phone.locator('.tp-actions').waitFor();
    await phone.emulateMedia({reducedMotion:'reduce'});
    const sizes = await phone.locator('.tp-actions > button').evaluateAll(buttons => buttons.map(button => {
      const r=button.getBoundingClientRect(), parent=button.closest('.tp-column').getBoundingClientRect();
      return {label:button.getAttribute('aria-label'),width:r.width,height:r.height,left:r.left,right:r.right,top:r.top,bottom:r.bottom,parentLeft:parent.left,parentRight:parent.right};
    }));
    assert.equal(sizes.length,4);
    for (const rect of sizes) {
      assert.ok(rect.width>=44 && rect.height>=44, `${rect.label}: touch target at ${viewport.width}x${viewport.height}`);
      assert.ok(rect.left>=rect.parentLeft-1 && rect.right<=rect.parentRight+1 && rect.top>=0 && rect.bottom<=viewport.height, `${rect.label}: visible at ${viewport.width}x${viewport.height}`);
    }
    const share = await phone.getByRole('button',{name:'Share visual novel'}).boundingBox();
    const notes = await phone.getByRole('button',{name:'Read story notes'}).boundingBox();
    assert.ok(share && notes && Math.abs(share.x+5-notes.x)<1 && share.y+5>=notes.y+notes.height, `Share is directly below the left edge of Story notes at ${viewport.width}x${viewport.height}`);
    const heart = await phone.locator('.tp-heart').boundingBox();
    const drawn=await phone.locator('.tp-share').evaluate(el=>{const css=getComputedStyle(el,'::before');return {width:parseFloat(css.width),height:parseFloat(css.height)};});
    assert.ok(heart && drawn.width===heart.width && drawn.height===heart.height && share.x+share.width<=viewport.width, 'Share matches the heart and remains visible');
    await phone.close();
  }
  const fresh = await browser.newPage();
  await fresh.route('**/api/**',route=>route.request().url().endsWith('/api/access')?route.fulfill({json:{allowed:true}}):route.fulfill({status:503,json:{}}));
  await fresh.goto(base);await fresh.locator('.view-home').waitFor();
  console.log('Browser refresh: My List, discovery, search, profile, anime title/watch, VN title/section, Back/Forward and fresh-tab Home passed');
} finally { await browser.close(); }
