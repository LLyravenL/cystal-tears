// Resume playback: the seconds beside each episode's progress fraction, the guards on where it
// resumes from, Bugatti's start parameter, and the theatre-mode string of lights coming off.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  playapiEpisodeDetails, playapiEpisodeProgress, progressDetailFromMessage, progressFromMessage,
  readWatchProgress, readWatchTimes, recordEpisodeProgress, resumeSecondsFor,
} from "../src/watch-progress.js";
import { bugattiEmbedUrl } from "../src/ferrari-url.js";

const PREFIX = "ct-episode-progress-v1:";
const store = () => {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)) };
};
const frame = { contentWindow: {} };
const anilink = {
  origin: "https://anilink.cc", source: frame.contentWindow,
  data: { type: "anilink-player:progress", payload: { position: 615, duration: 1230 } },
};
const cases = [
  ["a player beat carries its seconds as well as its fraction", () =>
    assert.deepEqual(progressDetailFromMessage(anilink, frame, "https://anilink.cc", "anilink"), { fraction: 0.5, time: 615, duration: 1230 })],
  ["the fraction reader still returns just the fraction", () =>
    assert.equal(progressFromMessage(anilink, frame, "https://anilink.cc", "anilink"), 0.5)],
  ["the NovusCloud beat carries its seconds too, as object or JSON text", () =>
    {
      const base = { origin: "https://novuscloud.buzz", source: frame.contentWindow };
      assert.deepEqual(progressDetailFromMessage({ ...base, data: { type: "TIME_UPDATE", currentTime: 615, duration: 1230 } }, frame, "https://novuscloud.buzz", "novus"), { fraction: 0.5, time: 615, duration: 1230 });
      assert.deepEqual(progressDetailFromMessage({ ...base, data: JSON.stringify({ type: "TIME_UPDATE", currentTime: 300, duration: 1200 }) }, frame, "https://novuscloud.buzz", "novus"), { fraction: 0.25, time: 300, duration: 1200 });
    }],
  ["the AniEmbed beat carries its seconds too", () =>
    assert.deepEqual(
      progressDetailFromMessage({ origin: "https://plyr.animex.one", source: frame.contentWindow, data: { source: "aniembed", version: 1, name: "progress", data: { state: { currentTime: 300, duration: 1200 } } } }, frame, "https://plyr.animex.one", "aniembed"),
      { fraction: 0.25, time: 300, duration: 1200 })],
  ["PlayAPI's store gives seconds per episode, fractions through the old reader", () => {
    const storeData = { 597: { show_progress: { s1e4: { season: 1, episode: 4, progress: { watched: 600, duration: 1200 } } } } };
    const event = { origin: "https://playapi.cyou", data: { type: "MEDIA_DATA", data: storeData } };
    assert.deepEqual(playapiEpisodeDetails(event, null, "597"), { 4: { fraction: 0.5, time: 600, duration: 1200 } });
    assert.deepEqual(playapiEpisodeProgress(event, null, "597"), { 4: 0.5 });
  }],
  ["seconds are kept beside the fraction and read back both ways", () => {
    const s = store();
    recordEpisodeProgress("a1", 3, 0.5, s, 615);
    assert.deepEqual(readWatchProgress("a1", s), { 3: 0.5 });
    assert.deepEqual(readWatchTimes("a1", s), { 3: 615 });
    assert.equal(resumeSecondsFor("a1", 3, s), 615);
  }],
  ["a report without seconds keeps the saved position", () => {
    const s = store();
    recordEpisodeProgress("a1", 3, 0.5, s, 615);
    recordEpisodeProgress("a1", 3, 0.6, s);
    assert.deepEqual(readWatchTimes("a1", s), { 3: 615 });
    assert.deepEqual(readWatchProgress("a1", s), { 3: 0.6 });
  }],
  ["older fraction-only entries still show their bar but never resume", () => {
    const s = store();
    s.setItem(PREFIX + "b2", JSON.stringify({ 2: 0.5 }));
    assert.deepEqual(readWatchProgress("b2", s), { 2: 0.5 });
    assert.deepEqual(readWatchTimes("b2", s), {});
    assert.equal(resumeSecondsFor("b2", 2, s), 0);
  }],
  ["barely started and essentially finished episodes start from the top", () => {
    const s = store();
    recordEpisodeProgress("a1", 1, 0.01, s, 10);
    recordEpisodeProgress("a1", 2, 0.97, s, 1400);
    recordEpisodeProgress("a1", 4, 0.95, s, 1300);
    assert.equal(resumeSecondsFor("a1", 1, s), 0);
    assert.equal(resumeSecondsFor("a1", 2, s), 0);
    assert.equal(resumeSecondsFor("a1", 4, s), 0);
    recordEpisodeProgress("a1", 5, 0.02, s, 15);
    assert.equal(resumeSecondsFor("a1", 5, s), 15);
  }],
  ["Bugatti's URL takes the resume position when there is one", () => {
    assert.equal(bugattiEmbedUrl(42671, 1, 1), "https://vidstuck.cc/embed/tv/42671/1/1?branding=CrystalTears&loading=2&back=true");
    assert.equal(bugattiEmbedUrl(42671, 1, 1, 615), "https://vidstuck.cc/embed/tv/42671/1/1?branding=CrystalTears&loading=2&back=true&progress=615");
  }],
  ["theatre mode keeps only the player's own string of lights", () => {
    const css = readFileSync(new URL("../src/christmas-watch.css", import.meta.url), "utf8");
    // Theatre takes every page-wide light system off — bottom string, top ribbon and its
    // dot lights, the decor layer and the rising snow — so only the player's own string
    // around the frame stays and nothing twinkles against it.
    for (const sel of ["#xmas-strand", ".aero-app::before", ".aero-app::after", ".xmas-decor", ".xmas-rise"]) {
      assert.ok(css.includes(`.xmas-theatre ${sel}`), `${sel} hidden in theatre`);
    }
    assert.match(css, /\.xmas-rise \{\s*\n\s*display: none !important;/);
    // The theatre rules sit outside the landscape-only block, so theatre on a phone whose
    // rotation lock failed (still portrait) hides the page lights as well.
    assert.ok(css.indexOf(".xmas-theatre #xmas-strand") < css.indexOf("@media (orientation: landscape)"), "theatre rules apply in any orientation");
    // Ambience mode no longer dims the screen at all; the light pools stay.
    const theme = readFileSync(new URL("../src/christmas-theme.css", import.meta.url), "utf8");
    assert.ok(!theme.includes("rgba(6, 8, 22, 0.25)"), "ambience dim removed");
    assert.match(theme, /\.xmas-ambience \{\s*\n\s*background: transparent;/);
  }],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
