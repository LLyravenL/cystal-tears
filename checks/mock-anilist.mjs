// Test-only upstream substitute. Never imported by the application.
const real=globalThis.fetch;
globalThis.fetch=async(url,options={})=>{
 if(String(url)==='https://anilist.co/api/v2/oauth/token')return Response.json({access_token:'test-server-only-token',expires_in:3600});
 if(String(url)==='https://myanimelist.net/v1/oauth2/token')return Response.json({access_token:'test-mal-server-only-token',refresh_token:'test-mal-refresh-token',expires_in:3600});
 if(String(url)==='https://api.myanimelist.net/v2/users/@me?fields=id,name,picture')return Response.json({id:77,name:'Test MAL Viewer',picture:'https://cdn.myanimelist.net/avatar.jpg'});
 if(String(url)==='https://graphql.anilist.co'){
  const {query}=JSON.parse(options.body);if(/mutation/i.test(query))throw Error('Unexpected mutation');
  if(query.includes('Viewer'))return Response.json({data:{Viewer:{id:42,name:'Test Viewer',avatar:{},statistics:{anime:{count:6}}}}});
  if(query.includes('MediaListCollection'))return Response.json({data:{MediaListCollection:{lists:[{entries:[{id:1,status:'CURRENT',progress:2,score:8,media:{id:5680,title:{english:'K-On!'},episodes:13}}]}]}}});
  return Response.json({data:{test:true}});
 }
 return real(url,options);
};
