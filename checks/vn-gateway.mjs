// Exercise the real Express gateway and client together. Mock only the external VNDB
// boundary: an empty image-free response used to be introduced by our own proxy.
import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import { installVndbGateway, shapeVndbResults } from '../server/vndb-gateway.mjs';
import { resolveRecommendationSeed, similarNovels, fetchCuratedDetails, fetchNovelScreens } from '../src/vndb.js';
import { VISUAL_NOVELS } from '../src/visual-novels.js';
const tags = [
  {id:'g1',name:'Time Travel',category:'cont',rating:2.7,spoiler:0.05},
  {id:'g2',name:'Psychological Horror',category:'cont',rating:2.6,spoiler:0},
];
const storyFields = 'id,title,tags.id,tags.name,tags.rating,tags.category,tags.spoiler,developers.id,developers.name';
const seed = {id:'v800',title:'Fixture seed',tags,developers:[{id:'p800',name:'Fixture studio'}]};
assert.equal(shapeVndbResults([seed], storyFields).length, 1, 'No image is expected on story-only metadata');
assert.equal(shapeVndbResults([seed], 'id,title,image.url')[0].image,null,'Keep metadata but omit missing or unsafe artwork');
const stripped = shapeVndbResults([{...seed,image:{url:'unsafe'},screenshots:[{url:'unsafe'}],
  tags:[...tags,{id:'g99',name:'Nukige',category:'ero',rating:3}]}], storyFields)[0];
assert.ok(!('image' in stripped) && !('screenshots' in stripped));
assert.equal(stripped.tags.length,2,'Only non-erotic story tags leave the metadata path');
const app=express(); app.use(express.json()); installVndbGateway(app);
const server=createServer(app);
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
const nativeFetch=globalThis.fetch;
const calls=[];
globalThis.fetch=async(url,options)=>{
  if(String(url)!=='https://api.vndb.org/kana/vn') return nativeFetch(new URL(url,base),options);
  const body=JSON.parse(options.body); calls.push(body);
  if(body.filters[2]==='invalid-query') return {ok:false,status:400,text:async()=>'{"error":"invalid field"}'};
  const metadata=!body.fields.includes('image.');
  if(body.fields.includes('screenshots.') && !body.fields.includes('image.')) return {
    ok:true,status:200,text:async()=>JSON.stringify({results:[{id:'v800',screenshots:[
      ...[1,2,3].map(i=>({url:`https://t.vndb.org/sf/${i}.jpg`,dims:[1280,720],sexual:0,violence:0})),
      {url:'https://t.vndb.org/sf/nude.jpg',dims:[1280,720],sexual:2,violence:0},
      {url:'https://t.vndb.org/sf/unrated.jpg',dims:[1280,720],violence:0},
      {url:'https://t.vndb.org/sf/portrait.jpg',dims:[600,900],sexual:0,violence:0},
    ]}]}),
  };
  const results=metadata ? [{...seed,
    title: body.filters[0]==='search' ? body.filters[2] : seed.title,
    description:'A [b]curated[/b] story synopsis.',released:'2007-07-27',rating:85,votecount:123,length_minutes:1200,
  }] : [{...seed,id:'v801',title:'Related fixture',image:{url:'https://t.vndb.org/cv/1.jpg',sexual:0,violence:0,dims:[600,900]}}];
  return {ok:true,status:200,text:async()=>JSON.stringify({results,more:false})};
};
try {
  const resolved=await resolveRecommendationSeed('v800');
  assert.equal(resolved.id,'v800','Client seed survives the real server proxy');
  assert.equal(resolved.tags.length,2,'Low fractional spoiler averages do not erase story tags');
  const recs=await similarNovels(resolved);
  assert.deepEqual(recs.map(n=>n.id),['v801']);
  assert.match(recs[0].recommendationReason,/Because you love Fixture seed/);
  assert.ok(recs[0].cover.includes('/cv/1.jpg') || recs[0].cover.includes('%2Fcv%2F1.jpg'));
  const detail=await fetchCuratedDetails(VISUAL_NOVELS.find(n=>n.id==='hourglass-of-summer'));
  assert.equal(detail.description,'A curated story synopsis.');
  assert.equal(detail.id,'v800');
  assert.ok(!('cover' in detail) && !('screens' in detail),'Curated metadata never imports unreviewed artwork');
  assert.equal(await fetchCuratedDetails({id:'other',title:'Untrusted'}),null);
  const bad=await nativeFetch(`${base}/api/vndb/vn`,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({filters:['search','=','invalid-query'],fields:'id,title'})});
  assert.equal(bad.status,400,'Schema errors retain their status for client field fallback');
  assert.ok(calls.some(body=>!body.fields.includes('image.')));
  const screenshots=await fetchNovelScreens('v800');
  assert.equal(screenshots.length,3,'Individually safe photos survive the real gateway without a cover');
  assert.ok(screenshots.every(url=>url.startsWith('/api/vndb/img?u=')));
  assert.deepEqual(await fetchNovelScreens('little-busters'),[],'Local slugs are not mistaken for VNDB IDs');
  const removed=await nativeFetch(`${base}/api/vnclub/similar/v800`);
  assert.equal(removed.status,404,'Removed provider route must not remain installed');
  console.log('Real VNDB gateway/client integration: image-free seeds, Similar, curated synopsis and safety passed');
} finally {
  globalThis.fetch=nativeFetch;
  await new Promise(resolve=>server.close(resolve));
}
