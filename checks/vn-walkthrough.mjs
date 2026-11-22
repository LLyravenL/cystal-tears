import assert from 'node:assert/strict';
import { loadHigurashiWalkthrough, HIGURASHI_PLAYLIST } from '../server/vn-walkthrough.mjs';
import { validWalkthrough } from '../src/vn-walkthrough.js';
import { walkthroughFor, walkthroughEmbed } from '../src/visual-novels.js';
const videos=Array.from({length:203},(_,index)=>({index,videoId:`test${String(index).padStart(7,'0')}`,title:`Higurashi Hou | Chapter ${index+1}`,lengthSeconds:600+index}));
const calls=[];
const fetchImpl=async url=>{
  calls.push(url);
  const page=Number(new URL(url).searchParams.get('page'));
  return {ok:true,json:async()=>({playlistId:HIGURASHI_PLAYLIST,videoCount:203,videos:videos.slice((page-1)*100,page*100)})};
};
const full=await loadHigurashiWalkthrough({fetchImpl,hosts:['https://metadata.test']});
assert.equal(calls.length,3,'read every page, not the first 100');
assert.equal(full.count,203);
assert.equal(full.seconds,203*600+202*203/2);
assert.equal(full.parts.at(-1).videoId,videos.at(-1).videoId);
assert.equal(validWalkthrough(full),true);
assert.equal(validWalkthrough({...full,seconds:full.seconds-1}),false);
assert.equal(validWalkthrough({...full,parts:full.parts.slice(0,100)}),false);
for(const mutate of [v=>v.slice(0,100),v=>v.map((e,i)=>i===202?{...e,lengthSeconds:0}:e),v=>v.map((e,i)=>i===202?{...e,index:201}:e)]){
 await assert.rejects(loadHigurashiWalkthrough({hosts:['https://metadata.test'],fetchImpl:async()=>({ok:true,json:async()=>({playlistId:HIGURASHI_PLAYLIST,videoCount:203,videos:mutate(videos)})})}),e=>e.status===503,'reject partial durations/pagination/duplicate indexes');
}
const curated=walkthroughFor({title:'Higurashi no Naku Koro ni'});
assert.equal(curated.playlistId,HIGURASHI_PLAYLIST);
assert.equal(curated.firstVideoId,'ESyo1VOCIJ8');
assert.ok(walkthroughEmbed(curated).includes(`list=${HIGURASHI_PLAYLIST}`));
assert.ok(!JSON.stringify(curated).includes('Fl31W5EkXqs'));
console.log('Higurashi: full pagination, 203 durations, complete-only totals, replacement playlist and archive alias passed');
