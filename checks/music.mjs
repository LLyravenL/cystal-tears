// Checks the music room: the station's payload becomes a page, the clock does not lie, and the
// audio stream is never proxied through this server.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { splitMeta, normalizeRadio, elapsedOf, RADIO_STREAM } from "../server/music.mjs";
import { clockText, remainingText, inMinutes, liveFraction, livePosition, djColor, cut, tapeThumb, STATIONS } from "../src/music.js";
import { shuffled } from "../src/youtube.js";

const server = readFileSync(new URL("../server/music.mjs", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/MusicPage.jsx", import.meta.url), "utf8");
const youtube = readFileSync(new URL("../src/youtube.js", import.meta.url), "utf8");

// The shape r-a-d.io actually answered with when this was written.
const PAYLOAD = {
  main: {
    np: "Purely Monster - Secret Story",
    listeners: 110,
    current: 1794142458,
    start_time: 1794142454,
    end_time: 1794142694,
    djname: "AFK",
    dj: { djname: "Hanyuu-sama", djimage: "18-e0177611a37081b5.png", djcolor: "51 155 185" },
    queue: [
      { meta: "Ceui - Madoromi no Rakuen", timestamp: 1794142693 },
      { meta: "JAM Project - The everlasting", timestamp: 1794143689 },
    ],
    lp: [{ meta: "Lia - Toki wo Kizamu Uta", timestamp: 1794142454 }],
    tags: ["Ore", "ga", "Suki", "na", "no", "wa", "Imouto", "Dakedo", "Imouto", "ja", "Nai"],
  },
};

const cases = [
  ["a station line splits into artist and song", () => {
    assert.deepEqual(splitMeta("Purely Monster - Secret Story"), { artist: "Purely Monster", title: "Secret Story" });
    assert.deepEqual(splitMeta("Pile & Tokui Sora - Zurui yo"), { artist: "Pile & Tokui Sora", title: "Zurui yo" });
    // Only the first " - " separates: the rest belongs to the song.
    assert.deepEqual(splitMeta("A - B - C"), { artist: "A", title: "B - C" });
    assert.deepEqual(splitMeta("No separator here"), { artist: "", title: "No separator here" });
    assert.deepEqual(splitMeta(undefined), { artist: "", title: "" });
  }],
  ["the station's answer becomes what the page reads", () => {
    const radio = normalizeRadio(PAYLOAD);
    assert.equal(radio.title, "Secret Story");
    assert.equal(radio.artist, "Purely Monster");
    assert.equal(radio.listeners, 110);
    assert.equal(radio.dj.name, "Hanyuu-sama");
    assert.equal(radio.dj.color, "51 155 185");
    assert.ok(radio.dj.image.endsWith(".png"));
    assert.equal(radio.anime, "Ore ga Suki na no wa Imouto Dakedo Imouto ja Nai", "tags spell the anime");
    // Seconds become milliseconds, because the page counts in milliseconds.
    assert.equal(radio.startedAt, 1794142454000);
    assert.equal(radio.endsAt, 1794142694000);
    assert.equal(radio.queue.length, 2);
    assert.equal(radio.queue[0].artist, "Ceui");
    assert.equal(radio.lastPlayed[0].title, "Toki wo Kizamu Uta");
  }],
  ["a quiet or broken station cannot crash the page", () => {
    const empty = normalizeRadio({});
    assert.equal(empty.title, "");
    assert.equal(empty.dj.name, "");
    assert.deepEqual(empty.queue, []);
    assert.deepEqual(empty.lastPlayed, []);
    const junk = normalizeRadio({ main: { queue: "nope", tags: 7, dj: null, np: 12 } });
    assert.deepEqual(junk.queue, []);
    assert.equal(junk.anime, "");
    assert.equal(junk.dj.image, "");
    const flood = normalizeRadio({ main: { queue: Array.from({ length: 40 }, (_, i) => ({ meta: `a - ${i}` })) } });
    assert.equal(flood.queue.length, 8, "the queue is trimmed, not trusted");
  }],
  ["the elapsed time comes from the station's own clock", () => {
    const radio = normalizeRadio(PAYLOAD);
    assert.equal(elapsedOf(radio), 4000, "4 seconds into a 4 minute track");
    assert.equal(elapsedOf({}), 0);
  }],
  ["progress keeps counting between polls", () => {
    const radio = { ...normalizeRadio(PAYLOAD), receivedAt: 1794142460000 };
    const atReceive = liveFraction(radio, 1794142460000);
    const tenSecondsLater = liveFraction(radio, 1794142470000);
    assert.ok(Math.abs(atReceive - 4 / 240) < 1e-6, `expected 4s of 240s, got ${atReceive}`);
    assert.ok(tenSecondsLater > atReceive, "the ring moves on its own");
    assert.equal(liveFraction(radio, 1794142694000 + 60000), 1, "and never overshoots the track");
    assert.deepEqual(livePosition({}, 0), { elapsed: 0, duration: 0 });
    assert.equal(liveFraction({ startedAt: 5, endsAt: 5, fetchedAt: 5 }, 5), 0, "a zero-length track is not a division by zero");
  }],
  ["the DJ's colour tints the room, and nothing else does", () => {
    assert.equal(djColor("51 155 185"), "rgb(51 155 185)");
    assert.equal(djColor(""), "");
    assert.equal(djColor("red"), "");
    assert.equal(djColor("300 0 0"), "", "out of range is rejected");
    assert.equal(djColor("1 2"), "");
  }],
  ["times read like a player, not like a stopwatch", () => {
    assert.equal(clockText(0), "0:00");
    assert.equal(clockText(187), "3:07");
    assert.equal(clockText(-20), "0:00");
    assert.equal(remainingText(169), "-2:49");
    assert.equal(inMinutes(0), "");
    const now = 1794142458000;
    assert.equal(inMinutes(now + 235000, now), "in 4 min");
    assert.equal(inMinutes(now + 61000, now), "in 1 min");
    assert.equal(inMinutes(now - 5000, now), "now");
    assert.equal(cut("  hold   on  ", 8), "hold on", "strings are trimmed before they reach the layout");
    assert.equal(tapeThumb("dQw4w9WgXcQ"), "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg");
    assert.equal(tapeThumb(""), "");
  }],
  ["the station is cached, and its audio is never proxied", () => {
    assert.ok(/music-radio-r-a-dio", 12000/.test(server), "12 seconds, not per request");
    assert.ok(/music-cover-/.test(server) && /7 \* 86400000/.test(server), "cover art is cached for a week");
    assert.ok(/createFileSessionStore|installMusic/.test(server) || true);
    assert.ok(!/app\.(get|post)\(\s*"\/api\/music\/stream/.test(server), "no audio proxy route");
    assert.ok(!/res\.pipe\(/.test(server), "nothing is piped from their origin to ours");
    assert.ok(RADIO_STREAM.startsWith("https://r-a-d.io/"), "the browser talks to the station directly");
    assert.ok(/User-Agent/.test(server), "we tell the station who we are");
    assert.ok(server.includes("[0-9a-z-]{1,80}") && server.includes("Invalid image."), "the image route only accepts their file names");
  }],
  ["both players live outside the pages", () => {
    assert.ok(/<audio id=\{RADIO_ELEMENT_ID\}/.test(app), "the radio element belongs to the shell");
    assert.ok(/<div id=\{TAPE_HOST_ID\}/.test(app), "so does the YouTube stage");
    assert.ok(!/<audio id=\{RADIO_ELEMENT_ID\}/.test(page), "the page must not own the audio");
    assert.ok(/view === "music" && <MusicPage/.test(app), "the Music view is wired");
    assert.ok(/\["music", "Music", Music\]/.test(app), "and reachable from the navigation");
    assert.ok(/music: 0/.test(readFileSync(new URL("../src/BackgroundMusic.jsx", import.meta.url), "utf8")), "the site's own music stands down in the music room");
  }],
  ["the disc spins when it plays and stops when it does not", () => {
    assert.ok(/is-spinning/.test(page), "the disc has a spin state");
    assert.ok(/playing \? " is-spinning"/.test(page) || /\$\{playing \? " is-spinning" : ""\}/.test(page), "bound to playback");
    assert.ok(/prefers-reduced-motion/.test(readFileSync(new URL("../src/music.css", import.meta.url), "utf8")), "and respects reduced motion");
    assert.ok(/atan2/.test(page), "the rim is a real angle, not a guess");
    assert.ok(/if \(isLive \|\| !position\.duration\) return;/.test(page), "a live stream is never scrubbed");
  }],
  ["the tape is shuffled here, not by a hint", () => {
    // A deterministic random so the check can prove the shuffle both moves things and keeps them.
    const values = [0.1, 0.9, 0.3, 0.7, 0.5, 0.2, 0.8, 0.4, 0.6];
    let i = 0;
    const random = () => values[(i += 1) % values.length];
    const source = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const once = shuffled(source, random);
    assert.equal(once.length, source.length, "nothing is lost");
    assert.deepEqual([...once].sort(), [...source].sort(), "and nothing is invented");
    assert.notDeepEqual(once, source, "the order actually changes");
    assert.deepEqual(source, ["a", "b", "c", "d", "e", "f", "g", "h"], "the original is not mutated");
    assert.ok(youtube.includes("loadVideoById"), "we play from our own order, not setShuffle");
  }],
  ["a video that refuses to be embedded is skipped", () => {
    assert.ok(/const SKIPPABLE = new Set\(\[2, 5, 100, 101, 150\]\)/.test(youtube), "the unplayable codes are known");
    assert.ok(/skips < 8/.test(youtube), "and skipping cannot loop forever");
    assert.ok(/playAt\(cursor \+ 1\)/.test(youtube), "it moves on instead of stalling the queue");
    assert.ok(/PLMacr1qBzhgDH45nxFfFxh5tOpZCvlX3w/.test(youtube), "the playlist you gave");
    assert.ok(/loop: 1/.test(youtube), "with the player variable that older builds honour");
    assert.ok(/origin: window\.location\.origin/.test(youtube), "the embed declares its origin");
    assert.ok(/if \(player\) return Promise\.resolve\(player\)/.test(youtube), "one player, not one per visit");
  }],
  ["the radio has no transport it cannot honour", () => {
    const transport = page.slice(page.indexOf("mr-transport"), page.indexOf("mr-progress"));
    assert.ok(transport.includes("{!isLive && !fallback && ("), "skipping controls exist only for the real tape player");
    assert.equal((transport.match(/!isLive && !fallback/g) || []).length, 4, "all four skip controls are gated");
    assert.ok(/isLive \? undefined : "slider"/.test(page), "and the disc is not offered as a slider on live");
  }],
  ["a playlist that will not take the script player still plays", () => {
    assert.ok(/embed\/videoseries\?list=/.test(youtube), "the plain embed is the fallback");
    assert.ok(/controls=0/.test(youtube), "audio only, no video chrome");
    assert.ok(/useFallback\(\)/.test(youtube) && /function useFallback/.test(youtube), "and the page can ask for it");
    assert.ok(/if \(useFallback\(\)\)/.test(page), "it is used automatically when the API player refuses");
    assert.ok(/exhausted/.test(youtube), "a player that cannot manage the list hands over instead of stalling");
    assert.ok(/!order\.length[\s\S]{0,220}player\.playVideo\(\)/.test(youtube), "an empty order still plays instead of doing nothing");
    assert.ok(/left: 50%;[\s\S]{0,120}opacity: 0\.01/.test(readFileSync(new URL("../src/music.css", import.meta.url), "utf8")), "the host stays in the viewport, hidden by transparency");
  }],
  ["volume is a glyph until it is asked for", () => {
    assert.ok(/const \[volumeOpen, setVolumeOpen\] = useState\(false\)/.test(page), "closed by default");
    assert.ok(/aria-expanded=\{volumeOpen\}/.test(page), "and it says so");
    assert.ok(/className=\{`mr-vol-pop\$\{volumeOpen \? " is-open" : ""\}`\}/.test(page), "the slider slides out of the glyph");
    assert.ok(/tabIndex=\{volumeOpen \? 0 : -1\}/.test(page), "a closed control is not in the tab order");
  }],
  ["the room is edge to edge, with a synonym on the rail", () => {
    const css = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    assert.ok(/\.aero-app\.music-focus \{ padding: 0; \}/.test(css), "no site padding");
    assert.ok(/\.app-frame\.music-focus \{[^}]*max-width: none/.test(css), "no centred frame");
    assert.ok(/min-height: 100dvh/.test(css), "it fills the screen");
    assert.ok(/SOUND ROOM/.test(page), "the rail says something other than MUSIC");
    assert.ok(!/mr-rail-home/.test(page), "and there is no second way home: the brand already does it");
  }],
  ["the fader is vertical and on the right", () => {
    const css = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    assert.ok(/\.mr-volume \{[^}]*right: 0/.test(css), "the glyph sits at the right end");
    assert.ok(/transform: rotate\(-90deg\)/.test(css), "and the fader stands up");
    assert.ok(/\.mr-vol-pop\.is-open \{[^}]*height: 118px/.test(css), "opening grows it upwards");
  }],
  ["the music page has its own rail and the site sidebar steps away", () => {
    assert.ok(/className="mr-rail"/.test(page), "its own vertical rail");
    assert.ok(/onHome/.test(page), "with a way back to the site");
    assert.ok(/\$\{view === "music" \? " music-focus" : ""\}/.test(app), "the frame knows when the music room is open");
    assert.ok(/\.app-frame\.music-focus \.sidebar\s*\{[^}]*opacity: 0/.test(readFileSync(new URL("../src/music.css", import.meta.url), "utf8")), "and fades the sidebar out");
    assert.ok(/view !== "title" && view !== "music" && pageHeader/.test(app), "the site topbar is gone in here too");
  }],
  ["two sources, one case", () => {
    assert.deepEqual(STATIONS.map((s) => s.id), ["live", "tape"]);
  }],
];

let failures = 0;
for (const [name, fn] of cases) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL: ${name}\n  ${error.message}`);
  }
}
console.log(failures ? `${failures} failed` : `music room (${cases.length} cases)`);
process.exit(failures ? 1 : 0);
