import React,{useState,useEffect,useRef} from 'react';
import VnRoomBrowser from './VnRoomBrowser.jsx';
import {vnRoomRoutes,vnRoomSelection,vnRoomTitle} from './vn-room-catalog.js';
import {loadClannadRoute} from './clannad-walkthrough.js';
import {loadHigurashiWalkthrough} from './vn-walkthrough.js';
export default function VnRoomLauncher({vnId,placeBase,onChoose,onClose}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const card=useRef(null), live=useRef(true), locked=useRef(false), action=useRef(0);
  useEffect(()=>{
    live.current=true;const previous=document.activeElement;
    const key=e=>{
      if(e.key==='Escape'){e.stopPropagation();if(!locked.current)onClose();}
      if(e.key==='Tab'){
        const buttons=[...card.current.querySelectorAll('button:not(:disabled)')];
        const first=buttons[0],last=buttons.at(-1);
        if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
        else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
      }
    };
    card.current.addEventListener('keydown',key);const node=card.current;
    return()=>{live.current=false;node.removeEventListener('keydown',key);previous?.focus();};
  },[]);
  async function deliver(selection){
    if(locked.current||!live.current)return;
    action.current++;locked.current=true;setBusy(true);
    try{await onChoose(selection);}finally{locked.current=false;if(live.current)setBusy(false);}
  }

  async function start(resume){
    if(locked.current)return;
    const ticket=++action.current;
    setBusy(true);setError('');
    try{
      let routes=vnRoomRoutes(vnId);
      if(vnId==='higurashi')routes=vnRoomRoutes(vnId,(await loadHigurashiWalkthrough()).parts);
      let saved=null;
      if(resume){saved=JSON.parse(localStorage.getItem(`${placeBase}:latest`)||localStorage.getItem(placeBase)||'null');if(!saved)throw Error('No saved place on this device. Choose an episode below.');}
      let route=saved?routes.find(r=>r.id===saved.routeId)||routes.find(r=>r.parts.some(p=>p.videoId===saved.videoId)):routes[0];
      if(!route)throw Error('Saved episode unavailable. Choose where to begin below.');
      if(vnId==='clannad')route={...route,parts:(await loadClannadRoute(route)).parts};
      const index=saved?route.parts.findIndex(p=>p.videoId===saved.videoId):0;
      if(index<0)throw Error('Saved episode unavailable. Choose where to begin below.');
      const selection=vnRoomSelection(vnId,route,index);
      if(saved&&Number.isFinite(saved.seconds)&&saved.seconds>=0)selection.startTime=Math.floor(saved.seconds);
      if(live.current&&ticket===action.current)await deliver(selection);
    }catch(e){if(live.current&&ticket===action.current)setError(e.message||'Episode list unavailable. Please retry.');}finally{if(live.current&&!locked.current)setBusy(false);}
  }
  return <div className="vn-room-launch" role="dialog" aria-modal="true" aria-label="Choose where to begin">
    <div ref={card} className="vn-room-launch-card"><h3>Watch together · {vnRoomTitle(vnId)?.title}</h3><p>Choose where to begin. The room host advances each episode.</p>
      <div className="vn-room-launch-actions"><button autoFocus type="button" disabled={busy} onClick={()=>start(false)}>Start at beginning</button><button type="button" disabled={busy} onClick={()=>start(true)}>Resume saved place</button><button type="button" disabled={busy} onClick={onClose}>Cancel</button></div>
      {busy&&<p role="status">Preparing shared screening…</p>}{error&&<p role="alert">{error}</p>}
      <VnRoomBrowser vnId={vnId} onChoose={deliver} />
    </div>
  </div>;
}
