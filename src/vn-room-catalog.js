import { VISUAL_NOVELS, EXTRA_WALKTHROUGHS, walkthroughDuration, formatWalkthroughDuration } from './visual-novels.js';
import { AIR_ROUTES } from './air-walkthrough.js';
import { KANON_ROUTES } from './kanon-walkthrough.js';
import { LITTLE_BUSTERS_ROUTES } from './little-busters-walkthrough.js';
import { CLANNAD_ROUTES, CLANNAD_TOMOYO_PARTS } from './clannad-routes.js';
export const vnRoomTitle = id => [...VISUAL_NOVELS,...EXTRA_WALKTHROUGHS].find(v=>v.id===id);
export const vnRoomArtwork = id => ({air:'/vn/art/air-cast.webp',clannad:'/vn/art/clannad-spring.webp',kanon:'/vn/art/kanon-winter.jpg'}[id] || vnRoomTitle(id)?.cover);

export function vnRoomRoutes(id, higurashiParts=[]) {
  if(id==='air')return AIR_ROUTES;
  if(id==='kanon')return KANON_ROUTES;
  if(id==='little-busters')return LITTLE_BUSTERS_ROUTES;
  if(id==='clannad')return CLANNAD_ROUTES.map(r=>({...r,parts:r.id==='tomoyo'?CLANNAD_TOMOYO_PARTS:[]}));
  if(id==='higurashi'){
    const chapters=[];
    for(const part of higurashiParts){const title=part.title.replace(/^Higurashi Hou\s*\|\s*/i,'').split(/[「『]/)[0].trim()||'Additional episodes';let chapter=chapters.find(c=>c.title===title);if(!chapter){chapter={id:`chapter-${chapters.length+1}`,title,parts:[]};chapters.push(chapter);}chapter.parts.push(part);}
    return chapters;
  }
  const vn=vnRoomTitle(id);
  return vn?[{id:'walkthrough',title:'Walkthrough',parts:vn.walkthroughParts||[{videoId:vn.firstVideoId,title:vn.title,duration:formatWalkthroughDuration(walkthroughDuration(vn))}]}]:[];
}
// Only small, bounded catalogue references travel over the socket, never client
// supplied artwork URLs, HTML, playlist URLs, or hundreds of episode records.
export function normalizeVnRoomContext(value) {
  if(!value || !vnRoomTitle(value.vnId))throw Error('Unknown visual novel');
  const {vnId,routeId,episode}=value;
  if(!Number.isInteger(episode)||episode<0)throw Error('Invalid VN episode');
  if(vnId==='higurashi'){
    if(!/^chapter-[1-9]\d?$/.test(routeId)||episode>1000)throw Error('Invalid chapter');
  }else{
    const route=vnRoomRoutes(vnId).find(r=>r.id===routeId);
    if(!route||episode >= (route.count||route.parts.length))throw Error('Invalid VN route or episode');
  }
  return {vnId,routeId,episode};
}
export function vnRoomSelection(vnId,route,episode=0){
  const part=route.parts[episode];
  if(!part)throw Error('Episode list is not available yet');
  return {type:'youtube',title:vnRoomTitle(vnId).title,videoId:part.videoId,vn:normalizeVnRoomContext({vnId,routeId:route.id,episode})};
}

export function validateVnRoomVideo(context,videoId){
  const vn=normalizeVnRoomContext(context);
  const route=vnRoomRoutes(vn.vnId).find(r=>r.id===vn.routeId);
  if(route?.parts.length&&route.parts[vn.episode]?.videoId!==videoId)throw Error('Video does not match the VN episode');
  return vn;
}
