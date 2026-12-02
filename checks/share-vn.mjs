import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import express from 'express';
import handler, { sendVnShare } from '../api/share-vn.js';
import { VISUAL_NOVELS, EXTRA_WALKTHROUGHS } from '../src/visual-novels.js';
import { vnShareUrl } from '../src/vn-share.js';

// All preview artwork is a true 1200 × 630 JPEG and belongs to a supported VN.
function jpegSize(path) {
  const b=readFileSync(path); assert.equal(b.readUInt16BE(0),0xffd8);
  for (let i=2;i<b.length;) {
    assert.equal(b[i],0xff); const marker=b[i+1]; i+=2;
    if (marker===0xd9 || marker===0xda) break;
    const length=b.readUInt16BE(i);
    if ([0xc0,0xc1,0xc2].includes(marker)) return {height:b.readUInt16BE(i+3),width:b.readUInt16BE(i+5)};
    i+=length;
  }
  throw Error(`No JPEG size: ${path}`);
}
const entries=[...VISUAL_NOVELS,...EXTRA_WALKTHROUGHS];
assert.equal(entries.length,8);
for(const novel of entries) assert.deepEqual(jpegSize(`public/vn/share/${novel.id}.jpg`),{width:1200,height:630});
const run=(req,origin)=>{
  const result={headers:{}};
  const res={setHeader(k,v){result.headers[k]=v;},status(code){result.status=code;return this;},send(body){result.body=body;return this;}};
  if (origin) sendVnShare(req,res,origin); else handler(req,res);
  return result;
};
for(const novel of entries){
  const url=vnShareUrl(novel.id,'https://crystal-tears.vercel.app');
  const response=run({query:{id:novel.id},headers:{host:'crystal-tears.vercel.app'}});
  assert.equal(response.status,200);
  assert.match(response.headers['Content-Type'],/text\/html/);
  assert.ok(response.body.includes(`<meta property="og:title" content="${novel.title.replace(/&/g,'&amp;')}">`));
  assert.ok(response.body.includes(`<meta property="og:image" content="https://crystal-tears.vercel.app/vn/share/${novel.id}.jpg">`));
  assert.ok(response.body.includes('<meta property="og:image:width" content="1200">'));
  assert.ok(response.body.includes('<meta property="og:image:height" content="630">'));
  assert.ok(response.body.includes('<meta name="twitter:card" content="summary_large_image">'));
  assert.ok(response.body.includes(`<meta property="og:url" content="${url}">`));
  assert.ok(response.body.includes(`location.replace("/?vn=${novel.id}")`));
  assert.ok(response.body.includes(`content="0; url=/?vn=${novel.id}"`));
}
for(const id of ['v10','v70','archive-only','unknown','../air','<script>','']) assert.equal(run({query:{id},headers:{host:'example.test'}}).status,404);
assert.equal(run({params:{id:'narcissu'},headers:{}},'https://frontend.test').body.includes('https://frontend.test/vn/share/narcissu.jpg'),true);
assert.ok(run({query:{id:'air'},headers:{host:'bad\"><script'}}).body.includes('https://crystal-tears.vercel.app/vn/share/air.jpg'));
const routes=JSON.parse(readFileSync('vercel.json','utf8')).rewrites;
assert.ok(routes.find(r=>r.source==='/share/vn/:id'&&r.destination==='/api/share-vn?id=:id'));
assert.match(readFileSync('scripts/netlify-build.mjs','utf8'),/\/share\/vn\/:id\s+\$\{origin\}\/share\/vn\/:id/);
assert.match(readFileSync('vite.config.js','utf8'),/"\/share\/vn"/);

// Exercise the public HTTP response as a crawler: no session, no scripts needed.
const app=express();
app.get('/share/vn/:id',(req,res)=>sendVnShare(req,res,'https://frontend.test'));
app.use(express.static('public'));
const server=app.listen(0,'127.0.0.1');
await new Promise(resolve=>server.once('listening',resolve));
try {
  const base=`http://127.0.0.1:${server.address().port}`;
  for (const novel of entries) {
    const response=await fetch(`${base}/share/vn/${novel.id}`,{headers:{'user-agent':'facebookexternalhit/1.1'}});
    assert.equal(response.status,200);
    const html=await response.text();
    const image=html.match(/<meta property="og:image" content="([^"]+)">/)[1];
    const img=await fetch(base+new URL(image).pathname);
    assert.equal(img.status,200); assert.match(img.headers.get('content-type'),/image\/jpeg/);
  }
  assert.equal((await fetch(`${base}/share/vn/v70`)).status,404);
} finally { await new Promise(resolve=>server.close(resolve)); }
console.log('VN sharing: all eight public landscape previews, metadata, redirects, deployment routes and invalid-id checks passed');
