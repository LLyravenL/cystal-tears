// Exercise the real Express gateway and client together. Mock only the external VNDB
// boundary: an empty image-free response used to be introduced by our own proxy.
import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import { installVnclubGateway } from '../server/vnclub-gateway.mjs';
import { installVndbGateway, shapeVndbResults } from '../server/vndb-gateway.mjs';
import { resolveRecommendationSeed, similarNovels, fetchCuratedDetails } from '../src/vndb.js';
import { VISUAL_NOVELS } from '../src/visual-novels.js';
const tags = [
  {id:'g1',name:'Time Travel',category:'cont',rating:2.7,spoiler:0.05},
  {id:'g2',name:'Psychological Horror',category:'cont',rating:2.6,spoiler:0},
];
const storyFields = 'id,title,tags.id,tags.name,tags.rating,tags.category,tags.spoiler,developers.id,developers.name';
const seed = {id:'v800',title:'Fixture seed',tags,developers:[{id:'p800',name:'Fixture studio'}]};
assert.equal(shapeVndbResults([seed], storyFields).length, 1, 'No image is expected on story-only metadata');
assert.deepEqual(shapeVndbResults([seed], 'id,title,image.url'), [], 'Artwork requests retain the safety gate');
const stripped = shapeVndbResults([{...seed,image:{url:'unsafe'},screenshots:[{url:'unsafe'}],
  tags:[...tags,{id:'g99',name:'Nukige',category:'ero',rating:3}]}], storyFields)[0];
assert.ok(!('image' in stripped) && !('screenshots' in stripped));
assert.equal(stripped.tags.length,2,'Only non-erotic story tags leave the metadata path');
const app=express(); app.use(express.json()); installVndbGateway(app); installVnclubGateway(app);
const server=createServer(app);
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
const nativeFetch=globalThis.fetch;
const calls=[];
let clubCalls=0;
globalThis.fetch=async(url,options)=>{
  if(String(url).startsWith('https://vnclub.figamin.net/')) {
    clubCalls++;
    if(String(url).includes('/v999/')) throw new Error('provider offline');
    return {ok:true,json:async()=>({
    content_similar:[{vn_id:'v801',title:'Provider title must not be displayed',image_url:'https://bad.invalid/unsafe.jpg'}],
    users_also_read:[{vn_id:'v801'},{vn_id:'v802'},{vn_id:'not-an-id'},{vn_id:'v800'}],
  })}; }
  if(String(url)!=='https://api.vndb.org/kana/vn') return nativeFetch(new URL(url,base),options);
  const body=JSON.parse(options.body); calls.push(body);
  if(body.filters[2]==='invalid-query') return {ok:false,status:400,text:async()=>'{"error":"invalid field"}'};
  const metadata=!body.fields.includes('image.');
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
  assert.match(recs[0].recommendationReason,/Fixture seed.*VNClub/);
  assert.equal(recs[0].title,'Related fixture','Provider artwork and titles cannot bypass VNDB verification');
  assert.equal(recs[0].recommendationSignals.length,2,'Content and reader ranks both contribute');
  const provider=await nativeFetch(`${base}/api/vnclub/similar/v800`);
  const providerData=await provider.json();
  assert.equal(providerData.source,'vnclub');
  assert.equal(clubCalls,1,'Cache avoids repeatedly fetching the same public recommendation list');
  assert.ok(providerData.candidates.every(row=>/^v\d+$/.test(row.id)&&row.id!=='v800'));
  assert.ok(providerData.candidates.every(row=>!('title' in row)&&!('image_url' in row)));
  const invalid=await nativeFetch(`${base}/api/vnclub/similar/nope`);
  assert.equal(invalid.status,400);
  assert.ok(recs[0].cover.includes('/cv/1.jpg') || recs[0].cover.includes('%2Fcv%2F1.jpg'));
  const detail=await fetchCuratedDetails(VISUAL_NOVELS.find(n=>n.id==='little-busters'));
  assert.equal(detail.description,'A curated story synopsis.');
  assert.equal(detail.id,'v800');
  assert.ok(!('cover' in detail) && !('screens' in detail),'Curated metadata never imports unreviewed artwork');
  assert.equal(await fetchCuratedDetails({id:'other',title:'Untrusted'}),null);
  const bad=await nativeFetch(`${base}/api/vndb/vn`,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({filters:['search','=','invalid-query'],fields:'id,title'})});
  assert.equal(bad.status,400,'Schema errors retain their status for client field fallback');
  assert.ok(calls.some(body=>!body.fields.includes('image.')));
  const fallback=await similarNovels({...resolved,id:'v999',title:'Outage favourite'});
  assert.deepEqual(fallback.map(n=>n.id),['v801'],'Provider outage preserves story-affinity fallback');
  assert.ok(!fallback[0].recommendationReason.includes('VNClub'),'Fallback must not claim external evidence');
  const cooling=await nativeFetch(`${base}/api/vnclub/similar/v998`);
  assert.equal(cooling.status,503,'One outage does not cause slow retries for every beloved title');
  console.log('Real VNDB gateway/client integration: image-free seeds, Similar, curated synopsis and safety passed');
} finally {
  globalThis.fetch=nativeFetch;
  await new Promise(resolve=>server.close(resolve));
}
