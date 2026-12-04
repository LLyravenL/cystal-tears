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
// Search, discovery and ID fetches must retain the curated walkthrough mappings.
const {VISUAL_NOVELS: curated, EXTRA_WALKTHROUGHS: extras}=await import('../src/visual-novels.js');
for (const entry of [...curated,...extras]) {
  for (const title of [entry.title,entry.archiveTitle,...(entry.aliases || [])].filter(Boolean)) {
    const result=normalise(record(entry.vndbId || 'v990',{title}));
    assert.equal(result.firstVideoId,entry.firstVideoId || null,title);
    assert.equal(result.playlistId,entry.playlistId || null,title);
  }
}
assert.equal(normalise(record('v991',{title:'AIR sequel'})).firstVideoId,null,'No substring matching');
assert.equal(normalise(record('v10',{title:'An alternate localized title'})).firstVideoId,'DejEb0dVYkE','VNDB v10 maps regardless of localized name');
assert.equal(normalise(record('v70',{title:'narcissu -SIDE 2nd-'})).firstVideoId,null,'The prequel does not inherit the first game video');
assert.equal(normalise(record('v70',{title:'narcissu'})).firstVideoId,null,'A conflicting VNDB ID cannot take v10’s video by name');
assert.equal(normalise(record('v992',{title:'Localized title',titles:[{title:'CLANNAD'}]})).playlistId,curated[1].playlistId);

assert.ok(normalise(record('v3', {image:art({dims:[900,900]})})).cover, 'Keep original cover art rather than requiring landscape dimensions');
for (const bad of [
  record('v2',{tags:undefined}),
  record('v2',{tags:[{id:'g1',name:'Unrated metadata',rating:2}]}),
  record('v2',{tags:[tag('g3','Nukige')]}),
]) assert.equal(isPresentable(bad),false,JSON.stringify(bad));
assert.equal(isPresentable(record('v3',{image:art({sexual:1}),tags:[tag('g3','Ecchi',{category:'ero'})]})),true,'Mild suggestive content remains allowed');
assert.deepEqual(normalise(record('v3',{screenshots:[art({sexual:2,dims:[1280,720]})]})).screens,[]);
const calls = [];
globalThis.fetch = async (_url, options) => {
  const body = JSON.parse(options.body); calls.push(body);
  assert.ok(!JSON.stringify(body).includes('content_rating'), 'Kana has no such field/filter');
  const own = body.filters[0] === 'id' && body.filters[1] === '=';
  return {ok:true,json:async()=>({results:own ? [record(body.filters[2])] : [safe, record('v2',{tags:[...tags,tag('g99','Nukige')]})]})};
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
assert.equal(calls.length,1,'Previously fetched tag pools are shared with thin-metadata discovery');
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
await assert.rejects(similarNovels({id:'v3',tags:['Time Travel'],tagIds:['g999999']}),/offline/);
const mature=record('v3',{title:'Saya no Uta',tags:[...tags,tag('g3','Sexual Intercourse',{category:'ero'}),tag('g4','Full Nudity')],image:art({sexual:2})});
assert.equal(isPresentable(mature),true,'Story-led mature horror must remain in the catalogue');
assert.equal(normalise(mature).cover,null,'Explicit art is hidden, not the mature story itself');
for(const image of [art({sexual:1.5}),art({sexual:undefined}),art({violence:undefined})])
  assert.equal(normalise(record('v3',{image})).cover,null,'Unrated or explicit art never renders');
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
const {VISUAL_NOVELS,EXTRA_WALKTHROUGHS,walkthroughEmbed}=await import('../src/visual-novels.js');
assert.equal(VISUAL_NOVELS.find(n=>n.id==='corpse-party').year,2010);
assert.equal(VISUAL_NOVELS[3].id,'hourglass-of-summer');
assert.equal(EXTRA_WALKTHROUGHS[0].playlistId,'PLDhu-FAjc0t437h9yLFZMXP4Dvt5TcRjm');
assert.match(walkthroughEmbed(VISUAL_NOVELS[1]),/embed\/9OU4UhuNUA8\?[^ ]*list=PL7xO0C2OoVxsQ7VjJirfmsAWBXkYfwoNh/);
assert.match(walkthroughEmbed(VISUAL_NOVELS[0]),/embed\/elVGVEHlB44/);
for(const novel of VISUAL_NOVELS){
  assert.match(novel.cover,/^\/vn-(?:.*-2k\.jpg|hourglass\.jpg)$/);
  assert.ok(existsSync(new URL(`../public${novel.cover}`,import.meta.url)),novel.cover);
}
const css=readFileSync(new URL('../src/visual-novels.css',import.meta.url),'utf8');
assert.match(css,/\.tp-player-narcissu \.tp-watch-head \{[\s\S]*?linear-gradient\([^;]+var\(--narcissu-art, none\)/, 'Narcissu header has a faded echo of its cover');
assert.match(css,/\.vn-pencil \{ width: calc\(100% \+ 46px\); height: calc\(100% \+ 52px\);/);
assert.match(css,/\.tp-ring \{ width: calc\(100% \+ 24px\); height: calc\(100% \+ 28px\);/);
assert.match(css,/animation: tp-ring-draw/);
assert.match(css,/@keyframes tp-ring-draw/);
assert.match(css,/\.tp-ring path \{ animation: none; stroke-dashoffset: 0; \}/,'Reduced motion shows the completed arc');
assert.match(css,/\.tp-ring \{ top: -22px; left: -20px; width: calc\(100% \+ 40px\); height: calc\(100% \+ 44px\);/);
assert.ok(!css.includes('.tp-ring ellipse'),'No stale ellipse-only animation rules');
assert.ok(!css.includes('aspect-ratio: 1.65'));
assert.ok(!css.includes('Landscape artwork unavailable'));
assert.match(css,/\.vn-room \.vn-rotate \{ display: flex; z-index: 200;/);
console.log('Six bundled portrait covers, portrait layout, rotation gate and bounded pencil outlines passed');

// Preserve legacy keys and the full saved count, even before snapshots exist.
const memory=new Map();
const originalWindow=globalThis.window;
globalThis.window={localStorage:{getItem:key=>memory.get(key)||null,setItem:(key,value)=>memory.set(key,value)}};
const {readBeloved, unavailableBeloved, rememberBelovedNovel, readBelovedNovel, toggleBeloved, keyOf}=await import('../src/vn-shelf.js');
try {
  memory.set('ct-vn-beloved',JSON.stringify(['v10','v11','v12','v13','v14','v15','v16']));
  assert.equal(readBeloved().length,7);
  assert.equal(readBeloved().map(unavailableBeloved).length,7,'An archive outage cannot turn seven saved keys into an empty shelf');
  assert.ok(readBeloved().map(unavailableBeloved).every(n=>n._unavailable));
  const saved={id:'v10',source:'vndb',title:'Remembered story',cover:null,tags:['Mystery']};
  rememberBelovedNovel(saved);
  assert.equal(unavailableBeloved('v10').title,'Remembered story');
  assert.equal(unavailableBeloved('v10')._stale,true);
  memory.set('ct-vn-beloved',JSON.stringify(['Old title key']));
  rememberBelovedNovel({...saved,_savedKey:'Old title key'});
  assert.equal(keyOf(readBelovedNovel('Old title key')),'Old title key','Legacy title-key favourites retain their identity after VNDB hydration');
  assert.deepEqual(toggleBeloved('Old title key'),[]);
} finally { if(originalWindow===undefined) delete globalThis.window; else globalThis.window=originalWindow; }
const broad={id:'v30',title:'Kitchen sink',tags:['Time Travel','Psychological Horror','Sports','Politics','Mecha','Cooking']};
const focused={id:'v31',title:'Focused match',tags:['Time Travel','Psychological Horror']};
assert.equal(rankRecommendations([broad,focused],seeds)[0].id,'v31','Weighted overlap rewards actual profile fit, not raw tag count');
console.log('Seven-entry offline Beloved, legacy snapshot identity and weighted relevance passed');

// Parallel loading preserves input ordering and respects its concurrency cap.
const {mapConcurrent}=await import('../src/vn-loading.js');
let activeTasks=0,maxTasks=0;
const parallel=await mapConcurrent([3,1,2,4],2,async n=>{
  activeTasks++; maxTasks=Math.max(maxTasks,activeTasks);
  await new Promise(resolve=>setTimeout(resolve,n*2)); activeTasks--; return n*10;
});
assert.deepEqual(parallel,[30,10,20,40]);
assert.equal(maxTasks,2);
console.log('Bounded shelf concurrency and stable result ordering passed');


assert.match(css,/\.tp \.tp-drawer, \.tp\.is-pocket \.tp-drawer \{[^}]*translateX/s,'All devices slide notes from the right');
assert.doesNotMatch(css,/\.tp\.has-similar \.tp-stage/, 'No drawer-driven stage shift');
assert.match(css,/\.vn-own-copy \{ bottom: 5px; font-size: 8px;/,'Compact mobile link sizing retained');

const {VN_SOUNDTRACK_REFERENCES,soundtrackFor}=await import('../src/visual-novels.js');
assert.equal(Object.keys(VN_SOUNDTRACK_REFERENCES).length,8);
assert.equal(VN_SOUNDTRACK_REFERENCES.narcissu,'https://youtu.be/zaRRIhLAcy4');
assert.equal(soundtrackFor({id:'v10',title:'narcissu',source:'vndb'}),'https://youtu.be/zaRRIhLAcy4');
assert.equal(soundtrackFor({id:'v70',title:'narcissu -SIDE 2nd-',source:'vndb'}),null,'The soundtrack is not applied to a different VNDB work');
for (const entry of [...curated,...extras]) assert.ok(soundtrackFor(entry),`${entry.title} has its own soundtrack`);
assert.equal(VN_SOUNDTRACK_REFERENCES.air,'https://youtu.be/X9diLclWJVg');
assert.equal(VN_SOUNDTRACK_REFERENCES.kanon,'https://youtu.be/HrD-Ue318v0');
assert.equal(VN_SOUNDTRACK_REFERENCES['little-busters'],'https://youtu.be/UppbLQI562s');
assert.equal(VN_SOUNDTRACK_REFERENCES.clannad,'https://youtu.be/uSp52w0y3Xg');
assert.equal(VN_SOUNDTRACK_REFERENCES['hourglass-of-summer'],'https://youtu.be/OBmgdSLI0JY');
assert.equal(soundtrackFor(curated.find(n=>n.id==='hourglass-of-summer')), VN_SOUNDTRACK_REFERENCES['hourglass-of-summer'], 'Hourglass uses the original YouTube soundtrack');
assert.equal(VN_SOUNDTRACK_REFERENCES.higurashi,'https://youtu.be/xtVg3QlNZuE');
assert.equal(VN_SOUNDTRACK_REFERENCES['corpse-party'],'https://youtu.be/XOzJ56yihVQ');

const {excludeNovels} = await import('../src/vn-recommendations.js');
const savedAliases = [{id:'legacy-key',vndbId:'v700',title:'Original Name',alttitle:'別の名前',aliases:['Localized Name']}];
assert.deepEqual(excludeNovels([
  {id:'v700',title:'Different Translation'},
  {id:'v701',title:'Localized Name'},
  {id:'v702',title:'別の名前'},
  {id:'v703',title:'Unrelated'},
], savedAliases).map(n=>n.id), ['v703'], 'Beloved exclusion uses canonical IDs and alternate titles');
const recurring = {id:'v900',title:'Recurring themes',tags:['Time Travel','Mystery','Psychological Horror']};
const tasteSeeds = [
  {id:'v901',title:'First love',tags:['Time Travel','Mystery']},
  {id:'v902',title:'Second love',tags:['Time Travel','Psychological Horror']},
];
assert.match(rankRecommendations([recurring],tasteSeeds)[0].recommendationReason,/First love.*Second love|Second love.*First love/, 'Whole-collection matches explain more than one beloved');
assert.deepEqual(rankRecommendations([recurring],tasteSeeds,{excluded:[{vndbId:'v900'}]}),[], 'Explicit Beloved exclusion also applies during ranking');
assert.match(css,/\.tp-title-name[\s\S]*clip-path/,'Logo keeps accessible heading text');
assert.match(readFileSync(new URL('../src/NovelTitle.jsx',import.meta.url),'utf8'),/className="tp-underline"/,'Original red underline is retained with wordmarks');
console.log('Beloved identity exclusion, collection-wide affinity and logo underline checks passed');

const {walkthroughDuration} = await import('../src/visual-novels.js');
assert.equal(walkthroughDuration(curated.find(n => n.id === 'hourglass-of-summer')), 81633, 'Seven parts total 22:40:33');
assert.equal(walkthroughDuration(extras.find(n => n.id === 'narcissu')), 11327, 'Verified Narcissu video is 3:08:47');
assert.equal(walkthroughDuration(curated.find(n => n.id === 'corpse-party')), 37299, 'Verified Corpse Party video is 10:21:39');
assert.equal(walkthroughDuration(curated.find(n => n.id === 'clannad')), null, 'Unknown playlists remain unknown');
assert.equal(walkthroughDuration({walkthroughParts:[{duration:'1:00:00'},{}]}), null, 'Never show a partial playlist total');
assert.equal(walkthroughDuration({walkthroughParts:[{duration:'1:99:00'}]}), null);
console.log('Verified walkthrough durations and complete playlist summation passed');
