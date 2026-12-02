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
    const palette=await player.evaluate(root=>{
      const style=s=>getComputedStyle(root.querySelector(s));
      const caption=style('.tp-narcissu-caption'), tool=style('.tp-watch-tools .tp-btn'), head=style('.tp-watch-head');
      const shell=getComputedStyle(root), frame=style('.tp-player-frame');
      return {background:shell.backgroundColor,backgroundImage:shell.backgroundImage,frameBorder:frame.borderTopColor,frameBorderWidth:frame.borderTopWidth,header:head.backgroundColor,headerText:style('.tp-watch-heading > small').color,button:tool.backgroundColor,buttonText:tool.color,caption:caption.color};
    });
    assert.equal(palette.background,'rgb(248, 247, 242)','Player has a light paper fallback');
    for (const stop of ['rgb(231, 213, 196)', 'rgb(250, 249, 245)', 'rgb(200, 227, 240)']) assert.ok(palette.backgroundImage.includes(stop), 'Player background blends brown, white and blue');
    assert.equal(palette.frameBorder,'rgb(152, 114, 90)','Player frame is brown');
    assert.equal(palette.frameBorderWidth,'3px','Player has a visible brown outline');
    assert.equal(palette.header,'rgb(241, 232, 220)','Header uses warm brown paper');
    const contrast=(a,b)=>{
      const luminance=c=>{const rgb=c.match(/\d+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];};
      const [x,y]=[luminance(a),luminance(b)].sort((m,n)=>n-m); return (x+.05)/(y+.05);
    };
    assert.ok(contrast(palette.headerText,palette.header)>=4.5,'Header text has adequate contrast against its paper colour');
    assert.ok(contrast(palette.buttonText,palette.button)>=4.5,'Tool labels have adequate contrast');
    for (const ground of ['rgb(231, 213, 196)', 'rgb(250, 249, 245)', 'rgb(200, 227, 240)']) assert.ok(contrast(palette.caption,ground)>=4.5,'Footer text remains readable across the gradient');
    await player.getByRole('button',{name:'Mark as completed'}).click();
    const complete=await player.locator('.tp-completion-toggle').evaluate(el=>({fg:getComputedStyle(el).color,bg:getComputedStyle(el).backgroundColor}));
    assert.ok(contrast(complete.fg,complete.bg)>=4.5,'Completed state stays readable');
    await page.close();
  }
  console.log('Narcissu: original title and player wordmarks load and fit emulated phone and desktop viewports');
} finally { await browser.close(); }
