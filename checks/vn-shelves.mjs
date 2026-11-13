import assert from 'node:assert/strict';
import { popularNovels, similarNovels, normalise, isPresentable, findNovelByTitle } from '../src/vndb.js';
import { rankRecommendations } from '../src/vn-recommendations.js';
const art = (extra = {}) => ({url:'https://t.vndb.org/cv/1.jpg',sexual:0,violence:0,dims:[600,900],...extra});
const tag = (id, name, extra = {}) => ({id,name,rating:2.5,category:'cont',spoiler:0,...extra});
const tags = [tag('g1','Time Travel'),tag('g2','Psychological Horror')];
const record = (id, extra = {}) => ({id,title:`Novel ${id}`,image:art(),tags,...extra});
const safe = record('v1', {screenshots:[art({url:'https://t.vndb.org/sf/2.jpg',dims:[1280,720]})]});
assert.equal(normalise(safe).cover, '/api/vndb/img?u=https%3A%2F%2Ft.vndb.org%2Fcv%2F1.jpg', 'Use the original portrait cover, never substitute a landscape still');
assert.ok(normalise(record('v3')).cover, 'Portrait artwork is not discarded');
assert.ok(normalise(record('v3', {image:art({dims:[900,900]})})).cover, 'Keep original cover art rather than requiring landscape dimensions');
for (const bad of [
  record('v2',{image:art({sexual:1.5})}),
  record('v2',{image:art({sexual:undefined})}),
  record('v2',{image:art({violence:undefined})}),
  record('v2',{tags:undefined}),
  record('v2',{tags:[{id:'g1',name:'Unrated metadata',rating:2}]}),
  record('v2',{tags:[tag('g3','Nukige')]}),
  record('v2',{tags:[tag('g3','Full Nudity')]}),
  record('v2',{tags:[tag('g3','Sexual Intercourse',{category:'ero'})]}),
]) assert.equal(isPresentable(bad),false,JSON.stringify(bad));
assert.equal(isPresentable(record('v3',{image:art({sexual:1}),tags:[tag('g3','Ecchi',{category:'ero'})]})),true,'Mild suggestive content remains allowed');
assert.deepEqual(normalise(record('v3',{screenshots:[art({sexual:2,dims:[1280,720]})]})).screens,[]);
const calls = [];
globalThis.fetch = async (_url, options) => {
  const body = JSON.parse(options.body); calls.push(body);
  assert.ok(!JSON.stringify(body).includes('content_rating'), 'Kana has no such field/filter');
  const own = body.filters[0] === 'id' && body.filters[1] === '=';
  return {ok:true,json:async()=>({results:own ? [record(body.filters[2])] : [safe, record('v2',{image:art({sexual:2})})]})};
};
assert.deepEqual((await popularNovels()).map(n=>n.id),['v1']);
assert.equal(calls[0].sort,'votecount');
assert.equal(calls[0].reverse,true);
const neighbours = await similarNovels({id:'v3',title:'Seed',tagIds:['g1','g2'],tags:tags.map(t=>t.name)});
assert.deepEqual(neighbours.map(n=>n.id),['v1']);
assert.match(neighbours[0].recommendationReason,/Seed/);
assert.deepEqual(await similarNovels({...normalise(safe)}),[],'Never recommend the seed itself');
calls.length=0;
assert.deepEqual((await similarNovels({id:'v3',source:'vndb',title:'Seed'})).map(n=>n.id),['v1']);
assert.deepEqual(calls[0].filters,['id','=','v3'],'Thin metadata is hydrated');
assert.deepEqual(calls[1].filters,['tag','=','g1']);
calls.length=0;
await similarNovels({id:'v3',title:'Seed',tags:tags.map(t=>t.name),developerId:'p1'});
assert.deepEqual(calls[0].filters,['developer','=', ['id','=','p1']]);
assert.equal(await findNovelByTitle('A completely different title'),null,'No unrelated seed substitution');

const seeds = [{id:'v10',title:'Beloved story',tags:['Time Travel','Psychological Horror','Drama'],developerId:'p1'}];
const candidates = [
  {id:'v20',title:'Actually related',tags:['Time Travel','Psychological Horror'],developerId:'p2'},
  {id:'v21',title:'Broad tag only',tags:['Drama'],rating:99},
  {id:'v22',title:'Same studio only',tags:['Sports'],developerId:'p1'},
  {id:'v23',title:'One shared tag only',tags:['Time Travel'],rating:100},
  seeds[0],
];
assert.deepEqual(rankRecommendations(candidates,seeds).map(n=>n.id),['v20']);
assert.deepEqual(rankRecommendations([...candidates].reverse(),seeds),rankRecommendations(candidates,seeds),'Not random or popularity-dependent');
assert.match(rankRecommendations(candidates,seeds)[0].recommendationReason,/Beloved story.*time travel/);
assert.deepEqual(rankRecommendations(candidates,[]),[],'No beloved means no made-up recommendations');
globalThis.fetch=async()=>{throw new Error('offline');};
await assert.rejects(similarNovels({id:'v3',tags:['Time Travel'],tagIds:['g1']}),/offline/);
console.log('Original cover artwork, fail-closed moderation, seed resolution, multi-tag relevance and reasons passed');

const {spawnSync}=await import('node:child_process');
const legacy=spawnSync(process.execPath,['--input-type=module','-e',`
  void globalThis.Request;
  globalThis.fetch=async()=>({ok:true});
  delete globalThis.AbortController; delete globalThis.AbortSignal;
  await import('./src/vndb.js');
  const controller=new AbortController(); controller.abort();
  if(!controller.signal.aborted)process.exit(1);
`],{cwd:process.cwd(),encoding:'utf8'});
assert.equal(legacy.status,0,legacy.stderr);
console.log('Missing native AbortController compatibility passed');

// Adult editions can contribute non-erotic preference metadata without leaking their
// cover, screenshots or erotic tags into the rendered recommendation seed.
const {resolveRecommendationSeed}=await import('../src/vndb.js');
globalThis.fetch=async()=>({ok:true,json:async()=>({results:[record('v89',{
  image:art({sexual:2}),screenshots:[art({sexual:2})],
  tags:[...tags,tag('g99','Nukige',{category:'ero'})],
})]})});
const seedOnly=await resolveRecommendationSeed('v89');
assert.deepEqual(seedOnly.tags,['Time Travel','Psychological Horror']);
assert.equal('cover' in seedOnly,false);
assert.equal('screens' in seedOnly,false);
assert.equal(isPresentable(record('v89',{tags:[]})),false,'Untagged titles are unverified, not automatically safe');
console.log('Preference-only seed metadata cannot expose blocked art or erotic tags');

// Presentation regressions: archive availability must not remove local artwork,
// and the circle SVGs must have explicit bounds instead of intrinsic SVG sizing.
const {readFileSync,existsSync}=await import('node:fs');
const {VISUAL_NOVELS}=await import('../src/visual-novels.js');
for(const novel of VISUAL_NOVELS){
  assert.match(novel.cover,/^\/vn-.*-2k\.jpg$/);
  assert.ok(existsSync(new URL(`../public${novel.cover}`,import.meta.url)),novel.cover);
}
const css=readFileSync(new URL('../src/visual-novels.css',import.meta.url),'utf8');
assert.match(css,/\.vn-pencil \{ width: calc\(100% \+ 46px\); height: calc\(100% \+ 52px\);/);
assert.match(css,/\.tp-ring \{ width: calc\(100% \+ 24px\); height: calc\(100% \+ 28px\);/);
assert.ok(!css.includes('aspect-ratio: 1.65'));
assert.ok(!css.includes('Landscape artwork unavailable'));
assert.match(css,/\.vn-room \.vn-rotate \{ display: flex; z-index: 200;/);
console.log('Six bundled original covers, portrait layout, rotation gate and bounded pencil outlines passed');

// Item-to-item reader evidence is useful even without two identical story tags;
// stale evidence from a different beloved profile must never steer this profile.
const readerCandidate={id:'v901',title:'Reader match',tags:[],recommendationSignals:[
  {source:'vnclub',seedId:'v10',type:'readers',rank:0},
]};
assert.deepEqual(rankRecommendations([readerCandidate],seeds).map(n=>n.id),['v901']);
assert.match(rankRecommendations([readerCandidate],seeds)[0].recommendationReason,/Readers who liked Beloved story.*VNClub/);
assert.deepEqual(rankRecommendations([readerCandidate],[{id:'v11',title:'Different favourite',tags:[]}]),[]);
console.log('VNClub collaborative evidence is retained only for matching beloved seeds');
