// Supplied commentary playlist, all 51 visible uploads in their source order.
// Mixed-route sessions remain intact and are named explicitly below.
export const LITTLE_BUSTERS_PLAYLIST = 'PLDhu-FAjc0t437h9yLFZMXP4Dvt5TcRjm';
const rows = `4iaplz-w0U8 2:18:33
OBArBTI2H4g 2:28:04
qRa-l31AZpA 2:29:57
lskV1C16eq4 2:22:41
dSWteBfE6Nk 2:20:39
d6_1o7uMRzA 2:21:28
Jjycsvke7ew 2:19:22
tFi-gwJKJH4 2:10:35
drKPrjzzAVk 2:27:48
IHV8b0UP6Nk 2:23:33
qtyALXkzGrM 2:21:46
VY3uvHP9Wh8 2:13:49
W0jj38o80Jo 2:24:20
KRl4ZdyZ2DE 2:28:58
Z8cTqS0lMMU 2:28:35
Eqxg8ogTZB0 2:27:02
tkOGrwe5gvw 2:31:21
rA1NqS3cml0 2:29:08
xA3I0mMsaN4 2:11:09
UlEtI41n5pI 2:33:11
fZGXMm1J6tQ 2:23:04
fwq_R7i6jS8 3:03:11
lIlFp3858Ws 2:16:58
59CSKTLUO9c 2:40:18
1qqb5O6aVZA 2:17:07
b1Xlv7T4dXk 2:23:12
Q37wTXF-fug 2:34:13
kysClXBEmDg 2:17:16
kt9clEtOqfY 2:21:41
xwGADtm9zMw 2:28:56
T_CJXfU4RzE 2:44:17
LoNn-9bD-gs 2:22:47
9P-PTyW5jjA 2:12:36
Xfcc5LkM89E 2:32:36
pTnrsdjrOsQ 2:35:45
knf6m1hsCRg 2:21:30
37OfnTCo8K0 2:12:50
nT0LbLy7g8M 2:21:55
RwcB7nZGnJQ 2:07:23
QzaC09Wf_j8 2:28:06
0YHD9XpvaA4 2:33:21
QAJD9p6tOX0 2:13:55
1O4-aSFFwXI 2:09:02
moLzpVervb0 2:16:22
cQm9qWNqfUE 2:23:26
iwp8RoWcQbE 2:19:20
6gF3ooX6l5w 2:03:03
ULbJ0Ql8Hcw 2:14:46
Oa-b_QMmvYM 2:20:13
lzqNQn29fFM 2:50:17
eR5w3t0Jydw 1:03:44`.split('\n').map(row=>{const [videoId,duration]=row.split(' ');return {videoId,duration};});
const seconds = parts => parts.reduce((sum,p)=>sum+p.duration.split(':').reduce((s,v)=>s*60+Number(v),0),0);
const mixed = {
  15:'Kurugaya · Baseball explained',
  38:'Kanata / Muscle Sensation / Kurugaya’s true ending',
  42:'Kanata / Sasami', 45:'Sasami / Saya',
  50:'Baka Riki / Kud’s alternative ending', 51:'Kud’s alternative ending',
};
export const LITTLE_BUSTERS_ROUTES = [
  ['common','Common route',0,7], ['komari','Komari',7,9], ['rin-1','Rin 1',9,13],
  ['kurugaya','Kurugaya',13,17], ['mio','Mio',17,22], ['haruka','Haruka',22,27],
  ['kudryavka','Kudryavka',27,31], ['rin-2','Rin 2',31,33], ['refrain','Refrain',33,37],
  ['kanata','Kanata · mixed sessions',37,42], ['sasami','Sasami · mixed sessions',42,45],
  ['saya','Saya',45,49], ['extras','Alternative endings',49,51],
].map(([id,title,start,end])=>{
  const parts=rows.slice(start,end).map((p,i)=>({...p,title:`${String(start+i+1).padStart(2,'0')} · ${mixed[start+i+1] || title}`}));
  return {id,title,parts,count:parts.length,seconds:seconds(parts),firstVideoId:parts[0].videoId};
});
export const LITTLE_BUSTERS_TOTAL_SECONDS = seconds(rows);
