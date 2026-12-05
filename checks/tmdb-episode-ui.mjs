import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
process.env.VITE_TMDB_API_KEY = 'test-key';
const dom = new JSDOM('<div id="root"></div>', {url:'http://localhost/'});
for (const key of ['window','document','localStorage','sessionStorage','location','history','Event','CustomEvent']) globalThis[key] = dom.window[key];
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const requests = [];
class FakeXHR {
  open(_method,url) { this.url=url; }
  setRequestHeader() {}
  send() {
    requests.push(this.url);
    const match = this.url.match(/\/tv\/40424\/season\/(\d+)/);
    const season = Number(match?.[1]);
    const body = match ? {episodes:[{season_number:season,episode_number:1,still_path:'/tmdb.jpg',name:'TMDB episode'}, {season_number:season,episode_number:2,still_path:null}]} : {results:[]};
    queueMicrotask(() => { this.status=200; this.responseText=JSON.stringify(body); this.readyState=4; this.onreadystatechange?.(); });
  }
  abort() {}
}
globalThis.XMLHttpRequest = window.XMLHttpRequest = FakeXHR;
globalThis.fetch = async () => new Response(JSON.stringify({ items:[{number:1,thumbnail:'https://static.tvmaze.com/one.jpg',title:'Other one'}, {number:2,thumbnail:'https://static.tvmaze.com/two.jpg'}],sources:[{name:'TVmaze',url:'https://tvmaze.com/'}] }),{headers:{'content-type':'application/json'}});
const { createRoot } = await import('react-dom/client');
const vite = await createServer({configFile:false,plugins:[react()],optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true},appType:'custom'});
let root;
try {
  const { useEpisodeImages } = await vite.ssrLoadModule('/src/EpisodeMedia.jsx');
  let current;
  function Test({ id }) { current=useEpisodeImages(id, {title:'Initial D',episodes:24,format:'TV'}); return null; }
  root=createRoot(document.querySelector('#root'));
  await act(async()=>{root.render(React.createElement(Test,{id:18})); await new Promise(r=>setTimeout(r,100));});
  assert(requests.some(u=>u.includes('/tv/40424/season/3?')),'Fourth Stage requests TMDB season 3');
  assert.equal(current.items[0].thumbnail,'https://image.tmdb.org/t/p/w780/tmdb.jpg');
  assert.equal(current.items[0].fallbackThumbnail,'https://static.tvmaze.com/one.jpg');
  assert.equal(current.items[1].thumbnail,'https://static.tvmaze.com/two.jpg','missing TMDB still falls back per episode');
  assert.equal(current.sources[0].name,'TMDB');
  const previous=requests.length;
  await act(async()=>{root.render(React.createElement(Test,{id:8765})); await new Promise(r=>setTimeout(r,40));});
  assert.equal(requests.length,previous,'selected Futari image does not trigger a TMDB lookup');
} finally { if(root) await act(async()=>root.unmount()); await vite.close(); }
console.log('TMDB episode UI: mapped season, preference, per-episode fallback and exception passed');
