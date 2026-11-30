// Real-browser geometry check. Run with CHROMIUM_PATH and any required LD_LIBRARY_PATH.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
const { outputFiles } = await build({
  stdin: { contents: `import React from 'react'; import {createRoot} from 'react-dom/client';
    import NovelTitle from './src/NovelTitle.jsx'; import {VISUAL_NOVELS} from './src/visual-novels.js';
    import './src/visual-novels.css';
    window.fetch=async()=>({ok:true,json:async()=>({results:[]})});
    const root=createRoot(document.getElementById('root'));
    window.showNovel=(index,extra={})=>root.render(<div className="vn-room"><NovelTitle key={index+JSON.stringify(extra)}
      novel={{...VISUAL_NOVELS[index],screens:['/vn-air-2k.jpg','/vn-kanon-2k.jpg','/vn-air-2k.jpg'],
        description:'A story with a full synopsis. '.repeat(30),tags:['Mystery','Friendship','Time Travel'],rating:86,votecount:11505,...extra}} onBack={()=>{}} /></div>);
    window.showNovel(1);`,
    resolveDir: process.cwd(), loader:'jsx' },
  bundle:true,write:false,outfile:'fixture.js',format:'esm',platform:'browser',
  external:['/vn-hourglass.jpg','/vn-corpse-party-2k.jpg'], // Public artwork is served by the fixture HTTP server.
  define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},
});
const server = createServer(async(req,res)=>{
  if(req.url==='/') { res.setHeader('Content-Type','text/html');return res.end('<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><link rel="stylesheet" href="/fixture.css"><script type="module" src="/fixture.js"></script>'); }
  const built=outputFiles.find(f=>f.path.endsWith(req.url));
  if(built){res.setHeader('Content-Type',req.url.endsWith('.css')?'text/css':'text/javascript');return res.end(built.contents);}
  try { if(!/^\/[\w/.-]+$/.test(req.url)) throw Error();res.end(await readFile(`public${req.url}`)); }
  catch {res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
  for(const [width,height] of [[640,360],[740,390],[1024,768],[1340,640],[1920,1080]]) {
    const page=await browser.newPage({viewport:{width,height}});
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.locator('.tp-wordmark').waitFor({state:'attached'});

    await page.locator('.tp-wordmark').evaluate(img=>img.decode());
    const geometry=()=>page.evaluate(()=>Object.fromEntries(['.tp-stage','.tp-print','.tp-scenes','.tp-column'].map(q=>{
      const r=document.querySelector(q).getBoundingClientRect();return [q,[r.x,r.y,r.width,r.height]];
    })));
    // Wait for the initial paper reveal to settle before comparing positions.
    await page.waitForTimeout(900);
    const before=await geometry();
    for(const opener of ['.tp-id','[aria-controls="vn-similar-drawer"].tp-btn','[aria-controls="vn-related-drawer"].tp-btn']) {
      await page.locator(opener).click();
      await page.waitForTimeout(420);
      const after = await geometry();
      for (const key of Object.keys(before)) for (let i=0;i<4;i++) {
        assert.ok(Math.abs(after[key][i]-before[key][i])<0.1,`${width}: drawer must not shift/reflow ${key}: ${before[key]} -> ${after[key]}`);
      }
      const style=await page.evaluate(()=>{
        const drawer=document.querySelector('.tp-drawer.is-open'),r=drawer.getBoundingClientRect();
        const filter=q=>getComputedStyle(document.querySelector(q)).filter;
        return {left:r.left,right:r.right,width:r.width,filter:filter('.tp-column'),cover:filter('.tp-print'),
          scenes:filter('.tp-scenes'),desk:filter('.tp-desk'),stage:filter('.tp-stage'),
          underline:getComputedStyle(document.querySelector('.tp-underline path')).stroke};
      });
      assert.ok(style.right<=width && style.left>=0,`${width}: drawer fits viewport`);
      assert.match(style.filter,/blur/);
      for(const key of ['cover','scenes','desk','stage']) assert.equal(style[key],'none',`${width}: artwork is not blurred by ${key}`);
      assert.equal(style.underline,'rgb(232, 71, 90)','Red underline stays beneath the logo');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(420);
    }
    await page.close();
  }
  let scrolledPanels = 0;
  for (const [width,height] of [[480,240],[568,280],[640,320],[640,360],[740,390],[915,412],[1024,500],[1340,480],[1920,500]]) {
    const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.locator('.tp-actions').waitFor();
    for (let index=0;index<7;index++) {
      const extra=index===6 ? {id:'v999999',title:'A very long archive novel title that should scroll without hiding any actions',source:'vndb',developer:'A very long studio name',playlistId:'',firstVideoId:''} : {};
      await page.evaluate(({index,extra})=>window.showNovel(index%6,extra),{index,extra});
      await page.waitForTimeout(100);
      const actions=page.locator('.tp-actions');
      const bounds=await actions.boundingBox();
      assert.ok(bounds.y>=48 && bounds.y+bounds.height<=height-4,`${width}x${height}, novel ${index}: complete action row is visible`);
      for (const button of await actions.locator('button').all()) {
        const r=await button.boundingBox();
        assert.ok(r.x>=0 && r.x+r.width<=width && r.y>=48 && r.y+r.height<=height-4,`${width}x${height}: button fits viewport`);
        assert.ok(r.height>=44, 'Actions keep finger-sized targets');
        if(await button.isEnabled()) await button.click({trial:true});
      }
      const information=await page.locator('.tp-info').boundingBox();
      assert.ok(bounds.y - (information.y + information.height) <= 16,
        'Actions follow information without a stretched empty gap, including wide screens');
      const content=await page.locator('.tp-info').evaluate(el=>({client:el.clientHeight,scroll:el.scrollHeight}));
      if(content.scroll <= content.client + 1) {
        const last=await page.locator('.tp-info').evaluate(el=>el.lastElementChild.getBoundingClientRect().bottom);
        assert.ok(bounds.y-last <= 24,'When content fits, actions sit immediately below the last detail');
      }
      const before=await actions.boundingBox();
      const artworkGeometry=()=>page.evaluate(()=>[...document.querySelectorAll('.tp-print,.tp-scenes,.tp-scene,.tp-card')].map(el=>{
        const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height];
      }));
      const artworkBefore=await artworkGeometry();
      const scrollBefore=await page.evaluate(()=>[window.scrollX,window.scrollY,document.querySelector('.tp').scrollTop]);
      const scroll=await page.locator('.tp-info').evaluate(el=>{
        el.scrollTop=el.scrollHeight;
        return {top:el.scrollTop,overflow:el.scrollHeight>el.clientHeight};
      });
      if(scroll.overflow) {
        assert.ok(scroll.top>0,'An overflowing information panel actually scrolls');
        scrolledPanels++;
      }
      assert.deepEqual(await artworkGeometry(),artworkBefore,'Information scrolling never moves the cover or any screenshot');
      assert.deepEqual(await page.evaluate(()=>[window.scrollX,window.scrollY,document.querySelector('.tp').scrollTop]),scrollBefore,'Scrolling stays inside information, not the page');
      assert.deepEqual(await actions.boundingBox(),before,'Scrolling information never moves the actions');
      assert.equal(await page.locator('.tp-card').isVisible(),true,'Short phones retain the overlapping synopsis card');
      const paper=await page.locator('.tp-card').evaluate(el=>{
        const style=getComputedStyle(el), text=el.querySelector('.tp-card-text');
        const textStyle=getComputedStyle(text);
        return {position:style.position,bottom:style.bottom,margin:parseFloat(style.marginTop),
          stamp:el.querySelector('.tp-stamp').getBoundingClientRect().width,
          textHeight:text.clientHeight,lineHeight:parseFloat(textStyle.lineHeight)};
      });
      assert.equal(paper.position,'relative','Original synopsis card stays in the print stack flow');
      assert.ok(['auto','0px'].includes(paper.bottom),'No custom bottom offset replaces the original card flow');
      assert.ok(paper.margin<0,'Original negative-margin overlap is preserved');
      assert.ok(paper.stamp>=50,'Keep the original stamp, not the miniature replacement');
      assert.ok(paper.textHeight<=paper.lineHeight*2+1,'Only the preview is shortened to two lines');
      const card=await page.locator('.tp-card').boundingBox();
      assert.ok(card.x>=0 && card.y>=48 && card.x+card.width<=width && card.y+card.height<=height,
        'Synopsis card fits the phone viewport');
      await page.locator('.tp-synopsis-open').click();
      await page.locator('#vn-synopsis-drawer.is-open').waitFor();
      await page.keyboard.press('Escape');
      await page.waitForTimeout(360);
      if (width===640 && height===360 && index===4 && process.env.CT_SCREENSHOT) {
        await mkdir('.cache/vn',{recursive:true});
        await page.locator('.tp-info').evaluate(el=>el.scrollTop=0);
        await page.screenshot({path:'.cache/vn/small-higurashi.png'});
      }
    }
    await page.close();
  }
  // No remote playback dependency: verify switching and geometry with embeds blocked.
  for (const [width,height] of [[480,240],[640,360],[915,412],[1024,488],[1340,640],[1920,1080]]) {
    const page = await browser.newPage({viewport:{width,height}});
    await page.route('https://www.youtube-nocookie.com/**', route => route.abort());
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.evaluate(() => window.showNovel(3));
    await page.locator('.tp-go').click();
    const shelf = page.locator('.tp-watch-parts');
    await shelf.waitFor();
    assert.equal(await page.locator('.tp-player-summer').count(), 1);
    assert.equal(await page.locator('.tp-screening-footer .lucide-hourglass').count(), 1);
    assert.ok(await page.locator('.tp-themed-wordmark').evaluate(img => img.complete && img.naturalWidth > 0), 'Original wordmark loads');
    assert.ok(await page.locator('.tp-player-wrap').evaluate(el => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1), 'Screening room fits on one page');
    assert.ok(await page.locator('.tp-watch-art').evaluate(el => getComputedStyle(el).clipPath.includes('polygon')), 'Artwork has a diagonal edge');
    const frame = await page.locator('.tp-player-frame').boundingBox();
    const panel = await shelf.boundingBox();
    const tools = page.locator('.tp-player-summer .tp-watch-tools');
    const heading = await page.locator('.tp-watch-heading').boundingBox();
    const art = await page.locator('.tp-watch-art').boundingBox();
    assert.ok(heading.x + heading.width <= art.x, 'Header text never overlaps artwork');
    assert.equal(await tools.locator('.lucide-rotate-ccw').count(), 0, 'No misleading reset-style icon');
    assert.ok(await tools.getByText('Resume saved place', {exact:true}).isVisible(), 'Resume text stays visible');
    const save = await tools.getByRole('button', {name:'Save my place', exact:true}).boundingBox();
    const resume = await tools.getByRole('button', {name:'Resume saved place', exact:true}).boundingBox();
    assert.ok(save.x >= 0 && resume.x >= 0, 'Left toolbar stays inside the viewport');
    assert.ok(save.x + save.width <= frame.x && resume.x + resume.width <= frame.x && Math.abs(save.y-frame.y)<.1, 'Labelled toolbar stays left and top-aligned at every size');
    assert.ok(save.width >= 90 && resume.width >= 90, 'No icon-only slivers');
    assert.ok(Math.abs(panel.y-frame.y)<.1 && Math.abs(panel.height-frame.height)<1, 'Video and parts share top and bottom edges');
    // Device text scaling / long lists must never set the playback row height.
    await shelf.evaluate(el => {
      el.querySelectorAll('strong, small').forEach(node => node.style.fontSize = '20px');
      const list = el.querySelector('ol');
      list.append(...Array.from(list.children, node => node.cloneNode(true)));
    });
    const oversizedPanel = await shelf.boundingBox();
    const stableFrame = await page.locator('.tp-player-frame').boundingBox();
    assert.ok(Math.abs(oversizedPanel.height-stableFrame.height)<1, 'Large episode text and extra rows cannot enlarge the sidebar');
    assert.ok(Math.abs(frame.height-stableFrame.height)<.1, 'Episode content cannot enlarge the video');
    assert.ok(await shelf.locator('ol').evaluate(el => el.scrollHeight > el.clientHeight), 'Overflow stays inside the episode list');
    await shelf.evaluate(el => {
      el.querySelectorAll('strong, small').forEach(node => node.style.removeProperty('font-size'));
      const list = el.querySelector('ol');
      while (list.children.length > 7) list.lastElementChild.remove();
    });
    assert.ok(resume.y >= save.y + save.height, 'Save and resume are stacked vertically');
    await tools.evaluate(el => el.style.display = 'none');
    const withoutTools = await page.locator('.tp-player-frame').boundingBox();
    const panelWithoutTools = await shelf.boundingBox();
    for (const key of ['x','y','width','height']) {
      assert.ok(Math.abs(frame[key] - withoutTools[key]) < .1, 'Toolbar must not move or resize the player');
      assert.ok(Math.abs(panel[key] - panelWithoutTools[key]) < .1, 'Toolbar must not move the parts shelf');
    }
    await tools.evaluate(el => el.style.removeProperty('display'));
    const beforeToolScroll = await page.locator('.tp-player-wrap').evaluate(el => el.scrollTop);
    await tools.getByRole('button', {name:'Save my place', exact:true}).click();
    await page.getByRole('status').filter({hasText:'Start the video'}).waitFor();
    await page.locator('.tp-player-wrap').evaluate((el, top) => el.scrollTop = top, beforeToolScroll);
    const afterToolAction = await page.locator('.tp-player-frame').boundingBox();
    for (const key of ['x','y','width','height']) assert.ok(Math.abs(frame[key] - afterToolAction[key]) < .1, 'Bookmark feedback must not shift the video');

    assert.ok(frame.width > 100 && frame.height > 60, 'Video remains usable on short phones');
    assert.ok(panel.x >= frame.x + frame.width, 'Parts remain to the right in landscape');
    assert.ok(panel.x + panel.width <= width, 'Parts do not overflow the viewport');
    assert.ok(await shelf.locator('ol').evaluate(el => el.scrollHeight >= el.clientHeight));
    for (let i=0;i<7;i++) {
      await shelf.locator('button').nth(i).click();
      assert.equal(await shelf.locator('[aria-current="true"]').count(),1);
      assert.equal(await shelf.locator('button').nth(i).getAttribute('aria-current'),'true');
    }
    assert.ok((await page.locator('.tp-player-frame iframe').getAttribute('src')).includes('tNkM1sQh9RE'));
    if (width===1340 && process.env.CT_SCREENSHOT) {
      await mkdir('.cache/vn',{recursive:true});
      await page.screenshot({path:'.cache/vn/hourglass-parts.png'});
    }
    await page.close();
  }
  for (const [width,height] of [[480,240],[640,360],[915,412],[1024,488],[1340,640],[1920,1080]]) {
    const page = await browser.newPage({viewport:{width,height}});
    await page.route('https://www.youtube-nocookie.com/**', route => route.abort());
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.evaluate(() => window.showNovel(5));
    await page.locator('.tp-go').click();
    await page.locator('.tp-player-corpse').waitFor();
    assert.equal(await page.locator('.tp-player-summer').count(), 0, 'Themes never leak between novels');
    assert.equal(await page.locator('.tp-watch-head > .tp-blood-mark').count(), 1);
    assert.equal(await page.locator('.tp-themed-wordmark').getAttribute('src'), '/vn/logos/corpse-party.webp');
    assert.ok(await page.locator('.tp-themed-wordmark').evaluate(img => img.complete && img.naturalWidth > 0));
    assert.ok((await page.locator('.tp-player-frame iframe').getAttribute('src')).includes('xpG2VhgTYpg'), 'Preserve the existing walkthrough');
    assert.equal(await page.locator('.tp-watch-parts').count(), 0, 'Do not invent parts for the single video');
    assert.equal(await page.locator('.tp-player-corpse a').count(), 0);
    assert.ok(await page.locator('.tp-player-wrap').evaluate(el => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1), 'Screening room fits on one page');
    assert.ok(await page.locator('.tp-watch-art').evaluate(el => getComputedStyle(el).clipPath.includes('polygon')), 'Artwork has a diagonal edge');
    const frame = await page.locator('.tp-player-frame').boundingBox();
    const tools = page.locator('.tp-watch-tools');
    const save = await tools.getByRole('button',{name:'Save my place',exact:true}).boundingBox();
    const resume = await tools.getByRole('button',{name:'Resume saved place',exact:true}).boundingBox();
    assert.ok(save.x >= 0 && resume.x >= 0 && save.width >= 90 && resume.width >= 90);
    assert.ok(save.x + save.width <= frame.x && resume.x + resume.width <= frame.x && Math.abs(save.y-frame.y)<.1, 'Corpse Party toolbar stays left at every size');
    assert.ok(resume.y >= save.y + save.height);
    await tools.evaluate(el => el.style.display = 'none');
    const without = await page.locator('.tp-player-frame').boundingBox();
    for (const key of ['x','y','width','height']) assert.ok(Math.abs(frame[key]-without[key])<.1, 'Corpse Party toolbar must not move the video');
    await tools.evaluate(el => el.style.removeProperty('display'));
    await tools.getByRole('button',{name:'Save my place',exact:true}).click();
    await page.getByRole('status').filter({hasText:'Start the video'}).waitFor();
    if (width===1340 && process.env.CT_SCREENSHOT) {
      await mkdir('.cache/vn',{recursive:true});
      await page.screenshot({path:'.cache/vn/corpse-party-player.png'});
    }
    await page.close();
  }
  console.log('Corpse Party: original art, isolated dark theme and expanded bookmark controls at six sizes');
  console.log('Hourglass: aligned video/parts edges and expanded bookmark controls at six landscape sizes');
  assert.ok(scrolledPanels>0,'The regression must exercise actual overflowing content, not just a no-op scroll');
  console.log('Compact VN pages: six curated titles and long archive title at nine short-height phone/wide-screen sizes keep actions close to details and visible while information scrolls');
  console.log('VN overlay geometry, selective blur and red wordmark underlines passed at five viewport sizes');
} finally {await browser?.close();await new Promise(r=>server.close(r));}
