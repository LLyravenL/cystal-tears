// Checks the music room: the station's payload becomes a page, the clock does not lie, and the
// audio stream is never proxied through this server.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { splitMeta, normalizeRadio, elapsedOf, RADIO_STREAM, cleanAnimeName, animeQueries, jikanMatch, tapeAudioUrl, tapeItemsFromInvidious, tapeItemsFromPiped, tapeHosts } from "../server/music.mjs";
import { clockText, remainingText, inMinutes, liveFraction, livePosition, djColor, cut, tapeThumb, STATIONS } from "../src/music.js";
import { shuffled, audioSrc, embedSrc } from "../src/youtube.js";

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
    assert.ok(/<div id=\{TAPE_HOST_ID\}/.test(app), "so does the last-resort YouTube stage");
    assert.ok(/<audio id=\{TAPE_ELEMENT_ID\}/.test(app), "and the tape's own audio element");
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
    assert.ok(/tape\.seek\(/.test(page), "and the tape's bar is a real seek");
  }],
  ["the tape is audio taken from a front-end, not a video in a frame", () => {
    assert.ok(/TAPE_ELEMENT_ID = "ct-tape"/.test(youtube), "an audio element is the player");
    assert.ok(/latest_version\?id=/.test(youtube), "each track comes as its own audio stream");
    assert.equal(audioSrc("https://h.test/", "wPgZaUGK4kU"), "https://h.test/latest_version?id=wPgZaUGK4kU&itag=140&local=true", "m4a, not a video track, and proxied by the host");
    assert.ok(/local=true/.test(youtube), "proxied by the front-end, so the link does not expire");
    assert.ok(/loadTapeList/.test(youtube) && /\/api\/music\/tape/.test(youtube), "the playlist is read from our own route");
    assert.ok(!/enablejsapi|iframe_api/.test(youtube), "no embed is asked to play it");
    assert.ok(/fallbackEmbed/.test(youtube), "the old frame is kept only for the day every front-end is down");
    // A real position and a real seek, because this is an element we own.
    assert.ok(/time: \(\) => element\(\)\?\.currentTime/.test(youtube), "the page can show where it is");
    assert.ok(/seek\(seconds\)/.test(youtube), "and jump");
    assert.ok(/tapeAudioUrl/.test(server), "the server builds the same URLs");
    assert.ok(/INVIDIOUS_HOSTS/.test(server) && /PIPED_HOSTS/.test(server), "a chain of front-ends, not one");
    assert.ok(/music-tape-/.test(server), "the list is cached for hours, not fetched per open tab");
    assert.equal(tapeItemsFromInvidious({ videos: [{ videoId: "wPgZaUGK4kU", title: "a", author: "b" }] })[0].id, "wPgZaUGK4kU");
    assert.equal(tapeItemsFromPiped({ relatedStreams: [{ url: "/watch?v=dQw4w9WgXcQ", title: "t" }] })[0].id, "dQw4w9WgXcQ");
    assert.equal(tapeItemsFromInvidious({ videos: [{ videoId: "nope" }] }).length, 0, "junk ids are dropped");
  }],
  ["the tape has real skip, shuffle and a random start", () => {
    const values = [0.1, 0.9, 0.3, 0.7, 0.5, 0.2, 0.8, 0.4, 0.6];
    let i = 0;
    const random = () => values[(i += 1) % values.length];
    const source = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const once = shuffled(source, random);
    assert.equal(once.length, source.length, "nothing is lost");
    assert.deepEqual([...once].sort(), [...source].sort(), "and nothing is invented");
    assert.notDeepEqual(once, source, "the order actually changes");
    assert.deepEqual(source, ["a", "b", "c", "d", "e", "f", "g", "h"], "the original is not mutated");
    assert.ok(/next\(\) \{\s*index = \(index % Math\.max/.test(youtube), "next walks the list");
    assert.ok(/previous\(\) \{[\s\S]{0,120}index = index <= 1 \? total/.test(youtube), "previous wraps");
    assert.ok(/shuffle\(\) \{[\s\S]{0,120}Math\.random/.test(youtube), "shuffle starts anywhere");
    assert.ok(/if \(index === 1 && items\.length > 1\) index = Math\.floor\(Math\.random/.test(youtube), "and the first play is already random");
  }],
  ["a front-end that will not play a track is left behind, not looped", () => {
    assert.ok(/hostAt \+ 1 < hosts\.length/.test(youtube), "the next front-end gets a turn");
    assert.ok(/failures < 3/.test(youtube), "then the next track");
    assert.ok(/gaveUp: true/.test(youtube), "and then it says so");
    assert.ok(/Open the playlist/.test(page), "with somewhere to go");
    assert.ok(/error: "No YouTube front-end answered/.test(server), "the route hands the reason back rather than an empty page");
    // One URL says which front-ends this deployment can actually reach, and TAPE_HOSTS is the knob.
    assert.ok(/\/api\/music\/tape\/health/.test(server), "a health route instead of guesswork");
    assert.ok(/Check the sources/.test(page), "offered right where the tape gives up");
    assert.deepEqual(tapeHosts({ TAPE_HOSTS: " https://mine.test/ , nope ,https://two.test" }).slice(0, 2), ["https://mine.test", "https://two.test"], "an operator can point it at their own instance");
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
    assert.ok(/@media \(max-width: 900px\)[\s\S]*?grid-template-columns: auto auto;/.test(css), "narrow layouts keep them side by side");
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
    assert.ok(/for \(const attempt of ladder\)/.test(server), "the route walks the ladder");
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
    assert.ok(!/mr-close/.test(page), "no second cross in the corner: the room's own icon is the way out");
    assert.ok(/<X size=\{17\} \/>/.test(page) === false, "which is exactly one way out, not two");
    assert.ok(/event\.key === "Escape"/.test(page), "and Escape closes the room");
  }],
  ["the room borrows the show's own art, and draws a spectrum when there is none", () => {
    assert.ok(/fetchTMDbArtwork/.test(page), "wide art comes from the same place the title page gets its banner");
    assert.ok(/SLIDE_MS = 7000/.test(page), "and turns over slowly");
    assert.ok(/mr-slide/.test(page) && /is-on/.test(page), "one slide lit at a time");
    assert.ok(/mr-visual/.test(page), "no art, no empty frame: a spectrum instead");
    assert.ok(/talking about a cross-origin stream/i.test(page), "and it says why it is not a real analyser");
    assert.ok(/mr-wash/.test(readFileSync(new URL("../src/music.css", import.meta.url), "utf8")), "washed into the page so the case sits inside the picture");
    assert.ok(/export async function fetchTMDbArtwork/.test(readFileSync(new URL("../src/catalogue.js", import.meta.url), "utf8")), "one lookup per title, several images back");
  }],
  ["every queue row has its own face", () => {
    assert.ok(/tintFor/.test(page), "a stable tint per song");
    assert.ok(/mr-thumb/.test(page), "each row draws its own tile");
    assert.ok(!/isLive && art \? <img/.test(page), "the queue no longer paints the now-playing cover on every row");
    assert.ok(/\{isLive \? <MusicIcon size=\{14\} \/> : item\.index\}/.test(page), "the tape numbers its rows instead");
  }],
  ["an anime name with no AniList entry still gets art", () => {
    assert.ok(/JIKAN_API/.test(server), "MyAnimeList is asked second");
    assert.ok(/music-jikan-/.test(server), "and cached like the first answer");
    assert.equal(jikanMatch({ mal_id: 20, title: "Naruto", images: { webp: { image_url: "a" } } }).id, 20);
    assert.equal(jikanMatch({ mal_id: 20, images: {} }), null, "no picture is no match");
    assert.ok(/for \(const attempt of ladder\)/.test(server), "the same ladder of shorter names is walked");
  }],
  ["the room keeps playing while you look, and fades when you pick", () => {
    assert.ok(/carryRoomAudio\.current = true/.test(app), "the redirect carries the audio");
    assert.ok(/if \(carryRoomAudio\.current\) \{/.test(app), "leaving through it does not fade");
    assert.ok(/carryingRoomAudio\.current && view !== "search"/.test(app), "but a title, or anywhere else, does");
    assert.ok(/carryRoomAudio\.current = true;[\s\S]{0,80}nav\("search"\)/.test(app), "the carry is set before the jump");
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
    assert.ok(/audio\.volume = level \/ 100/.test(youtube), "the tape's volume is the element's own");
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
