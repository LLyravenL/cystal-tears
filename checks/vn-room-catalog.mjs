import assert from 'node:assert/strict';
import {vnRoomRoutes,vnRoomSelection,normalizeVnRoomContext,validateVnRoomVideo} from '../src/vn-room-catalog.js';
import {resolveVnRoomSelection} from '../server/vn-room.mjs';
for(const id of ['air','kanon','little-busters','hourglass-of-summer','corpse-party','narcissu']){
  for(const route of vnRoomRoutes(id))for(let i=0;i<route.parts.length;i++){
    const selection=vnRoomSelection(id,route,i);
    assert.equal(validateVnRoomVideo(selection.vn,selection.videoId).episode,i);
    assert.deepEqual(await resolveVnRoomSelection(selection,{}),selection);
  }
}
assert.equal(vnRoomRoutes('hourglass-of-summer')[0].parts.length,7);
assert.equal(vnRoomRoutes('narcissu')[0].parts[0].videoId,'DejEb0dVYkE');
assert.equal(vnRoomRoutes('narcissu')[0].parts[0].duration,'3:08:47');
assert.throws(()=>validateVnRoomVideo({vnId:'narcissu',routeId:'walkthrough',episode:0},'wrong000000'));
assert.throws(()=>normalizeVnRoomContext({vnId:'narcissu',routeId:'walkthrough',episode:1}));
assert.equal(vnRoomRoutes('clannad').length,18);
const tomoyo=vnRoomRoutes('clannad').find(r=>r.id==='tomoyo');
assert.equal(tomoyo.parts.length,34);
assert.throws(()=>validateVnRoomVideo({vnId:'clannad',routeId:'tomoyo',episode:33},'HlriG5HmKsA'));
for(const bad of [null,{vnId:'bad'}, {vnId:'air',routeId:'bad',episode:0},{vnId:'kanon',routeId:'ayu',episode:99},{vnId:'higurashi',routeId:'<script>',episode:0},{vnId:'higurashi',routeId:'chapter-1',episode:-1}])assert.throws(()=>normalizeVnRoomContext(bad));
const hig=vnRoomRoutes('higurashi',[
  {videoId:'ESyo1VOCIJ8',title:'Chapter 1 / Onikakushi「Day #0」'},
  {videoId:'h0z2q5Hmr_o',title:'Chapter 1 / Onikakushi「Day #1」'},
  {videoId:'fixture0002',title:'Chapter 2 / Watanagashi「Day #0」'},
]);
assert.equal(hig.length,2);assert.equal(hig[0].parts.length,2);
const hs=vnRoomSelection('higurashi',hig[1],0);
await resolveVnRoomSelection(hs,{higurashi:async()=>({parts:hig.flatMap(r=>r.parts)})});
await assert.rejects(()=>resolveVnRoomSelection({...hs,videoId:'fixture0003'},{higurashi:async()=>({parts:hig.flatMap(r=>r.parts)})}),/does not match/);
await assert.rejects(()=>resolveVnRoomSelection(hs,{higurashi:async()=>{throw Error('offline');}}),/offline/);
const cl={type:'youtube',videoId:'fixture0001',vn:{vnId:'clannad',routeId:'baseball',episode:0}};
await resolveVnRoomSelection(cl,{clannad:async()=>({parts:[{videoId:'fixture0001'}]})});
await assert.rejects(()=>resolveVnRoomSelection(cl,{clannad:async()=>({parts:[{videoId:'fixture0002'}]})}),/does not match/);
console.log('VN room references, every static episode, dynamic metadata checks, chapter grouping, and Tomoyo boundary passed');
