import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import {io} from 'socket.io-client';
import {vnRoomRoutes,vnRoomSelection} from '../src/vn-room-catalog.js';
mkdirSync('.cache',{recursive:true});
const port=3017, origin='http://localhost:5173';
const server=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,NODE_ENV:'development',PORT:String(port),HOST:'127.0.0.1',PUBLIC_ORIGIN:origin,SESSION_SECRET:'vn-room-fixture-only',SITE_PASSWORD:'vn-room-fixture-only',SESSION_FILE:'.cache/vn-room-test-sessions.json',ANILIST_CACHE_FILE:'.cache/vn-room-test-cache.json',SERVE_FRONTEND:'false'},stdio:['ignore','pipe','pipe']});
let log='';server.stderr.on('data',d=>log+=d);
const sockets=[];
const emit=(s,event,data)=>new Promise((resolve,reject)=>s.timeout(5000).emit(event,data,(err,result)=>err?reject(err):resolve(result)));
const state=(s,predicate)=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{s.off('room:state',listener);reject(Error('State not received'));},5000);
  const listener=r=>{if(predicate(r)){clearTimeout(timer);s.off('room:state',listener);resolve(r);}};s.on('room:state',listener);
});
async function connect(){
  let cookie='';
  const call=async(path,options={})=>{
    const r=await fetch(`http://127.0.0.1:${port}${path}`,{...options,headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json',...options.headers}});
    if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];
    assert.ok(r.ok,`${path} ${r.status}`);return r.json();
  };
  const access=await call('/api/access');
  const unlocked=await call('/api/access/unlock',{method:'POST',headers:{'X-CSRF-Token':access.csrf},body:JSON.stringify({password:'vn-room-fixture-only'})});
  const {ticket}=await call('/api/rooms/ticket',{method:'POST',headers:{'X-CSRF-Token':unlocked.csrf},body:'{}'});
  const s=io(`http://127.0.0.1:${port}`,{transports:['websocket'],auth:{ticket},extraHeaders:{Origin:origin},reconnection:false});sockets.push(s);
  await new Promise((resolve,reject)=>{s.once('connect',resolve);s.once('connect_error',reject);});return s;
}
try{
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Startup timeout '+log)),15000);server.stdout.on('data',d=>{if(d.toString().includes('Crystal Tears API')){clearTimeout(timer);resolve();}});server.once('exit',c=>{clearTimeout(timer);reject(Error(`Server exit ${c}: ${log}`));});});
  const host=await connect(),guest=await connect();
  const created=await emit(host,'room:create',{name:'Host'});const code=created.room.code;
  assert.ok(code);await emit(guest,'room:join',{code,name:'Guest'});
  const routes=vnRoomRoutes('kanon');
  const first={...vnRoomSelection('kanon',routes[1],0),startTime:67};
  let nextState=state(guest,r=>r.selection?.videoId===first.videoId);
  assert.equal((await emit(host,'room:select',first)).ok,true);
  let room=await nextState;
  assert.equal(room.selection.vn.routeId,'nayuki');assert.equal(room.playback.time,67);assert.equal(room.playback.playing,false);
  const revision=room.selection.revision;
  assert.match((await emit(guest,'room:select',vnRoomSelection('kanon',routes[1],1))).error,/Only.*host/);
  assert.match((await emit(guest,'room:playback',{videoId:first.videoId,time:9})).error,/Only.*host/);
  const pb=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('No playback event')),5000);guest.once('room:playback',p=>{clearTimeout(timer);resolve(p);});});
  await emit(host,'room:playback',{videoId:first.videoId,revision,time:90,playing:false,ended:true});
  assert.equal((await pb).ended,true);
  nextState=state(guest,r=>r.selection?.vn?.episode===1);
  await emit(host,'room:select',vnRoomSelection('kanon',routes[1],1));room=await nextState;
  assert.equal(room.playback.time,0);assert.equal(room.playback.playing,false);assert.ok(room.selection.revision>revision);
  assert.match((await emit(host,'room:playback',{videoId:first.videoId,revision,time:400,playing:true})).error,/earlier episode/);
  assert.match((await emit(host,'room:select',{...first,videoId:'fixture0000'})).error,/does not match/);
  const late=await connect();const joined=await emit(late,'room:join',{code,name:'Late guest'});
  assert.equal(joined.room.selection.vn.episode,1);
  assert.equal(joined.room.selection.videoId,routes[1].parts[1].videoId);
  nextState=state(guest,r=>r.selection?.vn?.routeId==='ayu');
  await emit(host,'room:select',vnRoomSelection('kanon',routes.at(-1),7));room=await nextState;
  assert.equal(room.selection.videoId,'ObOieJCLZvI');
  assert.match((await emit(host,'room:select',{...first,vn:{vnId:'kanon',routeId:'ayu',episode:8}})).error,/Invalid/);
  // Generic YouTube selection clears VN context; existing room behaviour remains.
  nextState=state(guest,r=>r.selection?.videoId==='sa-bNRlXH1M');
  await emit(host,'room:select',{type:'youtube',videoId:'sa-bNRlXH1M'});room=await nextState;
  assert.equal(room.selection.vn,undefined);
  console.log('Two-client VN rooms: seed/resume, guest restrictions, manual next, end state, stale playback rejection, late join, route changes and generic-video exit passed');
}finally{for(const s of sockets)s.disconnect();server.kill('SIGTERM');}
