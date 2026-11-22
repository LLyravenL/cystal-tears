// Public playlist metadata only; playback remains the official YouTube embed.
export const HIGURASHI_PLAYLIST = 'PLOxBDkucq83n_EfBEXF4vCD6DdX-wocH-';
const HOSTS = ['https://inv.nadeko.net', 'https://invidious.nerdvpn.de'];
export function formatPartDuration(seconds) {
  return `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds % 3600 / 60)).padStart(2,'0')}:${String(seconds % 60).padStart(2,'0')}`;
}
export async function loadHigurashiWalkthrough({ fetchImpl = fetch, hosts = HOSTS } = {}) {
  for (const host of hosts) {
    try {
      const byIndex = new Map();
      let total = 0;
      for (let page = 1; page <= 8; page++) {
        const response = await fetchImpl(`${host}/api/v1/playlists/${HIGURASHI_PLAYLIST}?page=${page}`, {
          signal: AbortSignal.timeout(10000), headers: { Accept: 'application/json' },
        });
        if (!response.ok) throw Error('Playlist unavailable');
        const body = await response.json();
        if (body.playlistId !== HIGURASHI_PLAYLIST) throw Error('Wrong playlist');
        total = Number(body.videoCount);
        if (!Number.isInteger(total) || total < 203 || total > 2000) throw Error('Incomplete playlist count');
        const before = byIndex.size;
        for (const video of body.videos || []) {
          if (!Number.isInteger(video.index) || video.index < 0 || video.index >= total) continue;
          if (!/^[\w-]{11}$/.test(video.videoId) || !Number.isSafeInteger(video.lengthSeconds) || video.lengthSeconds <= 0) continue;
          byIndex.set(video.index, video);
        }
        if (byIndex.size === total && Array.from({length:total},(_,i)=>byIndex.has(i)).every(Boolean)) {
          const videos = [...byIndex.values()].sort((a,b)=>a.index-b.index);
          if (new Set(videos.map(v=>v.videoId)).size !== total) throw Error('Repeated videos');
          const parts = videos.map(v => ({
            videoId: v.videoId,
            title: String(v.title || `Part ${v.index + 1}`).replace(/^Higurashi Hou\s*\|\s*/i,'').slice(0,180),
            duration: formatPartDuration(v.lengthSeconds),
          }));
          return { playlistId: HIGURASHI_PLAYLIST, parts, seconds: videos.reduce((n,v)=>n+v.lengthSeconds,0), count: total };
        }
        if (byIndex.size === before) throw Error('Pagination stopped early');
      }
    } catch { /* Another metadata host may have the complete playlist. */ }
  }
  throw Object.assign(Error('The complete playlist is temporarily unavailable. Playback is still available.'), {status:503});
}

export function installVnWalkthrough(app, { cached, asyncRoute }) {
  app.get('/api/vn/walkthrough/higurashi', asyncRoute(async (_req,res) => {
    try {
      const data = await cached('vn-higurashi-walkthrough-v1', 6*3600000, () => loadHigurashiWalkthrough());
      res.json(data);
    } catch {
      res.status(503).json({error:'The complete playlist is temporarily unavailable. Playback is still available.'});
    }
  }));
}
