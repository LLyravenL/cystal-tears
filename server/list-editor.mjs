import rateLimit from 'express-rate-limit';
const statuses=new Set(['CURRENT','PAUSED','COMPLETED','PLANNING','DROPPED','REPEATING']);
const validId=v=>Number.isInteger(v)&&v>0&&v<=1000000;
export function installListEditor(app,{csrf,authenticated,anilist,asyncRoute}){
 const limit=rateLimit({windowMs:60000,limit:20,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Too many list requests. Please wait a minute.'}});
 async function current(req,token,user){await new Promise((resolve,reject)=>req.session.reload(e=>e?reject(Object.assign(Error('Session expired. Sign in again.'),{status:401})):resolve()));return req.session.siteAccess===true&&req.session.token===token&&req.session.viewer?.id===user&&Number.isFinite(req.session.tokenExpires)&&Date.now()<req.session.tokenExpires;}
 const mediaQuery='query($id:Int){Media(id:$id,type:ANIME){id isAdult episodes mediaListEntry{id status progress score(format:POINT_10_DECIMAL) repeat notes updatedAt startedAt{year month day} completedAt{year month day}}}}';
 app.get('/api/list-entry/:id',authenticated,limit,asyncRoute(async(req,res)=>{
  const id=Number(req.params.id);if(!validId(id))return res.status(400).json({error:'Invalid anime ID.'});
  const token=req.session.token,user=req.session.viewer.id;const {Media}=await anilist(mediaQuery,{id},token);
  if(!await current(req,token,user))return res.status(401).json({error:'Session changed. Sign in again.'});
  if(!Media||Media.isAdult)return res.status(400).json({error:'This anime cannot be edited here.'});
  res.json({entry:Media.mediaListEntry||null,episodes:Media.episodes,mediaId:id});
 }));
 app.post('/api/list-entry/:id',authenticated,limit,csrf,asyncRoute(async(req,res)=>{
  const id=Number(req.params.id),body=req.body||{},patch=body.changes;
  if(!validId(id)||body.confirmed!==true||!patch||Array.isArray(patch)||typeof patch!=='object'||Object.keys(body).some(k=>!['confirmed','changes','expectedUpdatedAt'].includes(k)))return res.status(400).json({error:'Review the update and explicitly confirm before saving.'});
  const keys=Object.keys(patch);if(!keys.length||keys.some(k=>!['status','progress','score','repeat','notes'].includes(k)))return res.status(400).json({error:'Choose supported fields to update.'});
  if(('status'in patch&&!statuses.has(patch.status))||('progress'in patch&&(!Number.isInteger(patch.progress)||patch.progress<0||patch.progress>100000))||('score'in patch&&(typeof patch.score!=='number'||!Number.isFinite(patch.score)||patch.score<0||patch.score>10||Math.abs(patch.score*10-Math.round(patch.score*10))>1e-7))||('repeat'in patch&&(!Number.isInteger(patch.repeat)||patch.repeat<0||patch.repeat>10000))||('notes'in patch&&(typeof patch.notes!=='string'||patch.notes.length>10000)))return res.status(400).json({error:'Check status, episode count, 0–10 rating (one decimal), rewatch count and notes (maximum 10,000 characters).'});
  const token=req.session.token,user=req.session.viewer.id;
  const {Media}=await anilist(mediaQuery,{id},token);
  if(!Media||Media.isAdult)return res.status(400).json({error:'This anime cannot be edited here.'});
  if(Media.episodes&&patch.progress>Media.episodes)return res.status(400).json({error:`Progress must not exceed ${Media.episodes} episodes.`});
  if(body.expectedUpdatedAt!==undefined&&body.expectedUpdatedAt!==(Media.mediaListEntry?.updatedAt??null))return res.status(409).json({error:'Your entry changed. Reload it before reviewing again.'});
  if(!await current(req,token,user))return res.status(401).json({error:'Session changed or expired. Sign in again before saving.'});
  const vars={mediaId:id},defs=['$mediaId:Int!'],args=['mediaId:$mediaId'];
  for(const key of keys){const name=key==='score'?'scoreRaw':key;vars[name]=key==='score'?Math.round(patch.score*10):patch[key];defs.push(`$${name}:${key==='status'?'MediaListStatus':key==='notes'?'String':'Int'}`);args.push(`${name}:$${name}`)}
  const data=await anilist(`mutation(${defs.join(',')}){SaveMediaListEntry(${args.join(',')}){id status progress score(format:POINT_10_DECIMAL) repeat notes updatedAt startedAt{year month day} completedAt{year month day}}}`,vars,token);
  // Do not retain stale library responses; imports remain exactly as the user configured.
  try{if(await current(req,token,user)){delete req.session.library;req.session.libraryRevision=(req.session.libraryRevision||0)+1;}}catch{}
  res.json({entry:data.SaveMediaListEntry,ok:true});
 }));
}
