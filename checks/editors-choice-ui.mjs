import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const dom = new JSDOM('<div id="root"></div>',{url:'http://localhost/'});
for(const name of ['window','document','localStorage','sessionStorage','location','history','Image','Event','CustomEvent']) globalThis[name]=dom.window[name];
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}});
let calls=0, secondScore=7;
class FakeXHR {
  open(method,url){this.url=url;}
  setRequestHeader(){}
  send(body){
    let data={data:[]};
    if(this.url==='/api/anilist') {
      const request=JSON.parse(body);
      if(request.query.includes('MediaListCollection')) {
        calls++;
        assert.equal(request.variables.name,'Leloill1');
        data={data:{MediaListCollection:{hasNextChunk:request.variables.chunk===1,lists:[{entries:request.variables.chunk===1 ? [
          {score:8,media:{id:201,idMal:101}}, {score:secondScore,media:{id:202,idMal:102}}
        ] : [{score:10,media:{id:203,idMal:null}}]}]}}};
      } else data={data:{}};
    } else if(this.url.endsWith('/full')) data={data:null};
    queueMicrotask(()=>{this.status=200;this.responseText=JSON.stringify(data);this.readyState=4;this.onreadystatechange?.();});
  }
  abort(){}
}
globalThis.XMLHttpRequest=window.XMLHttpRequest=FakeXHR;
const {createRoot}=await import('react-dom/client');
const vite=await createServer({configFile:false,plugins:[react()],optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true},appType:'custom'});
let root;
try {
 const {default:TitlePage}=await vite.ssrLoadModule('/src/TitlePage.jsx');
 root=createRoot(document.querySelector('#root'));
 const render=async (anime,account,localEntry)=>{
   await act(async()=>{root.render(React.createElement(TitlePage,{anime,account,localEntry,onBack(){},onOpen(){},onWatch(){},onSave(){}}));await new Promise(r=>setTimeout(r,30));});
   await act(async()=>{await new Promise(r=>setTimeout(r,30));});
 };
 const anime=id=>({id,idMal:id,title:{english:`Title ${id}`},genres:[],studios:{nodes:[]}});
 await render(anime(101),null,null);
 assert.match(document.querySelector('.editors-choice')?.textContent||'',/Editor’s choice/,'guest without a username sees curator choice');
 await render(anime(101),{user:{name:'Another viewer'},entries:[]},{score:1});
 assert.ok(document.querySelector('.editors-choice'),'signed-in visitor with a low personal score sees the same choice');
 await render(anime(102),{user:{name:'Another viewer'},entries:[]},{score:10});
 assert.equal(document.querySelector('.editors-choice'),null,'visitor score does not create an editorial badge');
 await render({id:203,idAniList:203,title:{english:'AniList-only'},genres:[],studios:{nodes:[]}},null,null);
 assert.ok(document.querySelector('.editors-choice'),'AniList-only title from later chunk shows badge');
 assert.equal(calls,2,'same public curator choices reused across title and viewer changes');
 // A title already open refreshes after the browser cache expires when the tab is revisited.
 await render(anime(102),null,null);
 assert.equal(document.querySelector('.editors-choice'),null);
 secondScore=8;
 const realNow=Date.now;
 try {
   Date.now=()=>realNow()+180001;
   Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});
   await act(async()=>{document.dispatchEvent(new Event('visibilitychange'));await new Promise(r=>setTimeout(r,30));});
   assert.ok(document.querySelector('.editors-choice'),'updated curator score appears on an open guest page');
 } finally {Date.now=realNow;}
 console.log('Editor’s choice UI: guest, logged-in visitor, curator-only scores, navigation and AniList-only titles passed');
} finally {if(root) await act(async()=>root.unmount());await vite.close();dom.window.close();}
