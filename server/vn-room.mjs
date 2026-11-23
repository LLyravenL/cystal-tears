import {validateVnRoomVideo,vnRoomRoutes} from '../src/vn-room-catalog.js';
export async function resolveVnRoomSelection(selection,{clannad,higurashi}){
  const context=validateVnRoomVideo(selection.vn,selection.videoId);
  let routes=vnRoomRoutes(context.vnId);
  if(context.vnId==='higurashi')routes=vnRoomRoutes(context.vnId,(await higurashi()).parts);
  let route=routes.find(r=>r.id===context.routeId);
  if(!route)throw Error('Chapter is not available');
  if(context.vnId==='clannad'&&!route.parts.length)route={...route,parts:(await clannad(route)).parts};
  if(route.parts[context.episode]?.videoId!==selection.videoId)throw Error('Video does not match the VN episode');
  return {...selection,vn:context};
}
