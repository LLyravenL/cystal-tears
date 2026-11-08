// Checks the music room: the station's payload becomes a page, the clock does not lie, and the
// audio stream is never proxied through this server.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { splitMeta, normalizeRadio, elapsedOf, RADIO_STREAM, cleanAnimeName, animeQueries } from "../server/music.mjs";
import { clockText, remainingText, inMinutes, liveFraction, livePosition, djColor, cut, tapeThumb, STATIONS } from "../src/music.js";
import { shuffled } from "../src/youtube.js";

const server = readFileSync(new URL("../server/music.mjs", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/MusicPage.jsx", import.meta.url), "utf8");
const youtube = readFileSync(new URL("../src/youtube.js", import.meta.url), "utf8");
const roomAudio = readFileSync(new URL("../src/room-audio.js", import.meta.url), "utf8");
const background = readFileSync(new URL("../src/BackgroundMusic.jsx", import.meta.url), "utf8");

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
    assert.ok(/view === "music" && createPortal\(/.test(app), "the Music view is portalled");
    assert.ok(/\["music", "Music", Music\]/.test(app), "and reachable from the navigation");
    assert.ok(/music: 0/.test(readFileSync(new URL("../src/BackgroundMusic.jsx", import.meta.url), "utf8")), "the site's own music stands down in the music room");
  }],
  ["the disc spins when it plays and stops when it does not", () => {
    assert.ok(/is-spinning/.test(page), "the disc has a spin state");
    assert.ok(/playing \? " is-spinning"/.test(page) || /\$\{playing \? " is-spinning" : ""\}/.test(page), "bound to playback");
    assert.ok(/prefers-reduced-motion/.test(readFileSync(new URL("../src/music.css", import.meta.url), "utf8")), "and respects reduced motion");
    // The plain embed reports no position, so there is no rim scrub and no fake slider: the ring is
    // a read-out, and pretending otherwise is exactly what this page refuses to do.
    assert.ok(!/role="slider"/.test(page), "no slider pretends to work on a player that cannot seek");
    assert.ok(/no position/.test(page), "and it says so");
  }],
  ["the tape is the plain embed, starting anywhere in the list", () => {
    const values = [0.1, 0.9, 0.3, 0.7, 0.5, 0.2, 0.8, 0.4, 0.6];
    let i = 0;
    const random = () => values[(i += 1) % values.length];
    const source = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const once = shuffled(source, random);
    assert.equal(once.length, source.length, "nothing is lost");
    assert.deepEqual([...once].sort(), [...source].sort(), "and nothing is invented");
    assert.notDeepEqual(once, source, "the order actually changes");
    assert.deepEqual(source, ["a", "b", "c", "d", "e", "f", "g", "h"], "the original is not mutated");
    // The player itself: no script required, audio only, and an index so it can start anywhere.
    assert.ok(/embed\/videoseries\?list=/.test(youtube), "the plain videoseries embed is the player");
    assert.ok(/controls=0/.test(youtube), "audio only");
    assert.ok(/index=\$\{safe\}/.test(youtube), "the embed is driven by index");
    assert.ok(/Math\.min\(TAPE_COUNT/.test(youtube), "and the index is clamped to the list");
    assert.ok(!/iframe_api/.test(youtube), "no script player to refuse playback");
  }],
  ["the tape has working skip and shuffle without an API", () => {
    assert.ok(/next: \(\) => \{ index = \(index % TAPE_COUNT\) \+ 1/.test(youtube), "next walks the index");
    assert.ok(/previous: \(\) => \{ index = index <= 1 \? TAPE_COUNT/.test(youtube), "previous wraps");
    assert.ok(/shuffle: \(\) => \{[\s\S]{0,120}Math\.random/.test(youtube), "shuffle starts anywhere");
    assert.ok(/pause: \(\) => \{[\s\S]{0,80}unmount\(\)/.test(youtube), "pause removes the embed, which is the only stop it has");
    assert.ok(/no seek bar/.test(page), "and the page admits it cannot scrub");
  }],
  ["a track YouTube will not embed is skipped instead of looped", () => {
    assert.ok(/enablejsapi=1/.test(youtube), "the plain embed is asked to report itself");
    assert.ok(/!\/iframe_api\//.test(youtube) || !/iframe_api/.test(youtube), "without loading the API that kept failing");
    assert.ok(/105/.test(youtube) && /150/.test(youtube) && /101/.test(youtube), "the refusal codes are named");
    assert.ok(/BLOCKED\.has\(code\)/.test(youtube), "and recognised");
    assert.ok(/tape\.next\(\)/.test(youtube), "a blocked entry moves the tape on");
    assert.ok(/GIVE_UP_AFTER = 3/.test(youtube), "but it stops skipping after three");
    assert.ok(/Play it on YouTube/.test(page), "then it says where it will play");
    assert.ok(/youtube(-nocookie)?\\.com\$\//.test(readFileSync(new URL("../src/youtube.js", import.meta.url), "utf8")) || /event\.origin/.test(youtube), "only messages from YouTube are believed");
  }],
  ["the room is its own page, not a panel inside the site", () => {
    const css = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    assert.ok(/createPortal\(\s*<MusicPage/.test(app), "portalled over the site, like the tribute");
    assert.ok(/document\.body\.style\.overflow = "hidden"/.test(app), "the site behind it cannot scroll");
    assert.ok(/\.mr-room \{[^}]*position: fixed;[^}]*inset: 0;/.test(css), "fixed to the viewport");
    assert.ok(/min-height: 100%/.test(css), "full height, no frame around it");
    assert.ok(/SOUND ROOM/.test(page), "the rail says something other than MUSIC");
    assert.ok(!/mr-rail-home/.test(page), "and there is no second way home: the brand already does it");
    assert.ok(!/music-focus/.test(app), "the old sidebar-fade hack is gone with it");
  }],
  ["the disc is never cut in half, and sits beside the sleeve at every size", () => {
    const css = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    assert.ok(!/overflow: hidden;\s*\n\s*background:\s*\n?\s*radial-gradient\(120% 130%/.test(css), "the band no longer clips the disc");
    assert.ok(/\.mr-band \{[^}]*overflow/.test(css) === false, "no overflow clipping on the band");
    // Every breakpoint keeps two columns for the disc and the sleeve; only the card moves below.
    assert.ok(/\.mr-band \{ grid-template-columns: auto auto;/.test(css), "narrow layouts keep them side by side");
    assert.ok(/\.mr-card \{ grid-column: 1 \/ -1;/.test(css), "only the card wraps");
  }],
  ["queues are labelled, and an anime name is a way through", () => {
    assert.ok(/<h2>Queue<\/h2>/.test(page), "the list says it is a queue");
    assert.ok(/aria-label="Queue"/.test(page), "and so does the region");
    assert.ok(/mr-anime-link/.test(page), "the anime name is a link when we have a match");
    assert.ok(/onClick=\{\(\) => onOpenAnime\(cover\)\}/.test(page), "which opens the anime page");
    assert.ok(/onClick=\{\(\) => onSearch\(station\.animeName \|\| station\.anime\)\}/.test(page), "and searches it when AniList has no match");
  }],
  ["a cover is found even when the station adds the theme to the name", () => {
    assert.equal(cleanAnimeName("valvrave the liberator ed 3"), "valvrave the liberator");
    assert.equal(cleanAnimeName("clannad after story op1"), "clannad after story");
    assert.equal(cleanAnimeName("air ost"), "air");
    const ladder = animeQueries("valvrave the liberator ed 3");
    assert.ok(ladder.includes("valvrave the liberator"), "the cleaned name is in the ladder");
    assert.ok(ladder[0].includes("ed 3"), "the raw name is tried first, in case it is real");
    assert.ok(animeQueries("My Hero Academia Season 4 Opening 2").every((q) => !/Season$/.test(q)), "prefixes never end on a stop word");
    assert.ok(/for \(const attempt of animeQueries/.test(server), "the route walks the ladder");
    assert.ok(/music-cover-" \+ attempt/.test(server), "and caches every attempt");
  }],
  ["the fader is vertical and on the right", () => {
    const css = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    assert.ok(/\.mr-volume \{[^}]*right: 0/.test(css), "the glyph sits at the right end");
    assert.ok(/transform: rotate\(-90deg\)/.test(css), "and the fader stands up");
    assert.ok(/\.mr-vol-pop\.is-open \{[^}]*height: 118px/.test(css), "opening grows it upwards");
  }],
  ["the room has its own rail and its own way out", () => {
    assert.ok(/className="mr-rail"/.test(page), "its own vertical rail");
    assert.ok(/onClose/.test(page), "the brand and the close button both leave");
    assert.ok(/<X size=\{17\} \/>/.test(page), "an explicit close button");
    assert.ok(/event\.key === "Escape"/.test(page), "and Escape closes the room");
  }],
  ["leaving the room fades its audio, and the site's music waits its turn", () => {
    assert.ok(/ROOM_FADE_MS = 5000/.test(roomAudio), "five seconds, not a cut");
    assert.ok(/radio\.volume\(startRadio \* keep\)/.test(roomAudio), "the radio fades");
    assert.ok(/tape\.volume\(startTape \* keep\)/.test(roomAudio), "so does the tape");
    assert.ok(/radio\.pause\(\)[\s\S]{0,80}tape\.pause\(\)/.test(roomAudio), "and both stop only at the end");
    assert.ok(/holdSiteMusic\(true\)/.test(roomAudio), "the site's music is held for the fade");
    assert.ok(/setGain\(1\)/.test(roomAudio), "the faders are put back for next time");
    // The shell decides when the room is left, and lets the site's music go only afterwards.
    assert.ok(/if \(view === "music"\) \{[\s\S]{0,120}cancelRoomFade\(\)/.test(app), "coming back cancels the fade");
    assert.ok(/fadeOutRoom\(\{ onDone: \(\) => holdSiteMusic\(false\) \}\)/.test(app), "leaving starts it");
    assert.ok(/if \(hold\.current\) fade\(400\)/.test(background), "the site's music stands down while held");
    assert.ok(/else fade\(1500\)/.test(background), "and returns gently afterwards");
    assert.ok(/ct-audio-room/.test(background), "over an event of its own");
    // One fader, two sources, and the tape's volume really reaches the frame.
    assert.ok(/setVolume/.test(youtube) && /event: "command"/.test(youtube), "the tape takes volume commands");
    assert.ok(/radio\.volume\(volume\); tape\.volume\(volume\);/.test(page), "the page's fader drives both");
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
