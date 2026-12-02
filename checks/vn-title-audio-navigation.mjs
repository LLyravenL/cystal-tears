// Real title components, with a deliberately never-resolving fade to prove navigation is detached.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {readFileSync} from 'node:fs';
const dom=new JSDOM('<div id="root"></div>',{url:'https://example.test/'});
for(const key of ['window','document','HTMLElement','HTMLInputElement','localStorage','history']) globalThis[key]=dom.window[key];
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
globalThis.fetch=async()=>({ok:true,json:async()=>({results:[]})});
window.__fadeCalls=[]; window.__back=0; window.__selection=null; window.__picks=[];
const {outputFiles}=await build({
  stdin:{contents:`import React,{act} from 'react'; import {createRoot} from 'react-dom/client';
    import NovelTitle from './src/NovelTitle.jsx'; import {VISUAL_NOVELS,EXTRA_WALKTHROUGHS} from './src/visual-novels.js';
    export {act}; export const root=createRoot(document.getElementById('root'));
    export const entries=[...VISUAL_NOVELS,...EXTRA_WALKTHROUGHS];
    export function mount(novel){root.render(<NovelTitle key={novel.id} novel={{...novel,source:'vndb',description:'A story'}} onBack={()=>window.__back++} onPick={value=>window.__picks.push(value)} onWatchTogether={value=>window.__selection=value}/>);}`,
    resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,format:'esm',platform:'browser',
  loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"development"','import.meta.env':'{}'},
  plugins:[{name:'pending-fade',setup(b){b.onLoad({filter:/\/vn-audio\.js$/},args=>{
    const source=readFileSync(args.path,'utf8').split('export function useNovelAudio')[0];
    return {loader:'js',resolveDir:process.cwd()+'/src',contents:source+`
      export function useNovelAudio(){ return duration=>{window.__fadeCalls.push(duration); return new Promise(()=>{});}; }
    `};
  }); b.onLoad({filter:/\/vndb\.js$/},()=>({loader:'js',contents:`
    export async function fetchNovel(){return null;}
    export async function fetchNovelScreens(){return [];}
    export async function fetchCuratedDetails(){return null;}
    const next={id:'v70',source:'vndb',title:'Another story'};
    export async function similarNovels(){return [next];}
    export async function relatedSeries(){return [{id:'v10',title:'narcissu',isCurrent:true},next];}
  `}));}}],
});
const {root,act,mount,entries}=await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
const click=async el=>{assert.ok(el);await act(async()=>el.click());};
try {
  assert.equal(entries.length,8);
  let shared;
  navigator.share=async data=>{shared=data;};
  for(const novel of entries){
    await act(async()=>mount(novel));
    assert.ok(document.querySelector('[aria-label="Share visual novel"]'),`${novel.title}: supported title has share control`);
    const share=document.querySelector('[aria-label="Share visual novel"]');
    const notes=document.querySelector('[aria-label="Read story notes"]');
    assert.equal(share.closest('.tp-notes-anchor'),notes.parentElement,`${novel.title}: share is anchored under story notes`);
    assert.equal(share.closest('.tp-actions'),null,`${novel.title}: share is no longer in the action row`);
    await click(document.querySelector('[aria-label="Share visual novel"]'));
    assert.equal(shared.url,`https://example.test/share/vn/${novel.id}`,`${novel.title}: canonical share link`);
    window.__fadeCalls.length=0;
    await click(document.querySelector('.tp-go'));
    assert.ok(document.querySelector('.tp-player-wrap'),`${novel.title}: GO enters the player without waiting for audio`);
    assert.equal(window.__fadeCalls[0],2500,`${novel.title}: player transition fades for 2.5 seconds`);
    await click(document.querySelector('[aria-label="Back to title"]'));
    await click(document.querySelector('[aria-label="Back to the story gallery"]'));
    assert.equal(window.__fadeCalls.at(-1),undefined,`${novel.title}: leaving uses the default five-second fade`);
  }
  await act(async()=>mount({id:'v70',title:'Archive only'}));
  assert.equal(document.querySelector('[aria-label="Share visual novel"]'),null,'Archive-only titles have no share control');
  assert.equal(window.__back,8,'Back navigates immediately for every title');
  await act(async()=>mount(entries.find(n=>n.id==='narcissu')));
  await click(document.querySelector('[aria-label="Share visual novel"]'));
  assert.equal(shared.url,'https://example.test/share/vn/narcissu','Native share opens the canonical title');
  delete navigator.share;
  let copied;
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async url=>{copied=url;}}});
  await click(document.querySelector('[aria-label="Share visual novel"]'));
  assert.equal(copied,'https://example.test/share/vn/narcissu');
  assert.equal(document.querySelector('[role="status"]').textContent,'Link copied');
  assert.equal(document.querySelector('[aria-label="Share visual novel"]').textContent,'','Share confirmation stays icon-only');
  assert.ok(document.querySelector('[aria-label="Share visual novel"] .lucide-check'),'Copy confirmation is conveyed with the check icon');
  navigator.clipboard.writeText=async()=>{throw new Error('denied');};
  let prompted;
  window.prompt=(label,url)=>{prompted=url;};
  await click(document.querySelector('[aria-label="Share visual novel"]'));
  assert.equal(prompted,'https://example.test/share/vn/narcissu','Manual copy is offered when the clipboard is unavailable');
  await click(document.querySelector('[aria-label="Similar stories"]'));
  await click(document.querySelector('#vn-similar-drawer .tp-mini'));
  assert.equal(window.__picks.at(-1)?.id,'v70','Similar title navigation does not wait for the fade');
  assert.equal(window.__fadeCalls.at(-1),undefined,'Switching titles uses the five-second fade');
  await click(document.querySelector('[aria-label="Related series"]'));
  await click(document.querySelector('#vn-related-drawer .tp-mini:not([aria-current])'));
  assert.equal(window.__picks.length,2,'Related title navigation does not wait for the fade');
  await click(document.querySelector('[aria-label="Watch2Gether"]'));
  await click(document.querySelector('.vn-room-launch-actions button'));
  assert.equal(window.__selection?.videoId,'DejEb0dVYkE','Watch2Gether navigation does not wait for the title fade');
  console.log('All eight VN title pages: immediate GO, Back and shared-room transitions while fades remain pending passed');
} finally {await act(async()=>root.unmount());dom.window.close();}
process.exit(0);
