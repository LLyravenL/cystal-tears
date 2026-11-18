// Real-browser geometry check. Run with CHROMIUM_PATH and any required LD_LIBRARY_PATH.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
const { outputFiles } = await build({
  stdin: { contents: `import React from 'react'; import {createRoot} from 'react-dom/client';
    import NovelTitle from './src/NovelTitle.jsx'; import {VISUAL_NOVELS} from './src/visual-novels.js';
    import './src/visual-novels.css';
    window.fetch=async()=>({ok:true,json:async()=>({results:[]})});
    createRoot(document.getElementById('root')).render(<div className="vn-room"><NovelTitle
      novel={{...VISUAL_NOVELS[1],screens:['/vn-air-2k.jpg','/vn-kanon-2k.jpg']}} onBack={()=>{}} /></div>);`,
    resolveDir: process.cwd(), loader:'jsx' },
  bundle:true,write:false,outfile:'fixture.js',format:'esm',platform:'browser',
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
    for(const opener of ['.tp-id','[aria-controls="vn-similar-drawer"].tp-btn']) {
      await page.locator(opener).click();
      await page.waitForTimeout(420);
      const after = await geometry();
      for (const key of Object.keys(before)) for (let i=0;i<4;i++) {
        assert.ok(Math.abs(after[key][i]-before[key][i])<0.1,`${width}: drawer must not shift/reflow ${key}`);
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
  console.log('VN overlay geometry, selective blur and red wordmark underlines passed at five viewport sizes');
} finally {await browser?.close();await new Promise(r=>server.close(r));}
