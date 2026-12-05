import assert from 'node:assert/strict';
import { reconcileProfileImports, removeProfileImports } from '../src/profile-imports.js';
import { inMyList } from '../src/local-tracking.js';
import { getAniListId } from '../src/id-mapper.js';

for (const provider of ['anilist', 'mal']) {
  const ani = getAniListId(5114);
  const row = (mal, score, id = mal) => ({ score, progress: 9, media: { id: provider === 'mal' ? mal : id, idMal: mal, title: { english: `Anime ${mal}` }, coverImage: { large:'https://example.test/cover.jpg' } } });
  const library = [row(5114, 8, ani), row(23,7), row(24,10), row(25,6.9), row(26,0)];
  const before = {
    [ani]: { idMal:5114, idAniList:ani, status:'PAUSED', score:0, progress:3, notes:'keep me', scoreSource:'local', manualAdded:false },
    23: { idMal:23, status:'COMPLETED', score:1, progress:7, notes:'more notes' },
    27: { idMal:27, title:'Manual', manualAdded:true, status:'CURRENT', score:1 },
    28: { idMal:28, title:'Legacy heart' },
    29: { idMal:29, status:'CURRENT', score:9, myListExcluded:true },
  };
  const first = reconcileProfileImports(before,library,provider);
  assert.equal(first.count,3,`${provider}: import rated 7 through 10 including tracked entries`);
  assert(inMyList(first.list[ani]));
  assert.equal(first.list[ani].notes,'keep me');
  assert.equal(first.list[ani].score,0,'do not overwrite local score');
  assert.equal(first.list[ani].progress,3,'do not overwrite local progress');
  assert.equal(first.list[ani].idAniList,ani,'use AniList ID, not MAL ID');
  assert.equal(first.list[23].notes,'more notes');
  assert.equal(first.list[24].isImported,true);
  assert.equal(first.list[25],undefined);
  assert.equal(before[ani].isImported,undefined,'do not mutate local state');
  const disabled = removeProfileImports(first.list,provider);
  assert.equal(disabled.count,3);
  assert.equal(inMyList(disabled.list[ani]),false);
  assert.equal(disabled.list[ani].notes,'keep me');
  assert.equal(disabled.list[24],undefined);
  assert(inMyList(disabled.list[27]),'manual heart remains');
  assert(inMyList(disabled.list[28]),'legacy heart remains');
  const second = reconcileProfileImports(disabled.list,library,provider);
  assert.equal(second.count,3,`${provider}: reimport previously tracked items`);
  assert(inMyList(second.list[ani]));
  assert.equal(second.list[ani].notes,'keep me');
  const changed = reconcileProfileImports(second.list,[row(5114,6,ani),row(23,9),row(30,7)],provider);
  assert.equal(changed.list[ani].isImported,false,'drop import membership when score falls below 7');
  assert.equal(changed.list[ani].notes,'keep me');
  assert.equal(changed.list[23].importedScore,9);
  assert.equal(changed.list[30].isImported,true,'newly rated title imported on refresh');
  assert.equal(changed.list[24],undefined,'removed provider entry is removed');
  assert.strictEqual(reconcileProfileImports(changed.list,[row(5114,6,ani),row(23,9),row(30,7)],provider).list,changed.list,'stable results do not write repeatedly');
  const excluded = reconcileProfileImports({29:before[29]},[row(29,8)],provider);
  assert.equal(inMyList(excluded.list[29]),false,'automatic refresh respects explicit exclusions');
  const restored = reconcileProfileImports(excluded.list,[row(29,8)],provider,{restoreExcluded:true});
  assert(inMyList(restored.list[29]), 'explicit re-import restores qualifying exclusions');
  assert.equal(restored.list[29].score,9, 'restoring preserves tracking');
}
// A MAL number matching an unrelated AniList-keyed record must not overwrite it.
const clash = { 123: { idAniList:123, idMal:456, status:'PAUSED', notes:'unrelated' } };
const imported = reconcileProfileImports(clash,[{score:8,media:{id:900001,idMal:123,title:{english:'New'}}}], 'anilist');
assert.equal(imported.list[123].notes,'unrelated');
assert.equal(imported.list[900001].idMal,123);
assert.equal(imported.list[900001].idAniList,900001);
const blocked = reconcileProfileImports({...clash,900001:{idMal:999}},[{score:8,media:{id:900001,idMal:123}}],'anilist');
assert.equal(blocked.skippedConflict,1);
assert.equal(blocked.list[123].notes,'unrelated');
const mixed = {1:{idMal:1,isImported:true,importProvider:'mal'}, 2:{idMal:2,isImported:true,importProvider:'anilist'}};
assert.deepEqual(Object.keys(removeProfileImports(mixed,'anilist').list),['1']);
assert.equal(reconcileProfileImports(mixed,[{score:9,media:{id:2,idMal:1}}],'anilist').list[1].importProvider,'mal','other provider imports remain untouched');
assert.equal(inMyList({status:'CURRENT',score:0,isImported:true}),true);
assert.equal(inMyList({status:'CURRENT',score:0,isImported:true,myListExcluded:true}),false);
console.log('Profile imports: both providers, tracked reimport, refresh, identity, exclusions and non-destructive removal passed');
