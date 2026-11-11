import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Execute the page's actual callbacks with deferred HTTP/image results, not live services.
const page = readFileSync(new URL('../src/MusicPage.jsx', import.meta.url), 'utf8');
function callback(name, end) {
  const start = page.indexOf(`  const ${name} = useCallback(`) + `  const ${name} = useCallback(`.length;
  return page.slice(start, page.indexOf(end, start));
}
const requests = [], imageLoads = [];
const state = { station: { title: 'Moe song', cover: '/moe.jpg' }, art: ['/moe.jpg'], cover: { cover: '/moe.jpg' }, slide: 3, error: '' };
const setter = (key) => (value) => { state[key] = typeof value === 'function' ? value(state[key]) : value; };
const context = vm.createContext({
  Date, encodeURIComponent, setTimeout,
  stationId: 'listenmoe', stationEpoch: { current: 0 },
  station: state.station, isMoe: true, radioUrl: '/api/music/radio?station=listenmoe',
  STATION_KEY: 'test', localStorage: { setItem() {} },
  RADIO_STREAM: 'rad-stream', LISTEN_MOE_STREAMS: ['moe-stream'],
  radio: { playing: () => false, pause() {}, play() {} },
  setStation: setter('station'), setStationId: (value) => { context.stationId = value; },
  setArt: setter('art'), setCover: setter('cover'), setSlide: setter('slide'), setStationError: setter('error'),
  apiJson: (url) => new Promise((resolve, reject) => requests.push({ url, resolve, reject })),
  coverFor: () => ({ cover: '/old-cover.jpg', bannerImage: '/old-banner.jpg' }),
  artChain: (list) => list.filter(Boolean), onePerPicture: (list) => [...new Set(list)],
  tvMode: () => true,
  loadable: (urls, ready) => new Promise((resolve) => imageLoads.push({ ready, resolve })),
});
const evaluate = (code) => vm.runInContext(code, context);
evaluate(`var poll = ${callback('loadStation', '\n  }, [radioUrl, isMoe]);')}\n};`);
evaluate(`var switchToStation = ${callback('switchStation', '\n  }, [stationId]);')}\n};`);
const artStart = page.indexOf('    const title = station?.animeName || station?.anime;');
const artEnd = page.indexOf('\n  }, [stationId, station?.animeName', artStart);
evaluate(`var artwork = () => {${page.slice(artStart, artEnd)}\n};`);

// Start an old station poll and image load before the user changes stations.
context.station = { animeName: 'Old show' };
evaluate('artwork()');
const oldPoll = evaluate('poll()');
const change = evaluate('switchToStation("rad")');
assert.equal(state.station, null);
assert.equal(state.art.length, 0, 'old banner disappears immediately, before new station replies');
assert.equal(state.cover, null);
assert.equal(state.slide, 0);
requests[1].resolve({ station: 'R/a/dio', title: 'New song', animeName: 'New show' });
await change;
requests[0].resolve({ station: 'listen.moe', title: 'Late old song', cover: '/moe.jpg' });
await oldPoll;
imageLoads[0].ready('/old-banner.jpg');
imageLoads[0].resolve(['/old-banner.jpg']);
await Promise.resolve();
assert.equal(state.station.title, 'New song', 'late poll cannot overwrite the selected station');
assert.equal(state.art.length, 0, 'late image cannot restore previous station banner');

// A newly resolved show's art starts a clean rotation, not an append to old station art.
state.art = ['/moe.jpg'];
context.station = state.station;
evaluate('artwork()');
assert.equal(state.art.length, 0);
imageLoads[1].ready('/rad-banner.jpg');
imageLoads[1].resolve(['/rad-banner.jpg']);
await Promise.resolve();
assert.deepEqual(Array.from(state.art), ['/rad-banner.jpg']);

// Rapid switching also ignores stale errors from a superseded selection request.
const firstSwitch = evaluate('switchToStation("listenmoe")');
const secondSwitch = evaluate('switchToStation("rad")');
requests[3].resolve({ station: 'R/a/dio', title: 'Latest song' });
await secondSwitch;
requests[2].reject(new Error('Old station offline'));
await firstSwitch;
assert.equal(state.error, '');
assert.equal(state.station.title, 'Latest song');
console.log('PASS: station changes clear artwork immediately and reject late polls, images and switch errors');
