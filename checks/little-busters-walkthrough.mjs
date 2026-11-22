import assert from 'node:assert/strict';
import {LITTLE_BUSTERS_ROUTES as routes,LITTLE_BUSTERS_TOTAL_SECONDS as total} from '../src/little-busters-walkthrough.js';
assert.deepEqual(routes.map(r=>r.count),[7,2,4,4,5,5,4,2,4,5,3,4,2]);
const parts=routes.flatMap(r=>r.parts);
assert.equal(parts.length,51);
assert.equal(new Set(parts.map(p=>p.videoId)).size,51);
for(const p of parts){assert.match(p.videoId,/^[\w-]{11}$/);assert.match(p.duration,/^\d+:[0-5]\d:[0-5]\d$/);}
assert.equal(total,435909);
assert.equal(total,parts.reduce((s,p)=>s+p.duration.split(':').reduce((n,v)=>n*60+Number(v),0),0));
assert.equal(total,routes.reduce((s,r)=>s+r.seconds,0));
assert.equal(parts[0].videoId,'4iaplz-w0U8');
assert.equal(parts.at(-1).videoId,'eR5w3t0Jydw');
assert.match(parts[37].title,/Kanata.*Muscle Sensation.*Kurugaya/);
assert.match(parts[41].title,/Kanata.*Sasami/);
assert.match(parts[44].title,/Sasami.*Saya/);
assert.match(parts[49].title,/Baka Riki.*Kud/);
console.log('Little Busters: 51 unique videos, mixed-session labels, route counts and total runtime passed');
