import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const dom = new JSDOM('<!doctype html><div id="root"></div>', { url:'http://localhost/' });
for (const key of ['window','document','localStorage','sessionStorage','location','history','Image','Event','CustomEvent']) globalThis[key] = dom.window[key];
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = globalThis.matchMedia = () => ({matches:false,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}});
window.scrollTo = () => {}; window.HTMLElement.prototype.scrollTo = () => {};
globalThis.addEventListener = window.addEventListener.bind(window); globalThis.removeEventListener = window.removeEventListener.bind(window);
globalThis.innerWidth=1200; globalThis.innerHeight=800;
window.HTMLMediaElement.prototype.pause = function () {}; window.HTMLMediaElement.prototype.play = async function () {};
globalThis.ResizeObserver = class {observe() {} unobserve() {} disconnect() {}};
globalThis.fetch=window.fetch=async url=>new Response(JSON.stringify(url==='/api/access'?{allowed:true,csrf:'a'}:{}),{headers:{'content-type':'application/json'}});
const media = (id, ani, name) => ({id:ani,idMal:id,title:{english:name,romaji:name},coverImage:{large:`https://s4.anilist.co/${id}.jpg`},format:'TV'});
let provider = 'anilist';
let malAuthImportCalls = 0;
class FakeXHR {
  open(_method,url) { this.url=url; }
  setRequestHeader() {}
  send(raw) {
    const body=raw ? JSON.parse(raw) : {};
    let data={data:[]};
    const rows = [
      {id:1,status:'COMPLETED',score:8,progress:12,media:media(5114,5114,'Tracked Eight')},
      {id:2,status:'COMPLETED',score:7,progress:4,media:media(185,185,'Remote Seven')},
      {id:3,status:'COMPLETED',score:6,progress:3,media:media(186,186,'Remote Six')},
    ];
    if (this.url==='/api/anilist') {
      data=body.query?.includes('MediaListCollection(userName:') ? {data:{User:{id:1,name:'connected'},MediaListCollection:{lists:[{entries:rows}]}}} : {data:{Page:{media:[]},byMal:{media:[]},byId:{media:[]}}};
    }
    let status=200;
    if (this.url.startsWith('/api/mal-auth/account?')) { malAuthImportCalls++; status=401; data={error:'No MAL OAuth session'}; }
    if (this.url.startsWith('/api/mal/account/')) {
      if (provider === 'mal') { status=502; data={error:'Jikan account lookup failed (HTTP 502). MAL returned HTTP 202.'}; }
      else data={user:{id:1,name:'connected',provider:'mal'},entries:rows.map(row=>({...row,media:{...row.media,id:row.media.idMal}}))};
    }
    if (this.url.startsWith('https://api.jikan.moe/v4/users/connected/animelist')) data={data:[
      {mal_id:5114,title:'Tracked Eight',title_english:'Tracked Eight',type:'TV',status:'Finished Airing',list_status:{status:'completed',score:8,num_episodes_watched:12}},
      {mal_id:185,title:'Remote Seven',title_english:'Remote Seven',type:'TV',status:'Finished Airing',list_status:{status:'completed',score:7,num_episodes_watched:4}},
      {mal_id:186,title:'Remote Six',title_english:'Remote Six',type:'TV',status:'Finished Airing',list_status:{status:'completed',score:6,num_episodes_watched:3}},
    ],pagination:{has_next_page:false}};
    if (this.url.startsWith('https://api.jikan.moe/v4/users/connected/full')) data={data:{statistics:{anime:{days_watched:4,episodes_watched:19,mean_score:7}}}};
    queueMicrotask(()=>{this.status=status;this.responseText=JSON.stringify(data);this.readyState=4;this.onreadystatechange?.();});
  }
  abort() {}
}
globalThis.XMLHttpRequest=window.XMLHttpRequest=FakeXHR;
const { createRoot } = await import('react-dom/client');
const vite = await createServer({configFile:false,plugins:[react()],optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true},appType:'custom'});
let root;
const settle = async () => act(async()=>{await new Promise(r=>setTimeout(r,120));});
try {
  const {default:App} = await vite.ssrLoadModule('/src/App.jsx');
  for (provider of ['anilist','mal']) {
    localStorage.clear(); sessionStorage.clear();
    localStorage.setItem('ct-music-enabled','false');
    localStorage.setItem('ct-anime-account-provider',provider);
    localStorage.setItem(provider === 'mal' ? 'ct-myanimelist-username' : 'ct-anilist-username','connected');
    localStorage.setItem('watchlist',JSON.stringify({5114:{idMal:5114,idAniList:5114,title:'Tracked Eight',status:'PAUSED',score:0,progress:3,notes:'preserve',myListExcluded:true,cover:'https://s4.anilist.co/5114.jpg'}}));
    history.replaceState({ctNav:{view:'list'}},'', '/');
    root=createRoot(document.querySelector('#root'));
    await act(async()=>{root.render(React.createElement(App));}); await settle();
    const switchButton=()=>document.querySelector('[role="switch"][aria-label*="library sync"]');
    assert(switchButton(),`${provider}: list switch rendered`);
    assert.equal(switchButton().getAttribute('aria-checked'),'false');
    await act(async()=>switchButton().click()); await settle();
    assert.equal(switchButton().getAttribute('aria-checked'),'true');
    assert.match(document.querySelector('main').textContent,/Tracked Eight/);
    assert.match(document.querySelector('main').textContent,/Remote Seven/);
    assert.doesNotMatch(document.querySelector('main').textContent,/Remote Six/);
    let saved=JSON.parse(localStorage.getItem('watchlist'));
    assert.equal(saved[5114].notes,'preserve'); assert.equal(saved[5114].score,0);
    await act(async()=>switchButton().click()); await settle();
    assert.equal(switchButton().getAttribute('aria-checked'),'false');
    assert.doesNotMatch(document.querySelector('main').textContent,/Tracked Eight|Remote Seven/);
    saved=JSON.parse(localStorage.getItem('watchlist'));
    assert.equal(saved[5114].notes,'preserve'); assert(!saved[185]);
    await act(async()=>switchButton().click()); await settle();
    assert.equal(switchButton().getAttribute('aria-checked'),'true');
    assert.match(document.querySelector('main').textContent,/Tracked Eight/);
    assert.match(document.querySelector('main').textContent,/Remote Seven/);
    saved=JSON.parse(localStorage.getItem('watchlist'));
    assert.equal(saved[5114].notes,'preserve'); assert.equal(saved[5114].isImported,true);
    await act(async()=>root.unmount()); root=null;
    // Upgrade/reload with sync already enabled repairs the previously skipped record.
    localStorage.setItem('ct-anilist-sync-enabled','true');
    localStorage.setItem('watchlist',JSON.stringify({5114:{idMal:5114,idAniList:5114,title:'Tracked Eight',status:'PAUSED',score:0,progress:3,notes:'preserve',cover:'https://s4.anilist.co/5114.jpg'}}));
    history.replaceState({ctNav:{view:'list'}},'', '/');
    root=createRoot(document.querySelector('#root'));
    await act(async()=>root.render(React.createElement(App))); await settle();
    assert.equal(switchButton().getAttribute('aria-checked'),'true');
    assert.match(document.querySelector('main').textContent,/Tracked Eight/,'enabled sync repairs skipped tracking records after reload');
    assert.match(document.querySelector('main').textContent,/Remote Seven/);
    assert.equal(JSON.parse(localStorage.getItem('watchlist'))[5114].notes,'preserve');
    await act(async()=>root.unmount()); root=null;
  }
  assert.equal(malAuthImportCalls,0,'MAL read-only import uses the username endpoint and does not require OAuth');
  console.log('My List UI: AniList and username-only MAL import, remove, re-import and enabled-sync recovery passed');
} finally {if(root) await act(async()=>root.unmount()); await vite.close(); dom.window.close();}
