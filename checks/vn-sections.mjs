// Component regressions with a schema-strict, offline Kana fixture. Layout still needs
// a real-device check: jsdom intentionally does not measure boxes or emulate Android.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { existsSync } from 'node:fs';
import { CLANNAD_ROUTES, CLANNAD_TOMOYO_PARTS, clannadRouteSeconds, clannadCollectionSeconds } from '../src/clannad-routes.js';
import { LITTLE_BUSTERS_ROUTES, LITTLE_BUSTERS_TOTAL_SECONDS } from '../src/little-busters-walkthrough.js';
import { KANON_ROUTES, KANON_TOTAL_SECONDS } from '../src/kanon-walkthrough.js';
import { VISUAL_NOVELS } from '../src/visual-novels.js';
for (const novel of VISUAL_NOVELS) {
  assert.ok(novel.logo && existsSync(`public${novel.logo}`), `${novel.title} has local wordmark artwork`);
}

const dom = new JSDOM('<div id="root"></div>', { url: 'https://example.test/' });
for (const name of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'localStorage', 'history']) globalThis[name] = dom.window[name];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
// jsdom does not implement media playback; title audio is exercised separately.
const audioInstances=[];
globalThis.Audio = class extends dom.window.EventTarget { constructor(src) { super(); this.src=src; this.volume=1; audioInstances.push(this); } play() { return Promise.resolve(); } pause() {} load() {} removeAttribute() {} };
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const phoneListeners = new Set();
const phoneMedia = { matches:false, addEventListener:(_event,fn)=>phoneListeners.add(fn), removeEventListener:(_event,fn)=>phoneListeners.delete(fn) };
window.matchMedia = () => phoneMedia;
const setPhone = value => { phoneMedia.matches=value; for(const listener of phoneListeners) listener(); };

const runtimeErrors = [];
window.addEventListener('error', (event) => { runtimeErrors.push(event.message); event.preventDefault(); });
window.history.replaceState({ vn: 'sheet', ctNav: { view: 'visual-novels' } }, '');
window.localStorage.setItem('ct-vn-beloved', JSON.stringify(Array.from({length: 8}, (_, i) => `v${10 + i}`)));
const fullSynopsis = 'A story. '.repeat(80).trim();
const record = (id, extra = {}) => ({ id, title: `Novel ${id}`, description: fullSynopsis,
  image: { url: 'https://t.vndb.org/cv/1.jpg', sexual: 0, violence: 0, dims: [600,900] },
  tags: [{id:'g1', name:'Time Travel', rating:2.5, category:'cont'}, {id:'g2', name:'Psychological Horror', rating:2.5, category:'cont'}],
  developers: [{id:'p1', name:'Studio'}], ...extra,
});
let archiveOffline = false;
let holdProfile = false, releaseProfile;
const profileRequests = [];
let clearedRequests = 0;
globalThis.fetch = async (url, options) => {
  if ((String(url).includes('/vndb/vn') || String(url).includes('/kana/vn'))) {
    if (archiveOffline) throw new Error('archive offline');
    const body = JSON.parse(options.body);
    if (holdProfile && body.fields.startsWith('id,title,alttitle,titles.title,tags.id')) profileRequests.push(body.filters[2]);
    if (holdProfile && body.filters[0] === 'id' && body.filters[2] === 'v17') {
      await new Promise(resolve => { releaseProfile = resolve; });
    }
    assert.ok(!JSON.stringify(body).includes('content_rating'));
    if (body.fields.includes('relations.relation')) {
      const id = body.filters[2];
      const relations = id === 'v50' ? [{id:'v51', relation:'seq', relation_official:true}] : id === 'v51' ? [{id:'v50', relation:'preq', relation_official:true}] : [];
      return {ok:true,json:async()=>({results:[record(id,{relations})]})};
    }
    if (body.fields.startsWith('id,screenshots.')) return {ok:true,json:async()=>({results:[{id:body.filters[2],screenshots:[
      ...[1,2,3].map(i=>({url:`https://t.vndb.org/sf/${i}.jpg`,dims:[1280,720],sexual:0,violence:0})),
      {url:'https://t.vndb.org/sf/unsafe.jpg',dims:[1280,720],sexual:2,violence:0},
    ]}]})};
    return { ok: true, json: async () => ({ results: body.filters[0] === 'id' && body.filters[1] === '='
      ? [record(body.filters[2])] : body.filters[0] === 'search' ? [record('v500', {title: body.filters[2]})] : Array.from({length: 12}, (_, i) => record(`v${50+i}`)) }) };
  }
  if (String(url).endsWith('/request-1/done')) { clearedRequests++; return {ok:true,json:async()=>({})}; }
  return { ok: true, json: async () => ({ owner:true, requests:clearedRequests ? [] : [{id:'request-1',vndbId:'v901',title:'Queued story'}], mine:[], count:clearedRequests ? 0 : 1 }) };
};
for (const route of CLANNAD_ROUTES) {
  const parts = route.id === 'tomoyo' ? CLANNAD_TOMOYO_PARTS : Array.from({length:route.count},(_,i)=>({videoId:i===0?route.firstVideoId:`C${String(CLANNAD_ROUTES.indexOf(route)).padStart(2,'0')}${String(i).padStart(8,'0')}`,title:`${route.title} · ${i+1}`,duration:'0:20:00'}));
  window.localStorage.setItem(`ct-clannad-${route.id}-v1`,JSON.stringify({at:Date.now(),data:{playlistId:route.playlistId,count:parts.length,parts,seconds:clannadRouteSeconds(parts)}}));
}
const { outputFiles } = await build({
  stdin: { contents: `import React, {act} from 'react';
    import {createRoot} from 'react-dom/client';
    import VisualNovels from './src/VisualNovels.jsx';
    import NovelTitle from './src/NovelTitle.jsx';
    import {searchNovels} from './src/vndb.js';
    export async function mountArchive(title) {
      const [novel]=await searchNovels(title);
      root.render(React.createElement(NovelTitle,{novel,onBack(){}}));
    }
    export function mountNarcissu() { root.render(React.createElement(NovelTitle,{novel:{id:'v10',source:'vndb',title:'narcissu',description:'A quiet journey.',cover:'/api/vndb/img?u=cover'},onBack(){}})); }
    export {act};
    export const root = createRoot(document.getElementById('root'));
    export function mount() { root.render(React.createElement(VisualNovels, {onClose(){window.__homeClicks=(window.__homeClicks||0)+1;}})); }`,
    resolveDir: process.cwd(), loader: 'jsx' },
  bundle: true, write: false, format: 'esm', platform: 'browser',
  define: { 'process.env.NODE_ENV': '"development"', 'import.meta.env': '{}' },
  loader: { '.css': 'empty' },
});
const { act, mount, mountArchive, mountNarcissu, root } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
const flush = () => new Promise(resolve => setTimeout(resolve, 20));
const button = text => [...document.querySelectorAll('button')].find(el => el.textContent.trim() === text);
const click = async el => { assert.ok(el, 'Button exists'); await act(async () => { el.click(); await flush(); }); };
try {
  await act(async () => { mount(); await flush(); });
  assert.equal(document.querySelector('.vn-lens i').textContent, '8');
  assert.equal(document.querySelector('.vn-lede .vn-tag').textContent.trim(), 'Story gallery');
  assert.equal(document.querySelector('.vn-lede-note').textContent.trim(), 'A quiet place for stories.');
  assert.equal(document.querySelectorAll('[aria-label="Back to Crystal Tears"]').length,1);
  assert.ok(document.querySelector('button.vn-brand'), 'Site icon, not a separate cross, is the home button');
  await click(document.querySelector('button.vn-brand'));
  assert.equal(window.__homeClicks,1,'The site icon invokes navigation to the main site');

  assert.equal(document.querySelector('.vn-own-copy').href,'https://noberu.kitaaura.com/');
  assert.match(document.querySelector('.vn-own-copy').textContent,/Have a visual novel of your own/);
  assert.ok(!/noberu|↗/i.test(document.querySelector('.vn-own-copy').textContent),'Destination brand and arrow are not shown');
  await click(document.querySelector('.vn-queue'));
  await click(document.querySelector('.vn-request-open'));
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,750));});
  assert.equal(document.querySelector('.tp-title > span').textContent,'Queued story');
  assert.match(document.querySelector('.tp-eyebrow').textContent,/v901/,'Queue opens the requested catalogue ID');
  assert.match(document.querySelector('.tp-request').textContent, /Requested/, 'the gallery passes queue status to the opened title');
  assert(document.querySelector('.tp-request').disabled, 'an existing request cannot be submitted again');
  await click(document.querySelector('[aria-label="Back to the story gallery"]'));
  await act(flush);
  await click(document.querySelector('.vn-queue'));
  await click(document.querySelector('[aria-label="Clear Queued story"]'));
  assert.equal(clearedRequests,1,'Owner clear remains a separate action');
  assert.equal(document.querySelector('.tp'),null,'Clearing does not navigate');
  await click(document.querySelector('.vn-queue'));
  const covers = [...document.querySelectorAll('.vn-print-img')];
  assert.equal(covers.length, 6);
  for (const cover of covers) assert.match(cover.getAttribute('src'), /^\/api\/vndb\/img\?u=/, 'Home prefers the same moderated VNDB art as search');
  assert.equal(document.querySelector('.tp-wordmark'), null, 'Gallery stays text-only');
  const historyBeforeSelect = history.length;
  await click(document.querySelectorAll('.vn-print')[0]);
  assert.equal(document.querySelector('.vn-pull-art'), null, 'Even the initially highlighted print needs a selection tap');
  await act(async () => { document.querySelectorAll('.vn-print')[3].focus(); await flush(); });
  assert.equal(document.querySelectorAll('.vn-print.is-selected').length, 0, 'Focus previews but does not arm a second activation');
  await click(document.querySelectorAll('.vn-print')[3]);
  assert.equal(document.querySelector('.vn-pull-art'), null, 'First tap selects instead of navigating');
  assert.equal(history.length, historyBeforeSelect, 'Selection does not add a history entry');
  assert.equal(document.querySelectorAll('.vn-print.is-selected').length, 1, 'Only one print is circled');
  assert.equal(document.querySelectorAll('.vn-print')[3].getAttribute('aria-pressed'), 'true');
  const assertGallerySelection = index => {
    const prints = [...document.querySelectorAll('.vn-print')];
    assert.equal(document.querySelectorAll('.vn-print.is-selected').length, 1, 'Exactly one pencil ring follows navigation');
    assert.ok(prints[index].classList.contains('is-selected'));
    assert.ok(prints[index].classList.contains('is-hot'));
    assert.equal(prints[index].getAttribute('aria-pressed'), 'true');
    assert.equal(document.querySelector('.vn-lede-num').textContent, String(index + 1).padStart(2, '0'));
    assert.equal(document.querySelector('.vn-pull-art'), null, 'Arrow selection never opens a title');
  };
  for (const index of [4, 5, 0]) {
    await click(document.querySelector('[aria-label="Next novel"]'));
    assertGallerySelection(index);
  }
  for (const index of [5, 4, 3]) {
    await click(document.querySelector('[aria-label="Previous novel"]'));
    assertGallerySelection(index);
  }
  await act(async () => { window.dispatchEvent(new window.KeyboardEvent('keydown', {key:'ArrowRight'})); await flush(); });
  assertGallerySelection(4);
  await act(async () => { window.dispatchEvent(new window.KeyboardEvent('keydown', {key:'ArrowLeft'})); await flush(); });
  assertGallerySelection(3);
  assert.equal(history.length, historyBeforeSelect, 'Cycling selection adds no history entries');
  await click(document.querySelectorAll('.vn-print')[3]);
  assert.match(document.querySelector('.vn-pull-art').getAttribute('src'),/cv%2F1/,'Opening uses the selected cover, never a screenshot');
  assert.ok(document.querySelector('.tp.is-entering'),'Title and automatic OST mount during the cover transition');
  assert.equal(document.querySelector('.tp-wordmark').getAttribute('src'), '/vn/logos/hourglass-of-summer.webp');
  assert.equal(document.querySelector('h1 .tp-title-name').textContent, 'Hourglass of Summer', 'Wordmark keeps a real accessible heading');
  await act(async () => { document.querySelector('.tp-wordmark').dispatchEvent(new window.Event('error')); await flush(); });
  assert.equal(document.querySelector('.tp-wordmark'), null, 'Broken wordmark falls back to text');
  assert.equal(document.querySelector('h1.tp-title').classList.contains('has-wordmark'), false, 'Fallback text is visible');
  assert.equal(document.querySelector('.tp.is-entering').getAttribute('aria-hidden'),'true');
  assert.ok(document.querySelector('[data-vn-soundtrack="OBmgdSLI0JY"] iframe'), 'Hourglass title adopts its original YouTube soundtrack');
  assert.ok(!audioInstances.some(audio=>String(audio.src).includes('vgmtreasurechest')), 'Hourglass no longer uses the external MP3 album');
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 750)); });
  assert.match(document.querySelector('.tp-card-text').textContent, /A story/, 'Curated synopsis uses story-only details');
  await act(flush);
  assert.equal(document.querySelectorAll('.tp-scene').length,3,'Three safe additional photos appear beside the cover');
  assert.match(document.querySelector('.tp-print-img').getAttribute('src'),/vndb\/img/,'Title and home share the archive cover');
  assert.ok(document.querySelector('.tp-card-text').textContent.length<=181,'Synopsis stays short until opened');
  assert.equal(document.querySelector('.tp-facts > div:nth-child(2) strong').textContent,'≈23 hours','Show all seven parts total before starting playback');
  assert.equal(document.querySelector('.tp-ring path').getAttribute('pathLength'),'1000','Pencil draw animation is normalized on the explicit arc');
  assert.equal(document.querySelector('.tp-ring path').getAttribute('d'),'M80.21 115.03 A47 64 0 1 1 97 66','The longer arc retains an open gap');

  await click(document.querySelector('.tp-synopsis-open'));
  assert.equal(document.querySelector('#vn-synopsis-drawer').getAttribute('aria-hidden'), 'false');
  assert.equal(document.querySelector('#vn-similar-drawer').getAttribute('aria-hidden'), 'true');
  assert.equal(document.querySelector('.tp-full-synopsis').textContent, fullSynopsis, 'Drawer contains the full synopsis, not the 330-character preview');
  assert.ok(document.querySelector('.tp.has-notes'), 'Synopsis overlays the unchanged story');
  await click(document.querySelector('.tp-title'));
  assert.equal(document.querySelector('#vn-synopsis-drawer').getAttribute('aria-hidden'), 'true', 'Clicking outside the drawer restores the title');
  await click(document.querySelector('.tp-synopsis-open'));
  await act(async () => { window.dispatchEvent(new window.KeyboardEvent('keydown', {key:'Escape'})); await flush(); });
  assert.equal(document.querySelector('#vn-synopsis-drawer').getAttribute('aria-hidden'), 'true');
  assert.ok(document.querySelector('.tp'), 'Escape closes synopsis without leaving the title');

  assert.equal(document.querySelector('.tp-soundtrack'),null,'No visible soundtrack player');
  assert.equal(button('Listen to soundtrack'),undefined,'No YouTube soundtrack control');
  await click(document.querySelector('.tp-go'));
  assert.ok(document.querySelector('.tp-watch-head'), 'GO opens the matching screening page');
  assert.ok(document.querySelector('.tp-player-summer'), 'Hourglass receives its scoped summer-blue theme');
  assert.equal(document.querySelector('.tp-cicada-emblem'),null,'Cicada is exclusive to Higurashi');
  assert.equal(document.querySelectorAll('.tp-player-wrap a').length, 0, 'Player controls never redirect to the creator playlist');
  assert.equal((document.querySelector('.tp-player-wrap').textContent.match(/Alice eyes/gi) || []).length, 0, 'Creator attribution stays inside the YouTube embed, not the surrounding UI');
  assert.equal(document.querySelector('.tp-themed-wordmark').alt, 'Hourglass of Summer');
  assert.equal(document.querySelector('.tp-themed-wordmark').getAttribute('src'), '/vn/logos/hourglass-of-summer.webp', 'Use original artwork, not a generated reinterpretation');
  assert.match(document.querySelector('.tp-player-frame iframe').src, /sa-bNRlXH1M/);
  assert.equal(document.querySelector('.tp-watch-notebook'),null,'Player has no bulky story sidebar');
  assert.ok(document.querySelector('.tp-watch-tools'),'Useful controls stay in a compact row');
  assert.equal(document.querySelector('.tp-player-wrap .lucide-heart'),null,'No Beloved icon in the player');
  assert.equal(document.querySelector('.tp-player-bar'),null,'No redundant timer or close bar');
  assert.equal(document.querySelector('.tp-watch-place').textContent,'','Reserve feedback space without showing placeholder text');
  await act(async () => {
    window.dispatchEvent(new window.MessageEvent('message', {
      origin:'https://www.youtube-nocookie.com',
      source:document.querySelector('.tp-player-frame iframe').contentWindow,
      data:JSON.stringify({info:{currentTime:125,duration:7200}}),
    })); await flush();
  });
  await click(button('Save my place'));
  assert.equal(JSON.parse(localStorage.getItem('ct-vn-place:Hourglass of Summer')).seconds,125);
  await click(button('Resume saved place'));
  assert.match(document.querySelector('.tp-watch-place').textContent,/Returned/);
  const parts = VISUAL_NOVELS.find(n => n.id === 'hourglass-of-summer').walkthroughParts;
  assert.equal(parts.length, 7);
  assert.equal(new Set(parts.map(p => p.videoId)).size, 7);
  assert.equal(document.querySelectorAll('.tp-watch-parts button').length, 7);
  for (let i = 0; i < parts.length; i++) {
    const oldFrame = document.querySelector('.tp-player-frame iframe');
    await click(document.querySelectorAll('.tp-watch-parts button')[i]);
    assert.match(document.querySelector('.tp-player-frame iframe').src, new RegExp(parts[i].videoId));
    assert.equal(document.querySelector('.tp-player-frame iframe').title, parts[i].title);
    assert.equal(document.querySelectorAll('.tp-watch-parts [aria-current="true"]').length, 1);
    assert.equal(document.querySelectorAll('.tp-watch-parts button')[i].getAttribute('aria-current'), 'true');
    assert.match(document.querySelector('.tp-summer-caption').textContent, new RegExp(`Part 0${i + 1}`), 'Part caption follows the selected part');
    if (i > 0) {
      await act(async () => {
        window.dispatchEvent(new window.MessageEvent('message', {origin:'https://www.youtube-nocookie.com', source:oldFrame.contentWindow, data:JSON.stringify({info:{currentTime:999}})}));
        await flush();
      });
      await click(button('Save my place'));
      assert.match(document.querySelector('.tp-watch-place').textContent, /Start the video/, 'Switch resets time and rejects stale iframe messages');
    }
  }
  await act(async () => {
    window.dispatchEvent(new window.MessageEvent('message', {origin:'https://www.youtube-nocookie.com', source:document.querySelector('.tp-player-frame iframe').contentWindow, data:JSON.stringify({info:{currentTime:67}})}));
    await flush();
  });
  await click(button('Save my place'));
  assert.equal(JSON.parse(localStorage.getItem('ct-vn-place:Hourglass of Summer:tNkM1sQh9RE')).seconds, 67);
  await click(document.querySelectorAll('.tp-watch-parts button')[0]);
  await click(button('Resume saved place'));
  assert.match(document.querySelector('.tp-watch-place').textContent, /Returned/);
  assert.equal(JSON.parse(localStorage.getItem('ct-vn-place:Hourglass of Summer')).seconds,125, 'Other parts do not overwrite the original bookmark');
  assert.equal(JSON.parse(localStorage.getItem('ct-vn-place:Hourglass of Summer:latest')).videoId,parts[6].videoId);
  assert.match(document.querySelector('.tp-player-frame iframe').src,new RegExp(parts[6].videoId),'Resume automatically returns to the saved part');
  assert.equal(new URL(document.querySelector('.tp-player-frame iframe').src).searchParams.get('start'),'67','Saved time is in the embed URL, not a command lost before ready');
  assert.equal(document.querySelectorAll('.tp-watch-parts button')[6].getAttribute('aria-current'),'true','List selection follows Resume');
  assert.equal(document.querySelectorAll('.tp-watch-parts li.is-completed').length,0,'Selecting or resuming is not completion');
  await act(async () => {
    window.dispatchEvent(new window.MessageEvent('message',{origin:'https://www.youtube-nocookie.com',source:document.querySelector('.tp-player-frame iframe').contentWindow,data:JSON.stringify({info:{currentTime:96,duration:100}})}));
    await flush();
  });
  assert.ok(document.querySelectorAll('.tp-watch-parts li')[6].classList.contains('is-completed'),'Near-end playback marks the matching part');
  assert.match(document.querySelectorAll('.tp-watch-parts li')[6].textContent,/Completed/);
  assert.ok(document.querySelector('.tp-completed-label .lucide-hourglass'),'Summer uses its hourglass completion motif');
  assert.equal(JSON.parse(localStorage.getItem('ct-vn-place:Hourglass of Summer:completed'))[0],parts[6].videoId);
  await click(document.querySelector('[aria-label="Mark as unwatched"]'));
  assert.equal(document.querySelectorAll('.tp-watch-parts li.is-completed').length,0,'Mistaken completion can be undone');
  await click(document.querySelector('[aria-label="Mark as completed"]'));

  await click(document.querySelectorAll('.tp-watch-parts button')[1]);
  assert.equal(new URL(document.querySelector('.tp-player-frame iframe').src).searchParams.has('start'),false,'Manual part changes must not carry the saved offset');
  await click(button('Resume saved place'));
  assert.match(document.querySelector('.tp-player-frame iframe').src,new RegExp(parts[6].videoId));

  await click(document.querySelector('[aria-label="Back to title"]'));
  assert.equal(document.querySelector('.tp-facts > div:nth-child(2) strong').textContent,'≈23 hours','A single part duration must not replace the verified series total');
  assert.ok(document.querySelector('.tp-eyebrow').textContent.includes('v500'), 'Only a real VNDB-shaped ID appears, never little-busters');
  await click(document.querySelector('[aria-label="Back to the story gallery"]'));
  await act(flush);

  // Complete saved metadata is reusable; one missing profile must still finish first.
  const savedProfiles = JSON.parse(localStorage.getItem('ct-vn-beloved-details') || '{}');
  for (let i = 10; i < 17; i++) savedProfiles[`v${i}`] = {
    id: `v${i}`, source: 'vndb', title: `Novel v${i}`, developerId: 'p1',
    tags: ['Time Travel', 'Psychological Horror'], tagIds: ['g1','g2'],
    tagSignals: [{name:'Time Travel',rating:2.5},{name:'Psychological Horror',rating:2.5}],
  };
  delete savedProfiles.v17;
  localStorage.setItem('ct-vn-beloved-details', JSON.stringify(savedProfiles));
  holdProfile = true;
  await click(button('For you'));
  assert.equal(document.querySelectorAll('.vn-print').length, 0, 'No partial results before all Beloved profiles are analysed');
  assert.match(document.querySelector('.vn-empty').textContent, /Analysing/);
  assert.equal(typeof releaseProfile, 'function', 'Every saved title contributes to the profile');
  assert.deepEqual(profileRequests, ['v17'], 'Complete stored profiles avoid seven redundant metadata requests');
  await act(async () => { holdProfile = false; releaseProfile(); await flush(); await flush(); });
  assert.equal(document.querySelector('.vn-own-copy'),null,'Own-copy link is home-only');
  assert.equal(document.querySelectorAll('.vn-lens').length, 0, 'Focused section hides other sections');
  assert.equal(document.querySelector('h1').textContent, 'For you');
  assert.equal(document.querySelectorAll('.vn-print').length, 6);
  assert.match(document.querySelector('.vn-affinity').textContent, /Because you love Novel v/);
  await click(document.querySelector('[aria-label="Next page"]'));
  assert.match(document.querySelector('.vn-pagination').textContent, /2\s*\/\s*2/);
  assert.ok(document.querySelector('.vn-lede .vn-pagination'),'Pagination lives outside the artwork area');
  await click(button('All sections'));
  await act(flush);
  await click(button('Beloved8'));
  assert.equal(document.querySelectorAll('.vn-print').length, 6);
  await click(document.querySelector('[aria-label="Next page"]'));
  assert.equal(document.querySelectorAll('.vn-print').length, 2);
  await click(button('All sections'));
  await act(flush);
  archiveOffline = true;
  await click(button('Beloved8'));
  assert.equal(document.querySelectorAll('.vn-print').length,6,'Saved snapshots remain visible during an outage');
  await click(document.querySelector('[aria-label="Next page"]'));
  assert.equal(document.querySelectorAll('.vn-print').length,2);
  archiveOffline = false;

  await act(async () => { window.history.back(); await flush(); });
  assert.ok(button('Most popular'), 'Browser Back restores section chooser');
  await click(button('Most popular'));
  assert.equal(document.querySelector('h1').textContent, 'Most popular');
  assert.equal(document.querySelectorAll('.vn-print').length, 6);
  await click(document.querySelector('.vn-print'));
  assert.equal(document.querySelector('.vn-pull-art'), null, 'Archive also needs a selection tap');
  await click(document.querySelector('.vn-print'));
  assert.ok(document.querySelector('.vn-pull-art[src]'),'Archive entries also render transition artwork');
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 750)); });
  const similarButton = document.querySelector('[aria-label="Similar stories"]');
  assert.equal(similarButton.textContent.trim(), '', 'Similar uses only its icon');
  assert.equal(document.querySelector('[aria-label="Related series"]').textContent.trim(), '', 'Related uses only its icon');
  await click(similarButton);
  assert.ok(document.querySelectorAll('.tp-mini').length > 0, 'Similar panel displays neighbours');
  assert.ok(document.querySelector('.tp.has-notes'));
  assert.ok(document.querySelector('.tp-extras'),'Extra details remain in the title column when the drawer opens');
  assert.equal(document.querySelector('#vn-similar-drawer').getAttribute('aria-hidden'), 'false');
  await click(document.querySelector('.tp-synopsis-open'));
  assert.equal(document.querySelector('#vn-synopsis-drawer').getAttribute('aria-hidden'), 'false');
  assert.equal(document.querySelector('#vn-similar-drawer').getAttribute('aria-hidden'), 'true');
  await click(similarButton);
  assert.equal(document.querySelector('#vn-synopsis-drawer').getAttribute('aria-hidden'), 'true');
  assert.equal(document.querySelector('#vn-similar-drawer').getAttribute('aria-hidden'), 'false');

  assert.equal(document.querySelector('.tp-modal'), null, 'Similar is a side wing, not a blocking modal');
  assert.ok(document.querySelector('.tp-eyebrow').textContent.includes('v50'), 'Keep the VNDB catalogue ID visible');
  await click(document.querySelector('[aria-label="Close similar"]'));
  assert.equal(document.querySelector('.tp.has-notes'), null);
  assert.equal(document.querySelector('#vn-similar-drawer').getAttribute('aria-hidden'), 'true');
  const relatedButton = document.querySelector('[aria-label="Related series"]');
  await click(relatedButton);
  assert.equal(document.querySelector('#vn-related-drawer').getAttribute('aria-hidden'), 'false');
  assert.equal(document.querySelectorAll('#vn-related-drawer .tp-mini').length, 2, 'Related displays the current story and its sequel');
  assert.match(document.querySelector('#vn-related-drawer').textContent, /Novel v50[\s\S]*Novel v51/);
  await act(async()=>{window.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape'}));await flush();});
  assert.equal(document.querySelector('#vn-related-drawer').getAttribute('aria-hidden'), 'true');
  await act(async()=>{setPhone(true);await flush();});
  assert.ok(document.querySelector('.tp.is-pocket'),'Phone uses the reading folio');
  document.querySelector('.tp-synopsis-open').focus();
  await click(document.querySelector('.tp-synopsis-open'));
  const phoneSynopsis=document.querySelector('#vn-synopsis-drawer');
  assert.equal(phoneSynopsis.getAttribute('role'),'dialog');
  assert.equal(phoneSynopsis.getAttribute('aria-modal'),'true');
  assert.ok(document.querySelector('.tp.has-notes'),'Mobile uses the same overlay state');
  assert.equal(document.querySelector('.tp-stage').getAttribute('aria-hidden'),'true');
  assert.equal(document.activeElement.getAttribute('aria-label'),'Close synopsis');
  await click(phoneSynopsis.querySelector('.tp-pocket-nav button:nth-child(2)'));
  assert.equal(document.querySelector('#vn-similar-drawer').getAttribute('aria-hidden'),'false');
  assert.equal(phoneSynopsis.getAttribute('aria-hidden'),'true');
  await act(async()=>{window.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape'}));await flush();});
  assert.equal(document.querySelector('.tp.has-notes'),null,'Escape returns to the unchanged title');
  await click(document.querySelector('.tp-synopsis-open'));
  await act(async()=>{setPhone(false);await flush();});
  assert.ok(document.querySelector('.tp.has-notes'),'Tablet/desktop keeps the same overlay layout');
  assert.equal(document.querySelector('#vn-synopsis-drawer').getAttribute('aria-modal'),'true');
  await click(document.querySelector('[aria-label="Close synopsis"]'));

  for (const title of ['AIR','CLANNAD','Kanon','Natsuiro no Sunadokei','Higurashi no Naku Koro ni','Corpse Party','Little Busters!']) {
    await act(async () => { await mountArchive(title); await flush(); });
    assert.ok(document.querySelector('.tp-go'),`${title} search result has its walkthrough`);
    assert.ok(!/Soundtrack (on|off)/.test(document.querySelector('.tp').textContent),'Soundtrack is automatic without an on/off button');
    assert.equal(document.querySelector('.tp-request'),null,`${title} must not ask to add it again`);
  }
  const higurashiParts = Array.from({length:203},(_,i)=>({videoId:i===0?'ESyo1VOCIJ8':`fixture${String(i).padStart(4,'0')}`,title:`Chapter ${Math.floor(i/25)+1} / Test arc ${Math.floor(i/25)+1}「Day #${i+1}」`,duration:'1:00:00'}));
  localStorage.setItem('ct-vn-higurashi-playlist-v1',JSON.stringify({at:Date.now(),data:{playlistId:'PLOxBDkucq83n_EfBEXF4vCD6DdX-wocH-',count:203,seconds:203*3600,parts:higurashiParts}}));
  await act(async () => { await mountArchive('Higurashi no Naku Koro ni'); await flush(); });
  assert.equal(document.querySelector('.tp-facts > div:nth-child(2) strong').textContent,'≈203 hours','Higurashi rounds the complete fixture total, not one video');
  assert.match(document.querySelector('.tp-facts > div:nth-child(2) strong').title,/All 203 parts/);
  await click(document.querySelector('.tp-go'));
  assert.ok(document.querySelector('.tp-player-higurashi'));
  const cicada = document.querySelector('.tp-watch-heading .tp-watch-meta .tp-cicada-emblem');
  assert.ok(cicada,'Cicada belongs beside the village/date metadata under the logo');
  assert.equal(cicada.getAttribute('aria-hidden'),'true','Pure decoration is not announced as a control');
  assert.match(cicada.parentElement.textContent,/Hinamizawa.*June 1983/);
  assert.equal(document.querySelectorAll('.tp-cicada-emblem').length,1,'One restrained emblem, not scattered insects');
  assert.equal(document.querySelector('.tp-player-frame .tp-cicada-emblem'),null,'No decoration overlays gameplay');

  assert.equal(document.querySelector('.tp-themed-wordmark').getAttribute('src'),'/vn/logos/higurashi.webp');
  assert.equal(document.querySelectorAll('.tp-higurashi-chapters li').length,9);
  await click(document.querySelectorAll('.tp-higurashi-chapters button')[8]);
  assert.equal(document.querySelectorAll('.tp-watch-parts li').length,3,'Only selected chapter episodes are shown');
  assert.match(document.querySelector('.tp-player-frame iframe').src,/ESyo1VOCIJ8/);
  await click(document.querySelectorAll('.tp-watch-parts li button')[2]);
  assert.match(document.querySelector('.tp-player-frame iframe').src,/fixture0202/);
  assert.equal(document.querySelectorAll('.tp-watch-parts [aria-current="true"]').length,1);
  assert.equal(document.querySelectorAll('.tp-player-higurashi a').length,0,'No external creator/playlist branding');
  assert.equal(document.querySelectorAll('.tp-watch-parts li.is-completed').length,0,'Another title must not inherit Summer completion');
  await click(document.querySelector('[aria-label="Mark as completed"]'));
  assert.ok(document.querySelectorAll('.tp-watch-parts li')[2].classList.contains('is-completed'));
  assert.ok(document.querySelector('.tp-player-higurashi .tp-completed-label .tp-completion-cicada'),'Higurashi completed episodes use a cicada');
  assert.ok(document.querySelector('.tp-player-higurashi .tp-completion-toggle .tp-completion-cicada'),'Higurashi completion control uses the same motif');
  assert.equal(document.querySelector('.tp-player-higurashi .tp-completed-label .lucide-check'),null,'No generic checkmark replaces the cicada');

  await click(document.querySelector('[aria-label="Back to title"]'));
  await act(async () => { await mountArchive('Corpse Party'); await flush(); });
  assert.equal(document.querySelector('.tp-facts > div:nth-child(2) strong').textContent,'≈10 hours','Archive title resolves the verified Corpse Party runtime before playback');
  assert.equal(document.querySelector('.tp-facts > div:nth-child(2) strong').title,'10h 21m 39s');
  await click(document.querySelector('.tp-go'));
  assert.ok(document.querySelector('.tp-player-corpse'));
  await click(document.querySelector('[aria-label="Mark as completed"]'));
  assert.ok(document.querySelector('.tp-player-corpse .tp-completion-toggle.is-completed'),'Single-video Corpse Party has a themed completion state too');
  assert.equal(document.querySelector('.tp-completion-toggle').getAttribute('aria-pressed'),'true');
  assert.ok(document.querySelector('.tp-player-corpse .tp-completion-toggle.is-completed .tp-completion-blood'),'Corpse Party completion uses a blood stain');
  assert.equal(document.querySelector('.tp-completion-blood').getAttribute('aria-hidden'),'true');
  assert.ok(document.querySelector('.tp-player-corpse .tp-screening-footer.is-completed .tp-completion-blood'), 'Completed single-video walkthrough has a blood-themed highlighted status');
  await click(document.querySelector('[aria-label="Mark as unwatched"]'));
  assert.equal(document.querySelector('.tp-player-corpse .tp-screening-footer.is-completed'), null, 'Undo clears the completed walkthrough highlight');
  await click(document.querySelector('[aria-label="Back to title"]'));

  await act(async () => { await mountArchive('AIR'); await flush(); });
  assert.match(document.querySelector('.tp-facts').textContent, /≈48 hours/);
  const airTime=[...document.querySelectorAll('.tp-facts > div')].find(el=>el.querySelector('span')?.textContent==='Watch time');
  assert.ok(airTime);
  assert.equal(airTime.querySelector('strong').hasAttribute('title'),false);
  await click(document.querySelector('.tp-go'));
  assert.equal(document.querySelector('[aria-label="Choose AIR route"]'), null);
  assert.equal(document.querySelector('.tp-player-air').classList.contains('tp-player-summer'), false);
  assert.equal(document.querySelector('.tp-air-collection'), null, 'AIR sidebar contains only the route/episode tabs');
  assert.ok(document.querySelector('.tp-player-air.tp-player-responsive'));
  assert.ok(document.querySelector('.tp-player-air .tp-watch-head > .tp-air-header-art'));
  assert.equal(document.querySelector('.tp-player-air .tp-watch-heading .tp-watch-meta'),null,'Route and episode are not repeated in the header');
  assert.ok(document.querySelector('.tp-player-air .tp-screening-footer .tp-air-feather'),'AIR has a feather beneath the player');
  assert.match(document.querySelector('.tp-player-air .tp-air-caption').textContent,/Misuzu route.*Episode 1/);
  assert.equal(document.querySelector('.tp-player-frame .lucide-feather'),null,'The feather does not overlay playback');
  assert.equal(document.querySelector('.tp-air-banner'), null, 'AIR art is integrated into the header, not a thumbnail');
  assert.equal(document.querySelector('.tp-air-cover'), null);
  assert.equal(document.querySelector('.tp-player-air select'), null);
  assert.equal(document.querySelectorAll('.tp-air-routes li').length, 6);
  const routeTitles = {'misuzu':'Misuzu route', 'kano':'Kano route', 'minagi-bad':'Minagi · Bad ending', 'minagi-good':'Minagi · Good ending', 'summer':'Summer', 'air':'AIR route'};
  const chooseRoute = async id => {
    await click(document.querySelector('.tp-air-panel-nav button'));
    await click([...document.querySelectorAll('.tp-air-routes button')].find(el => el.querySelector('strong').textContent === routeTitles[id]));
  };
  for (const [id, count, first] of [['misuzu',26,'elVGVEHlB44'],['kano',38,'elVGVEHlB44'],['minagi-bad',43,'elVGVEHlB44'],['minagi-good',47,'elVGVEHlB44'],['summer',17,'D7cnoIKNK5o'],['air',23,'uS0OYNEKJ9A']]) {
    await chooseRoute(id);
    assert.equal(document.querySelectorAll('.tp-watch-parts li').length,count);
    assert.ok(document.querySelector('iframe').src.includes(first));
  }
  await click(document.querySelector('[aria-label="Mark as completed"]'));
  assert.ok(document.querySelector('.tp-completion-toggle.is-completed .lucide-feather'));
  assert.ok(document.querySelector('.tp-watch-parts li.is-completed'), 'Completed AIR episode is highlighted');
  // Finish the remaining episodes through the same manual controls used in the UI.
  for (let i = 1; i < 23; i++) {
    await click(document.querySelectorAll('.tp-watch-parts li button')[i]);
    await click(document.querySelector('[aria-label="Mark as completed"]'));
  }
  await click(document.querySelector('.tp-air-panel-nav button'));
  const completeRoute = [...document.querySelectorAll('.tp-air-routes li')].find(el => el.querySelector('strong').textContent === 'AIR route');
  assert.ok(completeRoute.classList.contains('is-completed'), 'All episodes complete highlights the entire route');
  assert.match(completeRoute.textContent, /Route completed/);
  assert.equal(document.querySelectorAll('.tp-air-routes .is-completed').length, 1, 'Other routes are not marked complete');
  await chooseRoute('air');
  await click(document.querySelector('[aria-label="Mark as unwatched"]'));
  await click(document.querySelector('.tp-air-panel-nav button'));
  assert.equal(document.querySelectorAll('.tp-air-routes .is-completed').length, 0, 'Undo removes route completion');

  await chooseRoute('summer');
  assert.equal(document.querySelector('.tp-completion-toggle').getAttribute('aria-pressed'),'false');
  await click(document.querySelector('[aria-label="Back to title"]'));

  await act(async () => { mountNarcissu(); await flush(); });
  assert.ok(document.querySelector('.tp-go'),'VNDB v10 has the requested walkthrough');
  assert.equal(document.querySelector('.tp-title .tp-wordmark').getAttribute('src'),'/vn/logos/narcissu.webp','VNDB v10 uses the original Narcissu wordmark on the title page');
  assert.equal(document.querySelector('.tp-title-name').textContent,'narcissu','Title remains accessible to assistive technology');
  assert.equal(document.querySelector('.tp-request'),null);
  assert.equal(document.querySelector('.tp-facts > div:nth-child(2) strong').textContent,'≈3 hours','Narcissu has a visible estimated watch time');
  assert.equal(document.querySelector('.tp-facts > div:nth-child(2) strong').title,'3h 8m 47s');
  await click(document.querySelector('[aria-label="Watch2Gether"]'));
  assert.ok(document.querySelector('.vn-room-narcissu .tp-narcissus-emblem'),'Shared room uses the Narcissu motif');
  await click([...document.querySelectorAll('.vn-room-launch-actions button')].find(el=>el.textContent==='Cancel'));
  await click(document.querySelector('.tp-go'));
  assert.ok(document.querySelector('.tp-player-narcissu.tp-player-responsive'));
  assert.equal(document.querySelector('.tp-player-narcissu .tp-themed-wordmark').getAttribute('src'),'/vn/logos/narcissu.webp','Player uses the same original Narcissu wordmark');
  assert.equal(document.querySelector('.tp-player-narcissu .tp-themed-wordmark').alt,'narcissu');
  await act(async()=>{document.querySelector('.tp-player-narcissu .tp-themed-wordmark').dispatchEvent(new window.Event('error'));await flush();});
  assert.equal(document.querySelector('.tp-player-narcissu .tp-watch-heading h2').textContent,'narcissu','Player falls back to the title if the logo cannot load');
  assert.match(document.querySelector('.tp-player-narcissu .tp-watch-head').style.getPropertyValue('--narcissu-art'), /cover/, 'Sharp artwork and faded header share the title cover');
  assert.ok(document.querySelector('.tp-narcissu-header-art'),'Narcissu retains its sharp foreground artwork');
  assert.match(document.querySelector('.tp-player-frame iframe').src,/DejEb0dVYkE/);
  assert.equal(document.querySelector('.tp-watch-parts'),null,'A single video does not invent parts');
  assert.equal(document.querySelector('.tp-player-narcissu .tp-watch-heading .tp-watch-meta'),null);
  assert.ok(document.querySelector('.tp-narcissu-caption .tp-narcissus-emblem'));
  assert.match(document.querySelector('.tp-narcissu-caption').textContent,/Narcissu 1st.*3:08:47/);
  assert.equal(document.querySelector('.tp-player-frame .tp-narcissus-emblem'),null);
  await act(async()=>{window.dispatchEvent(new window.MessageEvent('message',{origin:'https://www.youtube-nocookie.com',source:document.querySelector('.tp-player-frame iframe').contentWindow,data:JSON.stringify({info:{currentTime:125,duration:11327}})}));await flush();});
  await click(button('Save my place'));
  assert.equal(JSON.parse(localStorage.getItem('ct-vn-place:v10')).seconds,125);
  await click(button('Resume saved place'));
  assert.equal(new URL(document.querySelector('.tp-player-frame iframe').src).searchParams.get('start'),'125');
  await click(document.querySelector('[aria-label="Mark as completed"]'));
  assert.ok(document.querySelector('.tp-screening-footer.is-completed .tp-narcissus-emblem'));
  await click(document.querySelector('[aria-label="Mark as unwatched"]'));
  assert.equal(document.querySelector('.tp-screening-footer.is-completed'),null);
  await act(async()=>{window.dispatchEvent(new window.MessageEvent('message',{origin:'https://www.youtube-nocookie.com',source:document.querySelector('.tp-player-frame iframe').contentWindow,data:JSON.stringify({info:{currentTime:11000,duration:11327}})}));await flush();});
  assert.ok(document.querySelector('.tp-completion-toggle.is-completed .tp-narcissus-emblem'),'Near-end playback marks the verified Narcissu video complete');
  await click(document.querySelector('[aria-label="Back to title"]'));
  await act(async()=>{document.querySelector('.tp-title .tp-wordmark').dispatchEvent(new window.Event('error'));await flush();});
  assert.equal(document.querySelector('.tp-title').textContent.trim(),'narcissu','Title page falls back to text if the logo cannot load');

  await act(async () => { await mountArchive('CLANNAD'); await flush(); });
  const expectedClannadEntries = Object.fromEntries(CLANNAD_ROUTES.map(route=>[route.id,JSON.parse(localStorage.getItem(`ct-clannad-${route.id}-v1`)).data]));
  const totalClannadSeconds = clannadCollectionSeconds(expectedClannadEntries);
  const timeFact = [...document.querySelectorAll('.tp-facts > div')].find(el=>el.textContent.includes('Watch time'));
  assert.equal(timeFact.querySelector('span').textContent, 'Watch time');
  assert.equal(timeFact.querySelector('strong').textContent, `≈${Math.round(totalClannadSeconds/3600)} hours`, 'One title-page approximation totals all routes, not just the selected route');
  assert.equal(timeFact.querySelector('strong').hasAttribute('title'),false,'No extra route/scope text on title-page runtime');
  assert.equal(document.querySelectorAll('.tp-facts strong[title*="supplied routes"]').length, 0, 'No separate runtime declaration');
  await click(document.querySelector('.tp-go'));
  assert.ok(document.querySelector('.tp-player-clannad.tp-player-responsive'));
  assert.equal(document.querySelector('.tp-player-clannad .tp-watch-head .tp-watch-meta'),null,'CLANNAD route/episode information is not duplicated in the header');
  assert.match(document.querySelector('.tp-player-clannad .tp-screening-footer').textContent,/Baseball.*Episode 1/);
  assert.match(document.querySelector('.tp-clannad-family-mark').textContent,/Dango Daikazoku/);
  assert.equal(document.querySelector('.tp-clannad-family-mark svg').getAttribute('viewBox'),'0 0 44 23');
  assert.equal(document.querySelector('.tp-completion-toggle .tp-dango-emblem').tagName.toLowerCase(),'svg','Completion icon cannot inherit span label widths');

  assert.ok(document.querySelector('.tp-player-clannad .tp-clannad-header-art'));
  assert.equal(document.querySelectorAll('.tp-air-routes li').length,18);
  const chooseClannad = async id => {
    await click(document.querySelector('.tp-air-panel-nav button'));
    await click([...document.querySelectorAll('.tp-air-routes button')].find(el=>el.querySelector('strong').textContent===CLANNAD_ROUTES.find(r=>r.id===id).title));
  };
  for(const route of CLANNAD_ROUTES) {
    await chooseClannad(route.id);
    assert.equal(document.querySelectorAll('.tp-watch-parts li').length,route.count);
  }
  for (const id of ['after-story-1','after-story-2','after-story-3']) {
    await chooseClannad(id);
    assert.match(document.querySelector('.tp-player-frame iframe').src, /ehfbRT6Ribw/, 'After Story begins at its own introduction, not the school-life intro');
  }
  await chooseClannad('tomoyo');
  await click(document.querySelectorAll('.tp-watch-parts li button')[33]);
  let clannadFrame = document.querySelector('.tp-player-frame iframe');
  assert.match(clannadFrame.src,/g5wkOkIvLRw/);
  assert.equal(new URL(clannadFrame.src).searchParams.has('list'),false,'Mixed Tomoyo source playlist must never reach the embed');
  await act(async()=>{window.dispatchEvent(new window.MessageEvent('message',{origin:'https://www.youtube-nocookie.com',source:clannadFrame.contentWindow,data:JSON.stringify({event:'infoDelivery',info:{currentTime:67,duration:600}})}));await flush();});
  await click(document.querySelector('[aria-label="Save my place"]'));
  await click(document.querySelector('[aria-label="Mark as completed"]'));
  assert.ok(document.querySelector('.tp-completion-toggle.is-completed .tp-dango-emblem'));
  await chooseClannad('baseball');
  await click(document.querySelector('[aria-label="Resume saved place"]'));
  assert.match(document.querySelector('.tp-player-frame iframe').src,/g5wkOkIvLRw.*start=67/,'Resume restores route, episode and timestamp');
  assert.equal(new URL(document.querySelector('.tp-player-frame iframe').src).searchParams.has('list'),false);
  await click(document.querySelector('[aria-label="Back to title"]'));
  await act(async () => { await mountArchive('Kanon'); await flush(); });
  assert.match(document.querySelector('.tp-facts').textContent, new RegExp(`≈${Math.round(KANON_TOTAL_SECONDS/3600)} hours`));
  await click(document.querySelector('.tp-go'));
  assert.ok(document.querySelector('.tp-player-kanon.tp-player-responsive'));
  assert.equal(document.querySelector('.tp-player-kanon .tp-watch-heading .tp-watch-meta'),null,'Kanon does not duplicate route information');
  assert.equal(document.querySelectorAll('.tp-air-routes li').length,7);
  assert.ok(document.querySelector('.tp-kanon-winter-mark .lucide-snowflake'));
  assert.match(document.querySelector('.tp-player-frame iframe').src,/zx9h5hZyjt4/);
  const chooseKanon = async id => {
    await click(document.querySelectorAll('.tp-air-panel-nav button')[0]);
    const index = KANON_ROUTES.findIndex(r=>r.id===id);
    await click(document.querySelectorAll('.tp-air-routes button')[index]);
  };
  for(const route of KANON_ROUTES) {
    await chooseKanon(route.id);
    assert.equal(document.querySelectorAll('.tp-watch-parts li').length,route.count);
    assert.ok(document.querySelector('.tp-player-frame iframe').src.includes(route.firstVideoId));
  }
  await click(document.querySelectorAll('.tp-watch-parts li button')[7]);
  assert.match(document.querySelector('.tp-player-frame iframe').src,/ObOieJCLZvI/);
  let kanonFrame=document.querySelector('.tp-player-frame iframe');
  await act(async()=>{window.dispatchEvent(new window.MessageEvent('message',{origin:'https://www.youtube-nocookie.com',source:kanonFrame.contentWindow,data:JSON.stringify({event:'infoDelivery',info:{currentTime:75,duration:600}})}));await flush();});
  await click(document.querySelector('[aria-label="Save my place"]'));
  await click(document.querySelector('[aria-label="Mark as completed"]'));
  assert.ok(document.querySelector('.tp-completion-toggle.is-completed .lucide-snowflake'));
  await chooseKanon('nayuki');
  await click(document.querySelector('[aria-label="Resume saved place"]'));
  assert.match(document.querySelector('.tp-player-frame iframe').src,/ObOieJCLZvI.*start=75/);
  await click(document.querySelector('[aria-label="Mark as unwatched"]'));
  assert.equal(document.querySelector('.tp-completion-toggle.is-completed'),null);
  await click(document.querySelector('[aria-label="Back to title"]'));
  await act(async () => { await mountArchive('Little Busters!'); await flush(); });
  assert.match(document.querySelector('.tp-commentary-note').textContent,/With commentary.*no-commentary version is currently unavailable/);
  assert.match(document.querySelector('.tp-facts').textContent,/≈121 hours/);
  await click(document.querySelector('.tp-go'));
  assert.ok(document.querySelector('.tp-player-little-busters.tp-player-responsive'));
  assert.equal(document.querySelectorAll('.tp-air-routes li').length,13);
  assert.equal(document.querySelector('.tp-player-little-busters .tp-watch-heading .tp-watch-meta'),null,'Little Busters does not duplicate route information');
  assert.ok(document.querySelector('.tp-lb-team-mark .tp-baseball-emblem'));
  const chooseLB = async id => {
    await click(document.querySelectorAll('.tp-air-panel-nav button')[0]);
    await click(document.querySelectorAll('.tp-air-routes button')[LITTLE_BUSTERS_ROUTES.findIndex(r=>r.id===id)]);
  };
  for(const route of LITTLE_BUSTERS_ROUTES) {
    await chooseLB(route.id);
    assert.equal(document.querySelectorAll('.tp-watch-parts li').length,route.count);
    assert.ok(document.querySelector('.tp-player-frame iframe').src.includes(route.firstVideoId));
  }
  await click(document.querySelectorAll('.tp-watch-parts li button')[1]);
  assert.match(document.querySelector('.tp-player-frame iframe').src,/eR5w3t0Jydw/);
  const lbFrame=document.querySelector('.tp-player-frame iframe');
  await act(async()=>{window.dispatchEvent(new window.MessageEvent('message',{origin:'https://www.youtube-nocookie.com',source:lbFrame.contentWindow,data:JSON.stringify({event:'infoDelivery',info:{currentTime:81,duration:600}})}));await flush();});
  await click(document.querySelector('[aria-label="Save my place"]'));
  await click(document.querySelector('[aria-label="Mark as completed"]'));
  assert.ok(document.querySelector('.tp-completion-toggle.is-completed .tp-baseball-emblem'));
  await click(document.querySelectorAll('.tp-watch-parts li button')[0]);
  await click(document.querySelector('[aria-label="Mark as completed"]'));
  await click(document.querySelectorAll('.tp-air-panel-nav button')[0]);
  assert.ok(document.querySelectorAll('.tp-air-routes li')[12].classList.contains('is-completed'));
  await chooseLB('common');
  await click(document.querySelector('[aria-label="Resume saved place"]'));
  assert.match(document.querySelector('.tp-player-frame iframe').src,/eR5w3t0Jydw.*start=81/);
  await click(document.querySelector('[aria-label="Mark as unwatched"]'));
  assert.equal(document.querySelector('.tp-completion-toggle.is-completed'),null);
  await click(document.querySelector('[aria-label="Back to title"]'));
  assert.equal(document.querySelector('[aria-label="Watch2Gether"]').textContent.trim(), '', 'Watch2Gether uses only its icon');
  await click(document.querySelector('[aria-label="Watch2Gether"]'));
  assert.ok(document.querySelector('[aria-label="Choose where to begin"]'),'VN room handoff opens a start/resume/episode chooser, not a first-video redirect');
  assert.match(document.querySelector('.vn-room-launch-card').textContent,/Start at beginning.*Resume saved place/);
  await click(document.querySelectorAll('.vn-room-launch-actions button')[2]);
  assert.equal(document.querySelector('.vn-room-launch'),null);
  assert.deepEqual(runtimeErrors, [], 'No uncaught browser event errors');
  console.log('VN focused sections, history, six-per-page pagination and Similar component checks passed');
} finally {
  await act(async () => root.unmount());
  dom.window.close();
}
// The application imports a shared reconnecting notification client. It intentionally
// outlives components in production; don't keep the one-shot fixture process alive.
process.exit(0);
