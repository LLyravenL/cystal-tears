import assert from 'node:assert/strict';
import {KANON_ROUTES,KANON_TOTAL_SECONDS} from '../src/kanon-walkthrough.js';
assert.deepEqual(KANON_ROUTES.map(r=>[r.id,r.count]),[['prologue',1],['nayuki',6],['shiori',7],['makoto',6],['mai',8],['sayuri',1],['ayu',8]]);
const parts=KANON_ROUTES.flatMap(r=>r.parts);
assert.equal(parts.length,37);
assert.equal(new Set(parts.map(p=>p.videoId)).size,37);
let total=0;
for(const route of KANON_ROUTES){
  let seconds=0;
  for(const p of route.parts){assert.match(p.videoId,/^[\w-]{11}$/);assert.match(p.duration,/^\d+:[0-5]\d:[0-5]\d$/);seconds+=p.duration.split(':').reduce((s,v)=>s*60+Number(v),0);}
  assert.equal(route.seconds,seconds);total+=seconds;
}
assert.equal(KANON_TOTAL_SECONDS,total);
assert.equal(parts[0].videoId,'zx9h5hZyjt4');
assert.equal(parts.at(-1).videoId,'ObOieJCLZvI');
assert.equal(total,186566);
console.log('Kanon: 37 unique episodes, route boundaries, source endpoints and total runtime passed');
