// Regression checks for individually selectable YouTube-backed episodes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SPECIAL, bilibiliUrls, megaplayUrl,
  isYouTubeSpecial,
  specialEpisodesSelectable,
  specialEpisodeTotal,
  specialYoutubeId,
} from "../src/specials.js";

const mumako = SPECIAL[19533];
const expected = ["IWvuVVU8t5s", "0gwgXPmmFqU", "u4Ljs9caI_U"];
const cases = [
  ["Twins Hinahima alone uses MegaPlay's MAL route in solo and rooms", () => {
    const special = SPECIAL[60521];
    assert.equal(special.type, "megaplay");
    assert.equal(special.note, "Jesko");
    assert.equal(megaplayUrl(special, 1, "sub"), "https://megaplay.buzz/stream/mal/60521/1/sub");
    assert.equal(megaplayUrl(special, 2, "dub"), "https://megaplay.buzz/stream/mal/60521/2/dub");
    assert.equal(megaplayUrl(SPECIAL[9391], 1, "sub"), "");
    assert.equal(specialEpisodesSelectable(special), true);
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    assert.equal((app.match(/src = megaplayUrl\(special, episode, variant\)/g) || []).length, 2);
    assert.doesNotMatch(app.match(/const PROVIDERS = \{[\s\S]*?\n\};/)[0], /megaplay/i);
    const community = readFileSync(new URL("../src/Community.jsx", import.meta.url), "utf8");
    assert.match(community, /roomSpecial\?\.type !== "megaplay" && <select aria-label="Room server"/);
    assert.match(community, /roomSpecial\?\.type === "megaplay"\) && <select aria-label="Room audio"/);
  }],
  ["Bilibili iframe cannot open popups or navigate the parent on player clicks", () => {
    const component = readFileSync(new URL("../src/BilibiliFrame.jsx", import.meta.url), "utf8");
    const sandbox = component.match(/sandbox="([^"]*)"/)[1].split(/\s+/).sort();
    assert.deepEqual(sandbox, ["allow-presentation", "allow-same-origin", "allow-scripts"]);
    assert.match(component, /<a className="bilibili-native-link"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
    assert.ok(component.indexOf('</iframe>') === -1);
    assert.match(component, /referrerPolicy="no-referrer" \/>\s*<a/);
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    assert.equal((app.match(/<BilibiliFrame /g) || []).length, 2, "Solo and room players share the restricted iframe");
  }],
  ["Bilibili uses a manual-start embed and selected native multipart link", () => {
    assert.deepEqual(bilibiliUrls(SPECIAL[9391], 3), {
      embed:"https://player.bilibili.com/player.html?bvid=BV11kJH6XEwj&page=3&autoplay=0",
      watch:"https://www.bilibili.com/video/BV11kJH6XEwj/?p=3"
    });
    assert.ok(bilibiliUrls(SPECIAL[9391], 99).watch.endsWith("?p=26"));
    assert.ok(bilibiliUrls(SPECIAL[19899], 4).watch.endsWith("?p=4"));
    assert.ok(bilibiliUrls(SPECIAL[19899], -1).watch.endsWith("?p=1"));
    assert.equal(bilibiliUrls(SPECIAL[19533], 1), null);
  }],
  ["Fujiko Fujio A no Mumako keeps the three supplied videos in episode order", () => {
    assert.equal(mumako.type, "list");
    assert.deepEqual(mumako.ids, expected);
  }],
  ["episode numbers 1, 2 and 3 select their own YouTube video", () => {
    assert.deepEqual([1, 2, 3].map((episode) => specialYoutubeId(mumako, episode)), expected);
  }],
  ["the special advertises exactly three selectable episodes", () => {
    assert.equal(specialEpisodeTotal(mumako, 1), 3);
    assert.equal(specialEpisodesSelectable(mumako), true);
    assert.equal(isYouTubeSpecial(mumako), true);
  }],
  ["stale episode numbers cannot produce an empty YouTube iframe", () => {
    assert.equal(specialYoutubeId(mumako, 0), expected[0]);
    assert.equal(specialYoutubeId(mumako, 4), expected[2]);
    assert.equal(specialYoutubeId(mumako, "2"), expected[1]);
  }],
  ["single videos and playlists keep their existing non-episode behavior", () => {
    assert.equal(specialEpisodesSelectable(SPECIAL[126891]), false);
    assert.equal(specialEpisodesSelectable(SPECIAL[2075]), false);
    assert.equal(specialYoutubeId(SPECIAL[126891], 1), "");
  }],
  ["ordinary anime and Bilibili specials retain episode controls", () => {
    assert.equal(specialEpisodesSelectable(null), true);
    assert.deepEqual(SPECIAL[9391], {type:"bilibili",id:"BV11kJH6XEwj",count:26,note:"Bilibili (fan sub)"}, "Vifam 13 original fallback is restored");
    assert.equal(specialEpisodeTotal(SPECIAL[9391], 0), 26);
    assert.equal(specialEpisodesSelectable(SPECIAL[9391]), true);
    const bilibili = Object.values(SPECIAL).find(entry => entry.type === "bilibili");
    assert.equal(specialEpisodesSelectable(bilibili), true);
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try {
    fn();
    console.log("ok   -", name);
  } catch (error) {
    failed++;
    console.log("FAIL -", name, "\n     ", error.message);
  }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
