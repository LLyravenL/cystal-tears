import React, {useEffect,useState} from 'react';
import {vnRoomRoutes,vnRoomTitle,vnRoomArtwork,vnRoomSelection} from './vn-room-catalog.js';
import {loadClannadRoute} from './clannad-walkthrough.js';
import {loadHigurashiWalkthrough} from './vn-walkthrough.js';
import './vn-room.css';
import {CompletionEmblem} from './VnEmblems.jsx';
import {ChevronDown} from 'lucide-react';
export default function VnRoomBrowser({vnId,current,onChoose,isHost=true,ended=false,showHeader=true,collapsible=false}){
  const [routes,setRoutes]=useState(()=>vnRoomRoutes(vnId));
  const [routeId,setRouteId]=useState(current?.routeId||'');
  const [tab,setTab]=useState('routes');
  const [error,setError]=useState(''),[loading,setLoading]=useState(false),[retry,setRetry]=useState(0);
  const [choosing,setChoosing]=useState(false);
  const vn=vnRoomTitle(vnId);
  const singleVideo=vnId==='narcissu'||vnId==='corpse-party';
  const partsOnly=vnId==='hourglass-of-summer';
  const route=routes.find(r=>r.id===routeId)||routes[0];
  useEffect(()=>{setRoutes(vnRoomRoutes(vnId));setRouteId(current?.routeId||'');setTab('routes');setError('');},[vnId]);
  useEffect(()=>{if(current?.routeId){setRouteId(current.routeId);setTab('episodes');}},[current?.routeId,current?.episode]);
  useEffect(()=>{
    let live=true;setError('');setLoading(true);
    const load=async()=>{
      if(vnId==='higurashi'){const value=await loadHigurashiWalkthrough();if(live)setRoutes(vnRoomRoutes(vnId,value.parts));}
      else if(vnId==='clannad'&&route&&!route.parts.length){const value=await loadClannadRoute(route);if(live)setRoutes(old=>old.map(r=>r.id===route.id?{...r,parts:value.parts}:r));}
    };
    load().catch(()=>{if(live)setError('Episode list unavailable. Please retry.');}).finally(()=>{if(live)setLoading(false);});
    return()=>{live=false;};
  },[vnId,route?.id,retry]);
  const choose=async (index,selectedRoute=route)=>{
    setChoosing(true);setError('');
    try{await onChoose(vnRoomSelection(vnId,selectedRoute,index));}catch(e){setError(e.message||'Could not change episode.');}finally{setChoosing(false);}
  };
  const currentRoute=routes.find(r=>r.id===current?.routeId);
  const next=(current?.episode+1)<currentRoute?.parts.length;
  const header=<header style={{backgroundImage:`linear-gradient(90deg,var(--vn-room-paper) 45%,transparent), url('${vnRoomArtwork(vnId)}')`}}><div><small>SHARED SCREENING ROOM</small><h3><CompletionEmblem hourglass={vnId==='hourglass-of-summer'} higurashi={vnId==='higurashi'} corpse={vnId==='corpse-party'} air={vnId==='air'} clannad={vnId==='clannad'} kanon={vnId==='kanon'} littleBusters={vnId==='little-busters'} narcissu={vnId==='narcissu'} /> {vn?.title}</h3><p>{isHost?'Choose an episode for everyone.':'Following the host · browse without changing playback.'}</p></div>{collapsible&&<ChevronDown className="vn-room-chevron" size={19} aria-hidden="true" />}</header>;
  const now=current&&<div className="vn-room-now" role="status">Now watching · {currentRoute?.title||'Loading…'} · Episode {current.episode+1}{ended&&<small>{isHost?'Episode finished · advance when ready.':'Episode finished · waiting for host.'}</small>}{!isHost&&!ended&&<small>Host advances when ready.</small>}</div>;
  const content=<>
    <nav><button type="button" aria-pressed={tab==='routes'} onClick={()=>setTab('routes')}>{vnId==='higurashi'?'Chapters':singleVideo||partsOnly?'Walkthrough':'Routes'}</button><button type="button" aria-pressed={tab==='episodes'} onClick={()=>setTab('episodes')}>{singleVideo?'Video':partsOnly?'Parts':'Episodes'}</button></nav>
    {error&&<p role="alert">{error} <button type="button" onClick={()=>setRetry(n=>n+1)}>Retry</button></p>}
    {loading&&<p role="status">Loading episodes…</p>}{choosing&&<p role="status">Sharing this episode with the room…</p>}
    <ol>{tab==='routes'?routes.map(r=><li key={r.id}><button type="button" aria-current={r.id===route?.id?'true':undefined} onClick={()=>{setRouteId(r.id);setTab('episodes');}}><strong>{r.title}</strong><small>{r.count||r.parts.length||'…'} {singleVideo?'video':partsOnly?'parts':'episodes'}</small></button></li>):route?.parts.map((p,i)=><li key={p.videoId}><button type="button" disabled={!isHost||choosing} aria-current={route.id===current?.routeId&&i===current.episode?'true':undefined} onClick={()=>choose(i)}><strong>{i+1}. {p.title}</strong><small>{p.duration}</small></button></li>)}</ol>
    {isHost&&current&&currentRoute?.parts.length>0&&<button className="vn-room-next" type="button" disabled={!next||choosing} onClick={()=>choose(current.episode+1,currentRoute)}>{next?'Next episode':'End of section · choose another'}</button>}
  </>;
  const className=`vn-room-browser vn-room-${vnId}`;
  if(collapsible) return <details className={`${className} vn-room-collapsible`} aria-label="Shared VN browser">
    <summary>{showHeader&&header}{now}</summary>
    {content}
  </details>;
  return <section className={className} aria-label="Shared VN browser">{showHeader&&header}{now}{content}</section>;
}
