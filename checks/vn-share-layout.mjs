// Start Vite, then set CHROMIUM_PATH and optionally CT_BASE_URL / LD_LIBRARY_PATH.
// API responses are stubbed so the layout check does not require a live backend.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { VISUAL_NOVELS, EXTRA_WALKTHROUGHS } from '../src/visual-novels.js';
const base = process.env.CT_BASE_URL || 'http://127.0.0.1:5173';
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
const cases = [
  ...[...VISUAL_NOVELS,...EXTRA_WALKTHROUGHS].map(novel=>({id:novel.id,width:480,height:320})),
  ...[{width:320,height:240},{width:568,height:320},{width:667,height:375},{width:1340,height:800}].map(size=>({id:'hourglass-of-summer',...size})),
];
try {
  for (const {id,width,height} of cases) {
    const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
    await page.addInitScript(() => {
      Object.defineProperty(navigator,'share',{configurable:true,value:undefined});
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__copied=value;}}});
    });
    await page.route('**/*',route=>{
      const url=route.request().url();
      if (url.includes('/api/access')) return route.fulfill({json:{allowed:true}});
      if (url.includes('/api/')) return route.fulfill({status:503,json:{}});
      if (!url.startsWith(`${base}/`)) return route.abort();
      return route.continue();
    });
    await page.goto(`${base}/?vn=${id}`,{waitUntil:'domcontentloaded'});
    await page.locator('.tp-actions').waitFor();
    const share=page.getByRole('button',{name:'Share visual novel'});
    const notes=page.getByRole('button',{name:'Read story notes'});
    const s=await share.boundingBox(), n=await notes.boundingBox();
    assert.ok(s && n && Math.abs(s.x-n.x)<1 && s.y>=n.y+n.height,`${id} ${width}x${height}: Share is directly beneath the left edge of Story notes`);
    assert.ok(s.width>=44 && s.height>=44 && s.x>=0 && s.x+s.width<=width && s.y+s.height<=height,`${id}: Share has a visible 44px touch target`);
    const buttons=await page.locator('.tp-actions > button').evaluateAll(elements=>elements.map(el=>{
      const r=el.getBoundingClientRect(), p=el.closest('.tp-column').getBoundingClientRect();
      const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return {width:r.width,height:r.height,left:r.left,right:r.right,top:r.top,bottom:r.bottom,parentLeft:p.left,parentRight:p.right,reachable:el.contains(hit)};
    }));
    assert.equal(buttons.length,4);
    for (const b of buttons) {
      assert.ok(b.width>=44 && b.height>=44 && b.left>=b.parentLeft-1 && b.right<=b.parentRight+1 && b.top>=0 && b.bottom<=height && b.reachable,`${id} ${width}x${height}: title actions remain visible and tappable`);
    }
    await share.click();
    assert.equal(await page.evaluate(()=>window.__copied),`${base}/?vn=${id}`);
    const status=await page.locator('.tp-share-note').boundingBox();
    assert.ok(status && status.x+status.width<=width,`${id}: copy confirmation stays on screen`);
    await page.close();
  }
  console.log('VN share: left-aligned below Story notes and tappable on small landscape phones and desktop for all eight titles');
} finally { await browser.close(); }
