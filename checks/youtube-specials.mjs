// Regression checks for individually selectable YouTube-backed episodes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SPECIAL, bilibiliUrls, megaplayUrl,
  isYouTubeSpecial,
  specialEpisodesSelectable,
  specialEpisodeTotal,
  specialYoutubeId, specialEpisodeWarning,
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
    assert.match(community, /roomSpecial\?\.type !== "megaplay" && !roomSpecial\?\.roomEpisodes && <select aria-label="Room server"/);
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
    assert.equal((app.match(/<BilibiliFrame /g) || []).length, 3, "Both solo orientations and the room share the restricted iframe");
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
    assert.equal(specialEpisodesSelectable(SPECIAL[3313]), false);
    assert.equal(specialYoutubeId(SPECIAL[126891], 1), "");
  }],
  ["Kiko-chan uses all 51 numbered videos from the existing playlist", () => {
    const kiko = SPECIAL[2075];
    assert.equal(kiko.type, "list");
    assert.deepEqual(kiko.ids, [
      "8bzH2st5ilA", "xssaQr-rqhw", "D8-H-qPPNs8", "PV6EIVTd-uk", "WoAFVsc8q2M",
      "6CXE3lKXTbk", "5L_tfUYvFtQ", "UG2u2DZaLzM", "gj_wKulDZww", "6fHFZfcgF_U",
      "EARsaIVS1jA", "hFpF2sDOsxU", "zbmZ3jW_Dm0", "0Pzww5M5Hpw", "SH5f-r3gUpI",
      "S2q4bmCmB8c", "Dl4N5MibVNU", "yyl5KCzKsGw", "kZDZNb5xqys", "T9sMd8J-02w",
      "bKvhBM4Uesk", "mG6scR9Pd_I", "bj85hIHYmfc", "gtCV-Bk4qS0", "wj4VODE2Z_w",
      "Xu7tQHgTvNI", "2_1NjzFk6S4", "HPovwXPSfS8", "ciFhCTooagw", "OOJAYksooQw",
      "dtv5NYkX13c", "eqpY-VgB1Mg", "2eG0goRbjQ4", "xB6JWy5xyik", "aWpCSQea9pE",
      "sdNMzZoOa5c", "3cf_Ickz-Mw", "VqPBGTAmnJY", "j_Q1AKal_FA", "AMYcWOfmfXs",
      "W_TQiitwv48", "TyDvm36TJfU", "ZK7izgZHGaM", "b016m_0CLeY", "7q62OS16Mwk",
      "o_jybETH5jA", "5N6LKvTawwY", "oE4sjEmJhTw", "TDRZo2ZweUE", "XboV6HuDIi0", "UYy2Nmy3U8E",
    ]);
    assert.equal(new Set(kiko.ids).size, 51);
    assert(kiko.ids.every(id => /^[\w-]{11}$/.test(id)));
    assert.equal(specialEpisodeTotal(kiko), 51);
    assert.equal(specialEpisodesSelectable(kiko), true);
    assert.equal(specialYoutubeId(kiko, 1), "8bzH2st5ilA");
    assert.equal(specialYoutubeId(kiko, 2), "xssaQr-rqhw");
    assert.equal(specialYoutubeId(kiko, 24), "gtCV-Bk4qS0");
    assert.equal(specialYoutubeId(kiko, 25), "wj4VODE2Z_w");
    assert.equal(specialYoutubeId(kiko, 47), "5N6LKvTawwY");
    assert.equal(specialYoutubeId(kiko, 51), "UYy2Nmy3U8E");
    assert.equal(specialYoutubeId(kiko, 52), "UYy2Nmy3U8E");
    assert.match(specialEpisodeWarning(kiko,47), /03:07.*03:17/);
    assert.equal(specialEpisodeWarning(kiko,46), "");
    assert.equal(kiko.manualStart, true);
  }],
  ["ordinary anime and Bilibili specials retain episode controls", () => {
    assert.equal(specialEpisodesSelectable(null), true);
    assert.deepEqual(SPECIAL[9391], {type:"bilibili",id:"BV11kJH6XEwj",count:26,note:"Bilibili (fan sub)"}, "Vifam 13 original fallback is restored");
    assert.equal(specialEpisodeTotal(SPECIAL[9391], 0), 26);
    assert.equal(specialEpisodesSelectable(SPECIAL[9391]), true);
    const bilibili = Object.values(SPECIAL).find(entry => entry.type === "bilibili");
    assert.equal(specialEpisodesSelectable(bilibili), true);
  }],
  ["the room part player publishes the selection the server verifies", () => {
    // The server refuses a room:telemetry publish whose animeId/episode differ from the selection it
    // holds. The part player used to send only the part and the clock, so every host beat in a real
    // browser was rejected while a hand-written socket test passed. Guard the payload shape itself.
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    const publishes = app.match(/onPublish\?\.\(\{[^}]*\}\)/g) || [];
    assert.ok(publishes.length > 0, "the part player still publishes something");
    for (const call of publishes)
      for (const field of ["animeId", "episode", "part", "time", "playing"])
        assert.match(call, new RegExp(`\\b${field}\\b`), `publish carries ${field}: ${call}`);
    // Publishing on a fixed beat, not a rebuilt effect: one interval, one early beat.
    assert.match(app, /const first = setTimeout\(publishNow, 300\);/);
    assert.match(app, /const beat = setInterval\(publishNow, 1200\);/);
  }],
  ["a plain video list hands the player a stable id array", () => {
    // specialEpisodeParts() builds a new array per render for a plain list. The room re-renders on
    // every telemetry beat, and the player effect keys on that array: unsynced it rebuilt the YouTube
    // player every beat, restarting the video. The player must keep an identity by content.
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    assert.match(app, /const idsKey = ids\.join\("\|"\);/);
    assert.match(app, /if \(idsRef\.current\.key !== idsKey\) idsRef\.current = \{ key: idsKey, ids \};/);
    assert.match(app, /\}, \[animeId, episode, videoIds, activePart, last, guest\]\);/);
    assert.doesNotMatch(app, /\}, \[animeId, episode, ids, activePart, last, guest\]\);/);
  }],
  ["a guest cannot drive the part player and is offered a join press", () => {
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    assert.match(app, /controls: guest \? 0 : 1/);
    // A blocked autoplay leaves the guest stuck unless there is one press to join.
    assert.match(app, /Click to join playback/);
    // The follow target is the host's clock extrapolated from when it was published, not from now.
    assert.match(app, /target\.serverTime \? Math\.max\(0, \(Date\.now\(\) - target\.serverTime\) \/ 1000\) : 0/);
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
