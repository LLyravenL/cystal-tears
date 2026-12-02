// Start Vite, then set CHROMIUM_PATH and optionally CT_BASE_URL / LD_LIBRARY_PATH.
// API responses are stubbed so the layout check does not require a live backend.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { VISUAL_NOVELS, EXTRA_WALKTHROUGHS } from '../src/visual-novels.js';
const base = process.env.CT_BASE_URL || 'http://127.0.0.1:5173';
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
const cases = [
  ...[...VISUAL_NOVELS,...EXTRA_WALKTHROUGHS].map(novel=>({id:novel.id,width:480,height:320})),
  {id:'kanon',width:1340,height:800}, // Screenshot-sized tablet in landscape.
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
    const s=await share.boundingBox(), n=await notes.boundingBox(), heart=await page.locator('.tp-heart').boundingBox();
    assert.ok(s && n && Math.abs(s.x+s.width-5-(n.x+n.width))<1 && s.y+5>=n.y+n.height,`${id} ${width}x${height}: Share is directly beneath the right edge of Story notes`);
    const drawn=await share.evaluate(el=>{const css=getComputedStyle(el,'::before');return {width:parseFloat(css.width),height:parseFloat(css.height)};});
    assert.ok(heart && drawn.width===heart.width && drawn.height===heart.height,`${id}: Share matches the heart's visual size`);
    assert.ok(s.width>=44 && s.height>=44,`${id}: Share has a 44px touch target`);
    assert.ok(s.x>=0 && s.x+s.width<=width && s.y+s.height<=height,`${id}: Share stays visible`);
    const hit=await share.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.left+1,r.top+r.height/2)) && el.contains(document.elementFromPoint(r.right-1,r.top+r.height/2));});
    assert.ok(hit,`${id}: Share retains a 44px touch area`);
    assert.equal(await share.textContent(),'','Share is icon-only');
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
    assert.equal(await page.evaluate(()=>window.__copied),`${base}/share/vn/${id}`);
    assert.equal(await page.locator('.tp-share-note').textContent(),'Link copied','Copy remains announced');
    assert.equal(await share.textContent(),'','Copy confirmation uses an icon rather than visible text');
    assert.ok(await share.locator('.lucide-check').count(),'Copy success shows a check icon');
    await page.close();
  }
  console.log('VN share: right-aligned below Story notes and tappable on small landscape phones and desktop for all eight titles');
} finally { await browser.close(); }
