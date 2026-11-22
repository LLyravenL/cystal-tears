// Audited supplied Steam longplay, in playlist order (37 entries).
// https://youtube.com/playlist?list=PLgnytL3WtfyfMNJ6UxQBpQbpT9tYfVBfa
export const KANON_PLAYLIST = 'PLgnytL3WtfyfMNJ6UxQBpQbpT9tYfVBfa';
const rows = `zx9h5hZyjt4 0:06:19
4TqsPQFPU2Q 0:45:01
lFBnlfQBojg 1:44:32
4soDbvpWtF4 1:09:39
AOLhT98TILQ 1:21:47
mPDB1nkbehs 1:08:07
xvdzSAJEUDQ 0:56:39
k9PrjDOD3gY 1:40:57
z-3-EfxIIao 1:19:06
jDfs7B0VSRA 1:46:05
UcvxuiOcuzw 1:33:12
20apg8ROZJo 1:45:47
4c2jrhHnKQA 1:24:18
RSXsw-dNvoQ 1:10:48
gmg8SX6Zyno 1:39:54
NFiPt_qfMAQ 1:21:42
0pwETiH5Sd0 1:33:19
EPWy0gQi7VA 1:39:29
awMRjNMvB0A 1:46:39
rqEjGMuXvgg 1:41:12
j_mSd5tbv9s 1:40:07
5Mj96Yq40F8 2:05:09
birI7ZzWeVs 1:43:06
EWldvtHDd6A 1:57:34
hIhW8IN3Q0Q 1:25:57
xHUV1wuFTnE 1:25:49
sDaXlUZwleo 0:50:38
zHUF6kx9XIU 1:11:17
RmDxZVtxQW0 0:43:29
223flp9Fh_I 1:57:14
XOzHD7fcOIY 1:25:50
k2Ksq3QT1Z4 1:50:56
_6QoyGZD0yM 1:42:41
9pRPbhl6z84 1:31:12
sKBdvbhWEE0 1:09:02
e0Mg_VOexok 0:54:11
ObOieJCLZvI 0:40:42`.split('\n').map(row => { const [videoId,duration]=row.split(' '); return {videoId,duration}; });
const seconds = parts => parts.reduce((sum,p)=>sum+p.duration.split(':').reduce((s,v)=>s*60+Number(v),0),0);
export const KANON_ROUTES = [
  ['prologue','Prologue',0,1], ['nayuki','Nayuki Minase',1,7],
  ['shiori','Shiori Misaka',7,14], ['makoto','Makoto Sawatari',14,20],
  ['mai','Mai Kawasumi',20,28], ['sayuri','Sayuri Kurata · Mini-route',28,29],
  ['ayu','Ayu Tsukimiya',29,37],
].map(([id,title,start,end]) => {
  const parts=rows.slice(start,end).map((p,i)=>({...p,title:id==='prologue'?'Prologue and Intro':`${title} · ${i+1 === end-start && id!=='sayuri'?'Ending':`Part ${i+1}`}`}));
  return {id,title,parts,count:parts.length,seconds:seconds(parts),firstVideoId:parts[0].videoId};
});
export const KANON_TOTAL_SECONDS = seconds(rows);
