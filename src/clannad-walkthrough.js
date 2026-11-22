import {apiJson} from './network.js';
import {CLANNAD_ROUTES, CLANNAD_TOMOYO_PARTS, clannadRouteSeconds} from './clannad-routes.js';
const memory = {tomoyo:{parts:CLANNAD_TOMOYO_PARTS,seconds:clannadRouteSeconds(CLANNAD_TOMOYO_PARTS)}};
const pending = new Map();
export function validClannadRoute(route,value) {
  if(value?.playlistId!==route.playlistId||value?.count!==route.count||value?.parts?.length!==route.count)return false;
  const ids=new Set();
  for(const p of value.parts){if(!/^[\w-]{11}$/.test(p.videoId)||ids.has(p.videoId)||!/^\d+:[0-5]\d:[0-5]\d$/.test(p.duration)||/tomoyo after|side stories/i.test(p.title))return false;ids.add(p.videoId);}
  return value.seconds>0&&value.seconds===clannadRouteSeconds(value.parts);
}
export function cachedClannadRoutes(){
  for(const r of CLANNAD_ROUTES){if(memory[r.id])continue;try{const entry=JSON.parse(localStorage.getItem(`ct-clannad-${r.id}-v1`));if(Date.now()-entry.at<86400000&&validClannadRoute(r,entry.data))memory[r.id]=entry.data;}catch{}}
  return {...memory};
}
export function loadClannadRoute(route){
  if(memory[route.id])return Promise.resolve(memory[route.id]);
  if(!pending.has(route.id))pending.set(route.id,apiJson(`/api/vn/walkthrough/clannad/${route.id}`,{timeout:45000}).then(data=>{if(!validClannadRoute(route,data))throw Error('Incomplete route metadata');memory[route.id]=data;try{localStorage.setItem(`ct-clannad-${route.id}-v1`,JSON.stringify({at:Date.now(),data}));}catch{}return data;}).finally(()=>pending.delete(route.id)));
  return pending.get(route.id);
}
