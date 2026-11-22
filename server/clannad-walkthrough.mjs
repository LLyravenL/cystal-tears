import {CLANNAD_ROUTES, CLANNAD_TOMOYO_PARTS, clannadRouteSeconds} from '../src/clannad-routes.js';
const hosts = ['https://inv.nadeko.net','https://invidious.nerdvpn.de'];
const duration = n => `${Math.floor(n/3600)}:${String(Math.floor(n%3600/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;
export function validateClannadParts(route, parts) {
  if (!Array.isArray(parts) || parts.length!==route.count) throw Error('Incomplete route');
  if (new Set(parts.map(p=>p.videoId)).size!==parts.length) throw Error('Repeated episode');
  for (const p of parts) if (!/^[\w-]{11}$/.test(p.videoId) || !/^\d+:[0-5]\d:[0-5]\d$/.test(p.duration) || /tomoyo after|side stories/i.test(p.title) || !/^Clannad\s+Pt\./i.test(p.title)) throw Error('Invalid original-game episode');
  return {playlistId:route.playlistId,parts:parts.map(p=>({...p,title:p.title.replace(/^Clannad\s+Pt\.\s*\d+\s*\(/i,'').replace(/\)$/,'')})),count:parts.length,seconds:clannadRouteSeconds(parts)};
}
export async function loadClannadRoute(route, fetchImpl=fetch) {
  if (route.id==='tomoyo') return {playlistId:route.playlistId,parts:CLANNAD_TOMOYO_PARTS,count:34,seconds:clannadRouteSeconds(CLANNAD_TOMOYO_PARTS)};
  // These supplied lists all fit on one YouTube page (<100 entries).
  try {
    const response=await fetchImpl(`https://www.youtube.com/playlist?list=${route.playlistId}`,{signal:AbortSignal.timeout(12000)});
    if (!response.ok) throw Error('Unavailable');
    const html=await response.text();
    const match=html.match(/(?:var\s+ytInitialData\s*=\s*|window\["ytInitialData"\]\s*=\s*)(\{.*?\});/s);
    if (!match) throw Error('Missing playlist');
    const videos=[];
    const walk=node=>{if(!node||typeof node!=='object')return;if(node.playlistVideoRenderer){const v=node.playlistVideoRenderer;videos.push({videoId:v.videoId,title:(v.title?.runs||[]).map(r=>r.text).join('')||v.title?.simpleText||'',duration:(v.lengthText?.simpleText||'').split(':').length===2?`0:${v.lengthText.simpleText}`:v.lengthText?.simpleText});return;}for(const val of Object.values(node))if(typeof val==='object')Array.isArray(val)?val.forEach(walk):walk(val);};
    walk(JSON.parse(match[1]));
    return validateClannadParts(route,videos);
  } catch { /* Public metadata mirror fallback, never a playback proxy. */ }
  for(const host of hosts)try{
    const res=await fetchImpl(`${host}/api/v1/playlists/${route.playlistId}?page=1`,{signal:AbortSignal.timeout(10000)});
    if(!res.ok)continue;const data=await res.json();
    if(data.playlistId!==route.playlistId||data.videoCount!==route.count)continue;
    const videos=[...(data.videos||[])].sort((a,b)=>a.index-b.index);
    if(!videos.every((v,i)=>v.index===i&&Number.isSafeInteger(v.lengthSeconds)&&v.lengthSeconds>0))continue;
    return validateClannadParts(route,videos.map(v=>({videoId:v.videoId,title:v.title,duration:duration(v.lengthSeconds)})));
  }catch{}
  throw Error('Route episode metadata temporarily unavailable');
}
export function installClannadWalkthrough(app,{cached,asyncRoute}) {
  app.get('/api/vn/walkthrough/clannad/:route',asyncRoute(async(req,res)=>{
    const route=CLANNAD_ROUTES.find(r=>r.id===req.params.route);
    if(!route)return res.status(404).json({error:'Unknown route'});
    try{res.json(await cached(`vn-clannad-${route.id}-v1`,6*3600000,()=>loadClannadRoute(route)));}
    catch{res.status(503).json({error:'Episode list temporarily unavailable. Use the embedded playlist controls or retry.'});}
  }));
}
