import assert from 'node:assert/strict';
import { corvetteUrl, saveCorvetteUrl, validatedCorvetteUrl, VIFAM_CORVETTE_EP1 } from '../src/corvette.js';
const map = new Map();
const storage = {getItem:key=>map.get(key),setItem:(key,value)=>map.set(key,value)};
assert.equal(corvetteUrl(storage,9391,1),VIFAM_CORVETTE_EP1);
assert.equal(corvetteUrl(storage,9391,2),null,'Never repeat episode 1 for unknown episodes');
assert.equal(corvetteUrl(storage,16498,1),null);
const candidate='https://gotakudl.top/embed/Example_token?autoplay=false';
const saved=saveCorvetteUrl(storage,16498,2,candidate);
assert.equal(saved,'https://gotakudl.top/embed/Example_token?autoplay=true');
assert.equal(corvetteUrl(storage,16498,2),saved);
assert.equal(corvetteUrl(storage,16498,1),null);
assert.equal(corvetteUrl(storage,9391,2),null);
for (const invalid of ['javascript:alert(1)','https://gotakudl.top.evil.test/embed/123','https://gotaku.to/title/abc','https://user@gotakudl.top/embed/123','http://gotakudl.top/embed/123','https://gotakudl.top/embed/../download/123']) {
  assert.equal(validatedCorvetteUrl(invalid),null);
  assert.throws(()=>saveCorvetteUrl(storage,16498,2,invalid));
}
assert.equal(corvetteUrl({getItem(){throw Error('storage blocked');}},9391,1),VIFAM_CORVETTE_EP1);
assert.equal(corvetteUrl(storage,9391,0),null);
console.log('Corvette exact episode mappings, input validation, Vifam partial fallback and optional storage passed');
