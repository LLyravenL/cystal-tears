import assert from 'node:assert/strict';
import { episodeArt, anilistEpisodeItems } from '../server/episode-art.mjs';
const entry = (title, thumbnail = 'https://images.crunchyroll.com/episode.jpg') => ({title, thumbnail, url: 'https://crunchyroll.com/watch/test'});
assert.deepEqual(anilistEpisodeItems({streamingEpisodes:[entry('Finale'),entry('Episode 0'),entry('Episode 3'),entry('Episode 2 - Start'),entry('Episode 2 - Duplicate'),entry('Episode 1','javascript:bad')]},2).map(e=>e.number),[2]);
const original = global.fetch;
try {
  global.fetch = async () => { throw Error('TVmaze must not delay available AniList pictures'); };
  const result = await episodeArt(21,{episodes:12},{anilist:async (query,variables)=>{
    assert.match(query,/Media\(idMal:\$id,type:ANIME\)/);
    assert.deepEqual(variables,{id:21});
    return {Media:{id:21,idMal:21,streamingEpisodes:[entry('Episode 2 - Two'),entry('Episode 1 - One')]}};
  }});
  assert.deepEqual(result.items.map(e=>e.number),[1,2]);
  assert.equal(result.sources[0].name,'AniList');
  // With no title to search, the existing fallback returns safely without network.
  const empty = await episodeArt(21,{}, {anilist:async()=>({Media:{id:1,idMal:999,streamingEpisodes:[entry('Episode 1')]}})});
  assert.equal(empty.items.length,0,'another MAL identity must not supply episode pictures');
  const outage = await episodeArt(21,{}, {anilist:async()=>{throw Error('busy');}});
  assert.equal(outage.providers.anilist,'temporarily unavailable');
} finally { global.fetch = original; }
console.log('AniList episode artwork: exact identity, numbering, ordering, deduplication and fallback passed');
