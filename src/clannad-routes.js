// Supplied playlists checked against their YouTube listings. Counts include
// the shared intro. Tomoyo is explicitly bounded before the separate game.
export const CLANNAD_ROUTES = [
  ['baseball','Baseball','PL7xO0C2OoVxsQ7VjJirfmsAWBXkYfwoNh',28],
  ['misae','Misae','PL7xO0C2OoVxv1ALE8Mt-vsNZIX_IgHlPN',16],
  ['fuko-1','Fuko · Ending 1','PL7xO0C2OoVxslm0AvfaLVG-x-OFBsL-0d',46],
  ['fuko-2','Fuko · Ending 2','PL7xO0C2OoVxsO-4G7wcJPSSJ6gRbNIOVt',46],
  ['koumura','Koumura','PL7xO0C2OoVxuOkct0dvK_AQtb4uaa24CT',30],
  ['tomoyo','Tomoyo','PL7xO0C2OoVxtHalfFp9HaO9MWUM370KjL',34],
  ['yukine','Yukine','PL7xO0C2OoVxtlQyX2m5Rj0XGofnAf1nPI',24],
  ['kotomi','Kotomi','PL7xO0C2OoVxumtFaNPIogkUN0s3moKbWC',38],
  ['kyou','Kyou','PL7xO0C2OoVxuhfl_zJD5Jx1NrqybdCBOs',37],
  ['ryou','Ryou','PL7xO0C2OoVxvRZYtZg3VanQuQI4x83lF9',25],
  ['kappei','Kappei','PL7xO0C2OoVxsE2SqXZB-7dYtlz7b1Mezp',22],
  ['mei','Mei','PL7xO0C2OoVxva6D5Pc91dV_58ImT8ceGM',33],
  ['nagisa','Nagisa','PL7xO0C2OoVxslxdIUC6RoFsOQBGyrY7MT',47],
  ['after-story-1','After Story 1','PL7xO0C2OoVxuY5ktx9FR3QWN9-8Q9qdLs',42],
  ['after-story-2','After Story 2','PL7xO0C2OoVxvLie_9GnFQLFISY-nUoTt-',14],
  ['after-story-3','After Story 3','PL7xO0C2OoVxuoZf_jpx0wsxpQkCF_mzjY',31],
  ['sunohara','Sunohara','PL7xO0C2OoVxtQcKGBoqRjnJ7qG-dukMG2',21],
  ['jet-saito','Jet Saito','PL7xO0C2OoVxt9HhNnoD99cJvObZOYs0s8',19],
].map(([id,title,playlistId,count])=>({id,title,playlistId,count,firstVideoId:id.startsWith('after-story-')?'ehfbRT6Ribw':'9OU4UhuNUA8'}));
// Audited original-game prefix. Never pass the mixed source playlist to the
// embed, even when live episode metadata is unavailable.
export const CLANNAD_TOMOYO_PARTS = `9OU4UhuNUA8 18:53
OCkBQFOGEBw 18:17
WBNHtYMxNqw 22:48
IkFN92589w0 20:11
0ZK2o1K03B4 20:16
ccK9cultqfU 20:17
V3Se0-52Phk 23:42
WZ3Sgw34HO0 20:37
I9V7GW8K9X4 20:54
_3mXlR5MmRE 21:36
t4XG5p2mtDg 25:05
XDfuEtYPCjg 20:08
KX_-lvskMBM 18:52
8eiqJ_qIjjA 21:30
PydVTpJcphs 20:29
teun32JT9_I 22:12
J0vznFYtU0A 20:33
0Uo1gwuCKPU 20:38
FGukNIssGp4 21:22
N7akx9hdE5U 23:05
DZYryAPhMyc 22:30
Ucd5dSDrwMk 25:14
rkXaYlnq85w 22:47
4phxsMgdvK0 21:41
4hKHvPKdNxE 23:57
OanHEztQPZ0 24:58
bQ4sK7Re9BA 29:33
goPRF62t0Z8 21:57
wSHJZINAYw4 22:11
9_PGxMWoLuc 20:24
Y8BYZMBVtjw 20:47
Ss5U9o_38kY 25:53
O_nvn8R98tg 19:16
g5wkOkIvLRw 22:03`.split('\n').map((row,i)=>{const [videoId,time]=row.split(' ');return {videoId,title:i?`Tomoyo · Part ${i}`:'Introduction',duration:`0:${time}`};});
export const partSeconds = part => part.duration.split(':').reduce((sum,v)=>sum*60+Number(v),0);
export const clannadRouteSeconds = parts => parts.reduce((sum,p)=>sum+partSeconds(p),0);
export function clannadCollectionSeconds(entries) {
  if (!CLANNAD_ROUTES.every(r=>entries[r.id]?.parts?.length===r.count)) return null;
  const unique = new Map();
  for (const r of CLANNAD_ROUTES) for (const p of entries[r.id].parts) unique.set(p.videoId,p);
  return clannadRouteSeconds([...unique.values()]);
}
