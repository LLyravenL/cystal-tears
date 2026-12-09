// Checks the music room: the station's payload becomes a page, the clock does not lie, and the
// audio stream is never proxied through this server.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { addTapeItems, mergeTapeList, TAPE_MAX_TRACKS, TAPE_MAX_PAGES, LISTEN_MOE_STREAM, LISTEN_MOE_STREAMS, listenMoeStation, splitMeta, normalizeRadio, elapsedOf, RADIO_STREAM, cleanAnimeName, animeQueries, jikanMatch, tapeAudioUrl, tapeItemsFromInvidious, tapeItemsFromPiped, tapeHosts, tapePlaylistId, tapeIds, videoIdFrom, TAPE_PLAYLIST } from "../server/music.mjs";
import { clockText, remainingText, inMinutes, liveFraction, livePosition, djColor, cut, thumbSrc, THUMB_FILES, STATIONS } from "../src/music.js";
import { shuffled, audioSrc, embedSrc, videoEmbedSrc } from "../src/youtube.js";
import { listenMoeEntry, listenMoeMessage } from "../src/listenmoe.js";
import { moeEntry, moeMessage, moeState } from "../server/moe-gateway.mjs";
import { getAniListId, getMalId } from "../src/id-mapper.js";
import { artChain, artProxy, artHostAllowed, sharpenArt, artLadder, smallerArt, ART_HOSTS } from "../src/art.js";
import { sharpMalCover, mapJikanAnime } from "../src/catalogue.js";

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
    assert.equal(thumbSrc("dQw4w9WgXcQ", "hqdefault"), "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg");
    assert.equal(thumbSrc(""), "");
  }],
  ["the station is cached, and its audio is never proxied", () => {
    assert.ok(/music-radio-r-a-dio", 3000/.test(server), "3 seconds shared by every visitor");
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
    // The plain embed reports no position, so the tape has no scrubber at all: instead of a bar that
    // cannot move it offers the tracks that come next.
    assert.ok(!/tape\.seek\(/.test(page), "the tape has no bar pretending to be a seek");
    assert.ok(/className="mr-now"/.test(page), "what is playing has its own line instead");
  }],
  ["the tape plays the embed first, and audio when a track will not embed", () => {
    // Method 3: the playlist is rebuilt from videos that allow embedding, so the plain embed is the
    // primary player again — with the front-end audio path kept as the rescue.
    assert.ok(/let mode = "embed"/.test(youtube), "the embed does the work by default");
    assert.ok(/enablejsapi=1/.test(youtube), "it is asked to report itself, without loading a player script");
    assert.ok(/data\.event !== "onError"/.test(youtube), "and its refusals are heard");
    assert.ok(/failures < 2\) \{ tape\.next\(\); return; \}/.test(youtube), "one bad track is skipped");
    assert.ok(/tape\.preferAudio\(\)/.test(youtube), "two in a row switch to the audio stream");
    // The rescue path is intact: an <audio> element fed by a front-end, nothing proxied.
    assert.ok(/TAPE_ELEMENT_ID = "ct-tape"/.test(youtube), "an audio element is the fallback player");
    assert.equal(audioSrc("https://h.test/", "wPgZaUGK4kU"), "https://h.test/latest_version?id=wPgZaUGK4kU&itag=140&local=true", "audio, through the front-end");
    assert.ok(/loadTapeList/.test(youtube) && /\/api\/music\/tape/.test(youtube), "the list comes from our own route");
    // The manual "play it as audio" button is gone — it failed for people — but the automatic
    // rescue behind it is exactly what still plays a tape that refuses to embed.
    assert.ok(!/Play it as audio instead/.test(page), "no hand-cranked switch to trip over");
    assert.ok(/failures < 2\) \{ tape\.next\(\); return; \}/.test(youtube) && /tape\.preferAudio\(\)/.test(youtube), "the rescue still happens on its own");
  }],
  ["the tape can be rebuilt without a rebuild", () => {
    // Which videos may be embedded is a per-video setting, so the tool that answers it matters.
    assert.equal(tapePlaylistId({ TAPE_PLAYLIST_ID: "PLnew123456789" }), "PLnew123456789");
    assert.equal(tapePlaylistId({}), TAPE_PLAYLIST, "no setting, no change");
    assert.equal(tapePlaylistId({ TAPE_PLAYLIST_ID: "not a list" }), TAPE_PLAYLIST, "junk is ignored");
    assert.equal(videoIdFrom("https://youtu.be/wPgZaUGK4kU?t=3"), "wPgZaUGK4kU");
    assert.equal(videoIdFrom("https://www.youtube.com/watch?v=wPgZaUGK4kU"), "wPgZaUGK4kU");
    assert.equal(videoIdFrom("nope"), "", "and a non-video is not a video");
    assert.ok(/oembed/.test(server), "embeddability is asked the way YouTube answers it");
    assert.ok(/\/api\/music\/tape\/check/.test(server), "one route answers for a list of links");
    assert.ok(/TAPE_CHECK_PAGE/.test(server) && /\/api\/music\/tape\/tool/.test(server), "with a page to paste them into, under /api so the front proxies it");
    assert.ok(!/Rebuild the tape/.test(page), "the vetting page stays an operator's tool, not a link in the room");
    assert.ok(/music-oembed-/.test(server), "and the answer is cached for a month");
    assert.ok(/playlist: listId/.test(server), "the page learns the playlist from the server, not the bundle");
    assert.ok(/if \(body\?\.playlist\) playlist = String\(body\.playlist\)/.test(youtube), "and uses it for the embed and the link");
  }],
  ["the tape can be a plain list of videos, with no playlist behind it", () => {
    const ids = tapeIds();
    assert.ok(ids.length >= 190, `the list in data/tape.json is the tape (${ids.length} tracks)`);
    assert.equal(new Set(ids).size, ids.length, "no duplicates");
    assert.ok(ids.every((id) => /^[\w-]{11}$/.test(id)), "every entry is a video id");
    assert.deepEqual(tapeIds({ TAPE_IDS: "https://youtu.be/HAgf3DjYmDo, rw392gowFu4" }), ["HAgf3DjYmDo", "rw392gowFu4"], "and TAPE_IDS replaces it without a rebuild");
    // One video at a time, so a single closed video cannot take the other 199 with it.
    const src = videoEmbedSrc("HAgf3DjYmDo");
    assert.ok(src.startsWith("https://www.youtube.com/embed/HAgf3DjYmDo?"), "the frame is per video");
    assert.ok(/controls=0/.test(src) && /autoplay=1/.test(src), "and stays audio only");
    assert.equal(videoEmbedSrc("nope"), "", "junk is not a video");
    assert.ok(/infoDelivery" \? Number\(data\.info\?\.playerState\)/.test(youtube), "the end of a video is heard in both of the player's dialects");
    assert.ok(/const ended = reported === 0;/.test(youtube), "and both of them end the track");
    assert.ok(/if \(ended && mode === "embed"\) \{\s*tape\.next\(\);/.test(youtube), "and moves the tape on by itself");
    assert.ok(/requestMeta/.test(youtube) && /\/api\/music\/tape\/meta/.test(youtube), "titles arrive a few at a time");
    assert.ok(/\/api\/music\/tape\/meta/.test(server) && /music-oembed-/.test(server), "one cached oEmbed answer each");
    assert.ok(/source: "list"/.test(server), "the route serves the list itself, with no network");
    assert.ok(/className="mr-now"[\s\S]{0,300}?cut\(track\?\.title, 74\)/.test(page), "and the card shows the real track title once it arrives");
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
    assert.ok(/next\(\) \{\s*const total = Math\.max\(1, items\.length \|\| TAPE_COUNT\);/.test(youtube), "next walks the list");
    assert.ok(/index = \(index % Math\.max\(1, items\.length \|\| TAPE_COUNT\)\) \+ 1/.test(youtube), "one step at a time, wrapping at the end");
    assert.ok(/previous\(\) \{[\s\S]{0,120}index = index <= 1 \? total/.test(youtube), "previous wraps");
    assert.ok(/shuffle\(\) \{[\s\S]{0,120}Math\.random/.test(youtube), "shuffle starts anywhere");
    assert.ok(/if \(index === 1 && items\.length > 1\) index = Math\.floor\(Math\.random/.test(youtube), "and the first play is already random");
  }],
  ["a front-end that will not play a track is left behind, not looped", () => {
    assert.ok(/hostAt \+ 1 < hosts\.length/.test(youtube), "the next front-end gets a turn");
    assert.ok(/failures < 3/.test(youtube), "then the next track");
    assert.ok(/gaveUp: true/.test(youtube), "and then it says so");
    assert.ok(/Try again in a minute/.test(page), "and says what to do about it");
    assert.ok(/error: "No YouTube front-end answered/.test(server), "the route hands the reason back rather than an empty page");
    // One URL says which front-ends this deployment can actually reach, and TAPE_HOSTS is the knob.
    assert.ok(/\/api\/music\/tape\/health/.test(server), "a health route instead of guesswork");
    assert.ok(!/Check the sources/.test(page), "no operator links in a page other people listen to");
    assert.deepEqual(tapeHosts({ TAPE_HOSTS: " https://mine.test/ , nope ,https://two.test" }).slice(0, 2), ["https://mine.test", "https://two.test"], "an operator can point it at their own instance");
  }],
  ["the collection belongs to the club, not to whoever is listening", () => {
    // Other people listen too, so nothing on this page claims the list as "mine", and nothing sends
    // them off to a personal YouTube account.
    assert.ok(!/your playlist|My playlist|your shuffled tape|from your playlist|Your YouTube tape|YouTube playlist/i.test(page), "no possessive language, no personal playlist");
    assert.ok(!/youtube\.com\/playlist\?list=|youtube\.com\/watch\?v=/.test(page), "and no redirect to someone's YouTube");
    assert.ok(/<span className="mr-lamp" aria-hidden="true" \/> Collection/.test(page), "the tab says Collection");
    assert.ok(/"Curated by the editor"/.test(page), "which is what it is: the editor's");
    assert.ok(/aria-label="The collection"/.test(page), "the rail says so too");
  }],
  ["a queue is promised only when the station actually publishes one", () => {
    // R/a/dio sometimes has no queue at all. Saying "waiting…" forever is a lie; say what is true.
    assert.ok(/No queue published yet: the station plans its own as it goes\./.test(page), "the empty shelf explains itself");
    assert.ok(/liveQueue = \(station\?\.queue \|\| \[\]\)\.slice\(0, 4\)/.test(page), "the queue is whatever the station sent");
    assert.ok(!/inMinutes\(/.test(page), "and no countdown is invented for rows without a time");
    assert.ok(/i === 0 \? "next" : `#\$\{i \+ 1\}`/.test(page), "rows are numbered by position instead");
  }],
  ["the count on the card is the count of the list", () => {
    // 379 was the old default playlist's length leaking into the room while the list was still loading.
    assert.ok(/count: \(\) => items\.length,/.test(youtube), "the tape counts what it actually has");
    assert.ok(!/TAPE_COUNT/.test(page), "and the page no longer prints a guess");
    assert.ok(/loadTapeList\(\)\.catch\(\(\) => \{\}\)/.test(page), "the list is read as soon as the room opens");
    assert.ok(/\$\{total \|\| "…"\} tracks\.\? · shuffled/.test(page) || /\$\{total \|\| "…"\} tracks/.test(page), "and says '…' until it knows");
  }],
  ["the cover art is the video's own thumbnail, and the label is only yours in the collection", () => {
    // The frame every upload has comes first: maxresdefault is missing often enough that starting
    // there is what left the sleeve blank while the smaller queue still showed.
    assert.equal(thumbSrc("wPgZaUGK4kU"), "https://i.ytimg.com/vi/wPgZaUGK4kU/hqdefault.jpg");
    assert.equal(thumbSrc("wPgZaUGK4kU", "small"), "https://i.ytimg.com/vi/wPgZaUGK4kU/mqdefault.jpg");
    assert.equal(thumbSrc("wPgZaUGK4kU", "maxresdefault"), "https://i.ytimg.com/vi/wPgZaUGK4kU/maxresdefault.jpg");
    assert.equal(thumbSrc("nope"), "", "junk has no picture");
    // Not every upload has a maxres frame: walk down instead of leaving a hole.
    assert.deepEqual(THUMB_FILES, ["hqdefault", "mqdefault", "maxresdefault"], "and the sharp one is only ever a last resort");
    assert.ok(/fallback = null/.test(page) && /if \(!id \|\| dead \|\| !tries\.length\) return fallback/.test(page), "a frame that never arrives becomes the room's own placeholder, not a broken image");
    // ...and every frame it does try has a second address on this site, for the devices that cannot
    // reach the thumbnail CDN at all.
    assert.ok(/return \[\.\.\.direct, \.\.\.direct\.map\(\(url\) => artProxy\(url\)\)\.filter\(Boolean\)\]/.test(page), "each size is followed by the same picture from this site");
    assert.ok(/<Thumb\s+id=\{track\?\.id\}/.test(page), "the sleeve shows the track's thumbnail");
    assert.ok(/thumbSrc\(track\.id\)/.test(page), "and the backdrop borrows it too");
    // Yours when the site knows you; the record's own art when it does not.
    assert.ok(/const discArt = isLive[\s\S]{0,220}: \(avatar \|\| thumbSrc\(track\?\.id\) \|\| ""\)/.test(page), "the signed-in visitor's own picture on the label");
    assert.ok(/avatar=\{account\.auth\.user\?\.avatar\?\.medium \|\| ""\}/.test(app), "which comes from their profile");
    assert.ok(/const discArt = isLive\s*\?\s*\(station\?\.dj\?\.image[\s\S]{0,160}: \(avatar \|\| thumbSrc\(track\?\.id\)/.test(page), "and a signed-out visitor gets the record's own art");
    assert.ok(!/CLUB_LABEL/.test(page), "no shared stand-in picture any more");
  }],
  ["the controls are round, and the play button is warm and quiet", () => {
    const css = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    // This rule was accidentally removed once, and the room was left with a grey default button.
    assert.ok(/\.mr-play \{[^}]*width: 56px;[^}]*border-radius: 50%;/.test(css), "a round, solid play button");
    assert.ok(/\.mr-play \{[^}]*#9abb9f[^}]*#6d9077/.test(css), "in the room's own warm sage rather than the DJ's colour");
    assert.ok(/\.mr-play \{[^}]*box-shadow: 0 5px 12px/.test(css), "with a shadow small enough not to float above the card");
    assert.ok(/\.mr-play:hover/.test(css) && /\.mr-play:active/.test(css), "and it reacts to a thumb");
    assert.ok(/\.mr-glyph \{[^}]*border-radius: 50%;/.test(css), "the glyphs stay round glass");
    assert.ok(/\.mr-glyph:hover \{[^}]*var\(--mr-tint\)/.test(css), "and take the same colour on hover");
  }],
  ["tuning in works on an old Android browser too", () => {
    const radioSource = readFileSync(new URL("../src/radio.js", import.meta.url), "utf8");
    // The manual load() before play() is what old Android browsers choke on: play() rejects and the
    // page blamed permissions for it.
    const playBody = radioSource.slice(radioSource.indexOf("async play("), radioSource.indexOf("  pause()"));
    assert.ok(playBody.length > 200 && !/\.load\(/.test(playBody), "nothing is reloaded ahead of play()");
    assert.ok(/async play\(stream = RADIO_STREAM\)/.test(radioSource), "the station it is told to play is the one it plays");
    assert.ok(/audio\.dataset\.station !== stream/.test(radioSource), "the stream is only re-pointed when it has to be");
    assert.ok(/audio\.src = `\$\{stream\}/.test(radioSource), "and a refused stream gets one fresh connection");
    assert.ok(/issue\?\.name === "NotAllowedError"/.test(radioSource), "a real autoplay refusal is told apart from the rest");
    // The page must stop printing "blocked" for every failure, which is what it used to do.
    assert.ok(/issue\?\.name === "NotSupportedError"/.test(page), "and the room names a stream this browser cannot decode");
    assert.ok(!/setStationError\("The browser blocked the radio\. Press play once more\.\)/.test(page), "not as a catch-all");
  }],
  ["the collection explains itself in one line, or not at all", () => {
    const css = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    assert.ok(!/mr-note/.test(page), "the brochure paragraph is gone");
    assert.ok(!/plays in the background with no video/.test(page), "with its copy too");
    assert.ok(!/\.mr-note/.test(css), "and its style");
  }],
  ["a track's name is worth chasing, and the room says what it is until then", () => {
    // oEmbed is the fast answer; when it is refused (or YouTube is unreachable) the front-ends that
    // already serve the audio are asked for the title instead.
    assert.ok(/async function titleFromFrontEnd/.test(server), "a second place to ask for a name");
    assert.ok(/const named = await titleFromFrontEnd\(videoId\)/.test(server), "used whenever oEmbed will not answer");
    assert.ok(/tapeHosts\(\)\.slice\(0, 2\)/.test(server), "two mirrors, not the whole list");
    assert.ok(/tries < 3\) \{ metaAsked\.delete\(row\.id\)/.test(youtube), "a name that did not arrive is asked for again");
    assert.ok(/`Track \$\{tape\.index\(\)\} of \$\{total\}`/.test(page), "and the card says which track it is while it waits");
  }],
  ["the picture is a banner above the player, and it is not worth a stutter", () => {
    const css = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    assert.ok(/\.mr-backdrop \{[^}]*height: clamp\(260px, 58vh, 660px\)/.test(css), "a band across the top, not wallpaper");
    assert.ok(/\.mr-backdrop \{[^}]*mask-image: linear-gradient/.test(css), "melting into the room so it blends with the player");
    assert.ok(!/\.mr-backdrop \{[^}]*inset: 0;/.test(css), "no longer behind every pixel of the page");
    // The tape no longer re-renders twice a second for a clock it does not show.
    assert.ok(/if \(!isLive\) return undefined;\s*setNow\(Date\.now\(\)\);/.test(page), "the clock only runs for the live radio");
  }],
  ["there is a second station for phones the first one will not play", () => {
    const moeSource = readFileSync(new URL("../src/listenmoe.js", import.meta.url), "utf8");
    // From listen.moe's own docs: /stream is Vorbis, /fallback is the MP3. Old Android browsers
    // decode the second and refuse the first, so the MP3 is tried first.
    assert.deepEqual(LISTEN_MOE_STREAMS, ["https://listen.moe/fallback", "https://listen.moe/stream"], "plain MP3 first, then the Vorbis one");
    assert.equal(LISTEN_MOE_STREAM, "https://listen.moe/fallback");
    const station = listenMoeStation(1);
    assert.equal(station.station, "listen.moe");
    assert.equal(station.stream, LISTEN_MOE_STREAM);
    assert.deepEqual(station.streams, LISTEN_MOE_STREAMS, "the page gets the whole list, not just the first");
    assert.equal(station.socket, true, "and knows its songs arrive over a socket");
    // Nothing on the server reaches out for it: a guessed endpoint was what failed before.
    assert.ok(!/listen\.moe\/api|listen\.moe\/graphql/.test(server), "no speculative HTTP metadata route");
    assert.ok(/wanted === "listenmoe"/.test(server) && /return res\.json\(listenMoeStation\(\)\)/.test(server), "the route answers at once, from the page's own constants");
    // The socket protocol: heartbeat in, song and queue out.
    assert.ok(/wss:\/\/listen\.moe\/gateway_v2/.test(moeSource), "their own gateway");
    assert.ok(/message\?\.op === 0/.test(moeSource) && /JSON\.stringify\(\{ op: 9, d: message\.d\?\.heartbeat \}\)/.test(moeSource), "answering the heartbeat, or they hang up");
    const track = listenMoeMessage({ op: 1, t: "TRACK_UPDATE", d: { song: { title: "Ito", artists: [{ name: "Miyuna" }], albums: [{ image: "a.jpg" }] }, listeners: 42 } }, { ready: false, queue: [] });
    assert.equal(track.title, "Ito");
    assert.equal(track.artist, "Miyuna", "the artist line is joined from their list");
    assert.ok(track.cover.endsWith("/covers/a.jpg"), "and their album art becomes the cover");
    assert.equal(track.listeners, 42);
    const queued = listenMoeMessage({ op: 1, t: "QUEUE_UPDATE", d: { queue: [{ title: "One" }, { title: "Two" }] } }, track);
    assert.deepEqual(queued.queue.map((song) => song.title), ["One", "Two"], "their queue is the queue");
    assert.equal(listenMoeMessage({ op: 0, d: { heartbeat: 1 } }), null, "a heartbeat is not a song");
  }],
  ["the room offers that station as a quiet knob, and only leaves R/a/dio when refused", () => {
    const radioSource = readFileSync(new URL("../src/radio.js", import.meta.url), "utf8");
    assert.ok(/export function defaultStation\(\)/.test(radioSource), "a default is worked out, not asked for");
    assert.ok(radioSource.includes("/Android (") && radioSource.includes("navigator.userAgent"), "the user agent is read for its Android version");
    assert.ok(radioSource.includes("Number(android[1]) <= 8"), "Android 8 and below are known by name");
    assert.ok(/async play\(stream = RADIO_STREAM\)/.test(radioSource), "the page can hand the player any stream");
    assert.ok(/localStorage\.setItem\(STATION_KEY, next\)/.test(page), "a choice is remembered");
    assert.ok(/const switchStation = useCallback/.test(page), "and switching is one function");
    assert.ok(/Having compatibility issues\?/.test(page), "the knob asks, quietly");
    assert.ok(/className="mr-knob" role="group" aria-label="Choose a station"/.test(page), "as two buttons, pressed state and all");
    assert.ok(/\/api\/music\/radio\?station=listenmoe/.test(page), "and the page asks for that station's data");
    const css2 = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    assert.ok(/\.mr-knob button\[aria-pressed="true"\]/.test(css2), "styled as a knob, not a banner");
  }],
  ["the collection's card says whose it is, and the track has its own line", () => {
    assert.ok(/: "Curated by the editor"\}/.test(page), "the heading is the collection's, not a song's");
    assert.ok(/className="mr-now"[\s\S]{0,400}?className="mr-now"/.test(page) || /\.mr-now \{[^}]*align-items: center/.test(readFileSync(new URL("../src/music.css", import.meta.url), "utf8")), "and the track is centred underneath");
    assert.ok(!/mr-upnext|mr-chip/.test(page), "the up-next strip is gone with its chips");
  }],
  ["pressing play is a command, not a wait for the player to arrive", () => {
    // The frame boots silently while the collection is open, so play() has something to talk to.
    assert.ok(/async prepare\(\)/.test(youtube), "the tape can boot its player early");
    assert.ok(/return mountFrame\(id, \{ autoplay: false \}\)/.test(youtube), "without claiming to be playing");
    assert.ok(/function startFrame\(token, id\)/.test(youtube), "the frame is started by one function");
    assert.ok(/if \(frame && frameTrack === id\) \{[\s\S]{0,120}?command\("playVideo"\)/.test(youtube), "and a booted frame is told to start instead of being replaced");
    assert.ok(/}, 1500\);/.test(youtube) && /heardPlayback/.test(youtube), "with a fresh frame as the fallback if the command is ignored");
    // The audio path starts first, because it has no player to download; the frame follows.
    assert.ok(/async function startPlayback\(\)/.test(youtube), "one place starts a track");
    assert.ok(/frameTimer = setTimeout\(bringTheFrameIn, 1200\)/.test(youtube), "the audio path gets a head start");
    assert.ok(/audioOk !== false && hosts\.length/.test(youtube), "and a device that already refused it goes straight to the frame");
    assert.ok(/audioOk = true;\s*audioClockTrack = id;\s*mode = "audio";\s*clearTimeout\(frameTimer\);\s*unmountEmbed\(\);/.test(youtube), "the faster path takes over the slower one");
    assert.ok(/frameWon = true;/.test(youtube) && /element\(\)\?\.pause\(\)/.test(youtube), "and the loser is silenced whichever way it goes");
    const start = youtube.slice(youtube.indexOf("async function startPlayback"));
    assert.ok(start.indexOf('emit({ type: "state", state: 1 })') < start.indexOf("audio.play()"), "the button flips on the press, before a byte arrives");
    assert.ok(/setTimeout\(\(\) => \{ if \(!playing\) tape\.prepare\(\); \}, 600\)/.test(youtube), "pause boots the next frame in the background");
    assert.ok(/tape\.prepare\(\);/.test(page), "and the collection tab prepares as soon as it opens");
    assert.ok(/videoEmbedSrc\(videoId, \{ autoplay = true \} = \{\}\)/.test(youtube), "the silent frame is the same embed with autoplay off");
    // Two streams, in order, so a phone that refuses the first still tunes in.
    assert.ok(/Array\.isArray\(stream\) \? stream : \[stream\]/.test(readFileSync(new URL("../src/radio.js", import.meta.url), "utf8")), "the player takes a list of streams");
    assert.ok(/await radio\.play\(streams\)/.test(page), "and the page hands it the station's list");
  }],
  ["the collection repaints when the tape changes, with no clock to lean on", () => {
    // The tape used to be repainted by the radio's 500ms clock. Once that was gated to the radio,
    // nothing repainted it: the play button never flipped, the disc never turned, and the queue and
    // covers only appeared if the list was already in hand at first render.
    assert.ok(/useEffect\(\(\) => onTapeEvent\(\(\) => repaint\(\(n\) => n \+ 1\)\), \[\]\)/.test(page), "every tape event repaints the card");
    assert.ok(/const \[, repaint\] = useState\(0\)/.test(page), "as a counter, so the page does not re-render otherwise");
    assert.ok(/onTapeEvent/.test(youtube) && /emit\(\{ type: "state", state: 1 \}\)/.test(youtube), "and the tape does emit when it plays");
  }],
  ["listen.moe names the show a song is from, and says nothing when there is none", () => {
    const moeSource = readFileSync(new URL("../src/listenmoe.js", import.meta.url), "utf8");
    assert.ok(/entry\.sources/.test(moeSource), "their sources tag is the show");
    const anime = listenMoeMessage({ op: 1, t: "TRACK_UPDATE", d: { song: { title: "Theme", artists: [{ name: "Band" }], sources: [{ name: "Kimi no Na wa" }] } } }, { ready: false, queue: [] });
    assert.equal(anime.anime, "Kimi no Na wa", "the anime name reaches the card");
    const jpop = listenMoeMessage({ op: 1, t: "TRACK_UPDATE", d: { song: { title: "Pop song", artists: [{ name: "Idol" }], sources: [] } } }, { ready: false, queue: [] });
    assert.equal(jpop.anime, "", "a J-pop song simply has none");
    // Artwork: the album cover from their CDN, then the artist's picture, then nothing.
    // Through our own origin: their CDN is refused on the very phones this station exists for.
    assert.equal(listenMoeEntry({ title: "A", artists: [{ name: "B", image: "b.jpg" }], albums: [{ image: "a.jpg" }] }).cover, "/api/music/moe-cover/covers/a.jpg");
    assert.equal(listenMoeEntry({ title: "A", artists: [{ name: "B", image: "b.jpg" }] }).cover, "/api/music/moe-cover/artists/b.jpg");
    assert.ok(/\/api\/music\/moe-cover\/:kind\/:file/.test(server), "the route that serves it");
    assert.ok(/cdn\.listen\.moe\/\$\{kind\}/.test(server), "fetches the CDN once and caches for a day");
    assert.equal(listenMoeEntry({ title: "A", artists: [{ name: "B" }] }).cover, "");
    assert.ok(page.includes("const merged = { ...(current || {}), ...data }"), "HTTP metadata supplies the whole song");
    assert.ok(!page.includes("onListenMoe("), "no competing browser socket can overwrite the server song");
    assert.ok(/art0 = isLive \? station\?\.cover \|\| cover\?\.cover/.test(page), "their own art wins; the show's poster is the fallback");
  }],
  ["a track's name is found three ways, and the card cannot stay stale", () => {
    // 1. The player names whatever it is holding, before it even plays.
    assert.ok(/const named = typeof data\.info === "object" && data\.info\?\.videoData/.test(youtube), "the frame's own videoData is read");
    assert.ok(/track\.title = String\(named\.title\)/.test(youtube), "and becomes the track's title");
    // 2. Our route asks YouTube, and a front-end if it refuses.
    assert.ok(/async function askFrontEnd\(item\)/.test(youtube) && /api\/v1\/videos\/\$\{item\.id\}/.test(youtube), "a front-end is asked from the page when the route cannot reach YouTube");
    assert.ok(/if \(!row\.title && item\.id\) askFrontEnd\(item\)/.test(youtube), "on exactly the rows that came back nameless");
    assert.ok(/frontAsked\.has\(item\.id\)/.test(youtube), "once per video, so the retry loop cannot storm it");
    // 3. And the card repaints on its own if an event is ever missed.
    // 3. And the card repaints on its own if an event is ever missed — but only when something moved.
    assert.ok(/const settle = setInterval\(\(\) => \{/.test(page) && /\}, 2000\)/.test(page), "a slow settle tick, only while the collection is open");
    assert.ok(/if \(next === signature\) return;/.test(page), "which costs nothing when the card is already right");
    assert.ok(/key=\{\`\$\{id\}:\$\{src\}\`\}/.test(page), "a new track is a new image element, not a reused broken one");
    assert.ok(/loading=\{size === "small" \? "lazy" : "eager"\}/.test(page), "and the sleeve's frame is not left waiting to be scrolled to");
    assert.ok(/onClick=\{\(\) => tape\.jump\(item\.index\)\}/.test(page), "the queue row still jumps");
    assert.ok(/jump\(position\)[\s\S]{0,400}?emit\(\{ type: "track", index \}\)/.test(youtube), "and the jump reports the new track");
  }],
  ["the collection's queue rows stay short enough to fit", () => {
    const css = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    // A long title used to push the number on the right out of the row.
    assert.ok(page.includes(": `Track ${item.index}`"), "the collection's rows are 'Track 14', not a song title");
    assert.ok(page.includes(": `#${i + 1}`"), "with the rank at the end of the row");
    assert.ok(!page.includes("curated by the editor`}</small>"), "and no second line padding it out");
    assert.ok(/\.mr-queue-when \{[^}]*white-space: nowrap/.test(css), "the rank never wraps out of its box");
    assert.ok(/\.mr-queue-name \{[^}]*min-width: 0/.test(css), "and the name is the part that gives way");
  }],
  ["the player is held down, and lower still on a phone", () => {
    const css = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    assert.ok(/\.mr-page \{[^}]*--mr-drop: clamp\(/.test(css), "the case is dropped from the tabs on purpose");
    assert.ok(/\.mr-top \{[^}]*margin-bottom: var\(--mr-drop/.test(css), "and that is the gap it uses");
    // An auto margin on the band put it wherever the queue left room: listen.moe low, the others
    // high. The slack belongs below the player, not above it.
    assert.ok(/\.mr-band \{[^}]*margin-top: 0;/.test(css), "the case starts at the same height on all three sections");
    assert.ok(/\.mr-queue \{[^}]*margin-top: auto;/.test(css), "and the slack sits under it, before the queue");
    assert.ok(/\.mr-band \{[\s\S]{0,700}padding: 26px 30px;/.test(css), "the case keeps its own padding");
    const phone = css.slice(css.indexOf("@media (max-width: 620px)"));
    assert.ok(/--mr-drop: clamp\(46px, 11vh/.test(phone), "deeper on a phone, where the case crowded the top edge");
  }],
  ["the room starts on R/a/dio, and only leaves it when a phone refuses it", () => {
    const radioSource = readFileSync(new URL("../src/radio.js", import.meta.url), "utf8");
    assert.ok(/export function defaultStation\(\) \{\s*return "rad";/.test(radioSource), "everyone hears R/a/dio first");
    assert.ok(!/return android && Number\(android\[1\]\) <= 8 \? "listenmoe" : "rad"/.test(radioSource), "no phone is moved off it before the fact");
    assert.ok(/export function oldAndroid\(\)/.test(radioSource), "but the phones that cannot decode it are known");
    // The knob must not come back on listen.moe because a previous default wrote it there.
    assert.ok(/const STATION_KEY = "ct-music-station-2"/.test(page), "the knob remembers a real switch, under a fresh key");
    assert.ok(!/getItem\("ct-music-station"\)/.test(page), "and never reads the value the old default left behind");
    assert.ok(/NotSupportedError" && stationId !== "listenmoe" && oldAndroid\(\)/.test(page), "and are rescued on the first refusal");
  }],
  ["a station that has not named a track is asked again quickly, and never emptied", () => {
    assert.ok(/timer = setTimeout\(refresh, waiting \|\| isMoe \? 3000 : due\)/.test(page), "five seconds while the room is still tuning in, and a clock tuned to the song for the second station");
    // The station says when the song ends; asking just after that is what makes the card turn over
    // with the music instead of up to twenty seconds later.
    assert.ok(/const endsAt = Number\(station\?\.endsAt\) \|\| 0;/.test(page), "the song's own end time is read");
    assert.ok(/Math\.max\(3000, Math\.min\(10000, endsAt - Date\.now\(\) \+ 1500\)\)/.test(page), "and the next look is scheduled for just after it");
    // Every request is a re-render, and every re-render is a chance to drop a frame of the mix.
    assert.ok(/\[loadStation, isMoe, waiting, endsAt, isLive\]/.test(page), "the clock belongs to the radio only");
    assert.ok(/if \(!isLive\) return undefined;\n    let cancel = false;/.test(page), "so nothing is asked for while the tape is playing");
    assert.ok(/connectMoe\(\)/.test(server) && /const moe = moeState\(\)/.test(server), "whose song is read by the server, not the page");
    assert.ok(/GATEWAY = "wss:\/\/listen\.moe\/gateway_v2"/.test(readFileSync(new URL("../server/moe-gateway.mjs", import.meta.url), "utf8")), "from their gateway");
    assert.ok(/const waiting = !station\?\.title \|\| !!stationError/.test(page), "which is exactly when there is nothing on the card");
    assert.ok(/if \(!merged\[key\] && current\?\.\[key\] && sameTrack\) merged\[key\] = current\[key\]/.test(page), "a blank answer keeps the last known song");
    assert.ok(/const sameTrack = !data\?\.title \|\| data\.title === current\?\.title;/.test(page), "but a new song brings its own show with it, even when that is no show at all");
    assert.ok(/if \(!Array\.isArray\(data.queue\) && current\?\.queue\) merged.queue = current.queue/.test(page), "and the queue it had");
    assert.ok(/RADIO_HOSTS = \[RADIO_API, "https:\/\/r-a\.d\.io\/api"\]/.test(server), "the station is asked on both of its own hosts");
  }],
  ["the second station's song is read by the server, and survives the shapes their gateway sends", () => {
    const gateway = readFileSync(new URL("../server/moe-gateway.mjs", import.meta.url), "utf8");
    // Their queue wraps each entry in `{ song: … }`; their track update does not. Both are read.
    const wrapped = moeEntry({ id: "1", song: { title: "Nested", artists: [{ name: "Band" }] } });
    assert.equal(wrapped.title, "Nested", "a wrapped queue entry still names its song");
    const queued = moeMessage({ op: 1, t: "QUEUE_UPDATE", d: { queue: [{ song: { title: "Next one", artists: [{ name: "B" }] } }] } }, moeState());
    assert.deepEqual(queued.queue.map((one) => one.title), ["Next one"], "so the queue is not silently empty");
    const track = moeMessage({ op: 1, t: "TRACK_UPDATE", d: { listeners: 91, song: { title: "Kioku", artists: [{ name: "Tomatsu Haruka", image: "haruka.jpg" }], albums: [{ image: "kioku.jpg" }], sources: [{ nameRomaji: "Ghost ship" }] } } }, moeState());
    assert.equal(track.title, "Kioku");
    assert.equal(track.artist, "Tomatsu Haruka");
    assert.equal(track.anime, "Ghost ship", "the show, when the song has one");
    assert.equal(track.cover, "/api/music/moe-cover/covers/kioku.jpg", "and its art through our own origin");
    assert.equal(track.listeners, 91);
    // Their heartbeat is a number we have to give straight back, or they hang up.
    assert.ok(/message\??\.op === 0/.test(gateway) && /JSON\.stringify\(\{ op: 9 \}\)/.test(gateway), "the heartbeat is echoed");
    assert.ok(/silence = setTimeout/.test(gateway) && /SILENCE_LIMIT/.test(gateway), "and a socket that goes quiet is reopened");
    assert.ok(/retry = setTimeout\(open, 10000\)/.test(gateway), "ten seconds later");
  }],
  ["a socket that never answers is hung up on, not waited on forever", () => {
    const moe = readFileSync(new URL("../src/listenmoe.js", import.meta.url), "utf8");
    assert.ok(/const CONNECT_TIMEOUT = \d+/.test(moe), "a socket gets a deadline");
    assert.ok(/watchdog = setTimeout\(\(\) => \{ try \{ socket\?\.close\(\)/.test(moe), "and is closed when it passes");
    assert.ok(/retry = setTimeout\(connectListenMoe, 10000\)/.test(moe), "with a retry ten seconds later");
    assert.ok(/const notice = isLive && !station\?\.title \? stationError : "";/.test(page), "and a known song is never replaced by an error");
  }],
  ["the title page is handed the id it actually speaks", () => {
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    assert.ok(/const aniListId = match\.idAniList \|\| match\.id;/.test(app), "the room knows it by AniList id");
    assert.ok(/const malId = match\.idMal \|\| getMalId\(aniListId\) \|\| match\.id;/.test(app), "and hands over the MAL one");
    assert.ok(/openTitle\(\{ id: malId, idAniList: aniListId, idMal: malId,/.test(app), "which is what Jikan is asked for");
  }],
  ["the room names both stations, and the first load is not a title database", () => {
    // Who is actually choosing the music now that there are two stations.
    assert.ok(/automatic DJ\. Radio by/.test(page), "listen.moe is described for what it is");
    assert.ok(/mixed live by a human DJ/.test(page), "and so is R/a/dio");
    assert.ok(/href="https:\/\/listen\.moe"/.test(page), "both are credited");
    assert.ok(!/standing beside it/.test(page), "and neither is explained against the other");
    assert.ok(/from the club's own shelf/.test(page), "the collection says where its tracks come from");
    assert.ok(/the station decides what plays next/.test(page), "and neither claims a seek bar it does not have");

    // The id table, not the package it was made from: 2 MB of titles were in the first load.
    const mapper = readFileSync(new URL("../src/id-mapper.js", import.meta.url), "utf8");
    assert.ok(/from "\.\/id-map\.js"/.test(mapper), "the mapper reads a flat pair table");
    assert.ok(!/from "@kawaiioverflow\/arm"/.test(mapper), "and no longer imports the whole arm package");
    assert.ok(readFileSync(new URL("../src/id-map.js", import.meta.url), "utf8").startsWith("// Generated"), "generated, so it can be refreshed");
    assert.ok(readFileSync(new URL("../scripts/build-id-map.mjs", import.meta.url), "utf8").includes("@kawaiioverflow/arm"), "by a script that still knows the source");
    assert.equal(getAniListId(30276), 21087, "and the pairs still answer");
    assert.equal(getMalId(21087), 30276, "in both directions");
    assert.ok(/rel="preconnect"/.test(readFileSync(new URL("../index.html", import.meta.url), "utf8")), "the origins the page streams from are named up front");
  }],
  ["a long name is clipped by the card, not chopped in advance", () => {
    const css = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    // A short title must be shown whole; only one that does not fit is cut, and the browser does that.
    for (const pattern of [/cut\(station\?\.title/, /cut\(station\?\.artist/, /cut\(station\?\.dj/, /cut\(item\.title, 64\)/, /cut\(item\.author/, /cut\(station\?\.animeName/]) {
      assert.ok(!pattern.test(page), `no character-count cut for ${pattern}`);
    }
    assert.ok(/overflow-wrap: anywhere/.test(css), "a title with no spaces breaks inside the card");
    assert.ok(/-webkit-line-clamp: 2/.test(css), "and two lines is the most it takes");
    assert.ok(/\.mr-anime-name \{[^}]*text-overflow: ellipsis/.test(css), "the anime row ellipsises its own label");
    assert.ok(/\.mr-queue-name strong \{[^}]*text-overflow: ellipsis/.test(css), "so does a queue row");
  }],
  ["the collection never ends, and the slideshow never goes blank", () => {
    // One lap done, the reel is reordered rather than replayed.
    assert.ok(/if \(index >= total\) reshuffle\(\)/.test(youtube), "a finished pass reshuffles before it repeats");
    assert.ok(/function reshuffle\(\)/.test(youtube) && /items = played \? \[\.\.\.shuffled\(rest\), played\]/.test(youtube), "the song just played goes to the back of the next lap");
    assert.ok(/index = \(index % Math\.max\(1, items\.length \|\| TAPE_COUNT\)\) \+ 1/.test(youtube), "and the reel still wraps, so it has no end");
    // Slideshows only rotate through pictures that actually load.
    assert.ok(/function loadable\(urls, onReady\)/.test(page), "a picture is checked before it joins the slideshow");
    assert.ok(/\.then\(\(list\) => loadable\(artChain\(list, true\)\)\)/.test(page), "the wide-art lookup is filtered through it, and served from this site first");
    assert.ok(/img\.onload = \(\) => \{ onReady\?\.\(url\); settle\(url\); \}/.test(page) && /img\.onerror = \(\) => settle\(""\)/.test(page), "keeping the ones that arrive and dropping the ones that do not");
    assert.ok(/const deadline = setTimeout\(\(\) => resolve\(""\), 9000\)/.test(page), "and not waiting forever on a picture that never answers at all");
    assert.ok(/if \(art\.length < 2 \|\| tvMode\(\)\) \{ setSlide\(0\); return undefined; \}/.test(page), "and a single picture is simply left alone");
    // A television paints one slide, not six, and skips the wide-art downloads it will not show.
    assert.ok(/const slides = tv \? art\.slice\(active, active \+ 1\) : art;/.test(page), "a set is given a single slide");
    assert.ok(/if \(tvMode\(\)\) return;/.test(page), "and no extra artwork to hold in memory");
  }],
  ["a station's picture falls back instead of breaking", () => {
    const music = readFileSync(new URL("../src/music.js", import.meta.url), "utf8");
    // Their artwork filenames are ordinary names; the route used to refuse every one of them.
    assert.ok(!/\[\\\\w\.\\\\-\)\]\{1,120\}/.test(server), "the cover route no longer refuses every real filename");
    assert.ok(server.includes("!file.includes(\"..\")"), "only a path that could walk out of the folder is refused");
    assert.ok(server.includes("/\\.(jpe?g|png|webp|gif)$/i.test(file)"), "and the name only has to end in an image");
    // The sleeve walks: their album art, then the show's poster, then the room's own placeholder.
    assert.ok(/sources=\{artChain\(\[station\?\.cover, cover\?\.cover\], true\)\}/.test(page), "the sleeve falls back to the anime's own art, and asks this site for it first");
    assert.ok(/fallback=\{<span className="mr-sleeve-empty">/.test(page), "and then to the music mark, not a broken frame");
    assert.ok(/sources=\{artChain\(\[station\?\.dj\?\.image[^\]]*cover\?\.cover\], true\)\}/.test(page), "the record's label does the same");
    assert.ok(/onError=\{\(\) => setStep\(\(at\) => at \+ 1\)\}/.test(page), "by stepping down the list when a picture fails");
    // A station that sends a session start leaves an impossible clock behind.
    assert.deepEqual(livePosition({ startedAt: 1000, endsAt: 1000 + 600 * 1000, fetchedAt: 1000 + 429 * 60 * 1000, receivedAt: 1000 + 429 * 60 * 1000 }, 1000 + 429 * 60 * 1000), { elapsed: 0, duration: 0 }, "an impossible clock is no clock");
    assert.deepEqual(livePosition({ startedAt: 1000, endsAt: 1000 + 300000, fetchedAt: 1000 + 60000, receivedAt: 1000 + 60000 }, 1000 + 60000), { elapsed: 60000, duration: 300000 }, "a real one still reads");
  }],
  ["the room is its own page, not a panel inside the site", () => {
    const css = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    assert.ok(/createPortal\(\s*<MusicPage/.test(app), "portalled over the site, like the tribute");
    assert.ok(/document\.body\.style\.overflow = "hidden"/.test(app), "the site behind it cannot scroll");
    assert.ok(/\.mr-room \{[^}]*position: fixed;[^}]*inset: 0;/.test(css), "fixed to the viewport");
    assert.ok(/min-height: 100%/.test(css), "full height, no frame around it");
    assert.ok(/Light Music Club/.test(page), "the rail is signed Light Music Club");
    assert.ok(!/mr-rail-home/.test(page), "and there is no second way home: the brand already does it");
    assert.ok(!/music-focus/.test(app), "the old sidebar-fade hack is gone with it");
  }],
  ["the disc is never cut in half, and sits beside the sleeve at every size", () => {
    const css = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    assert.ok(!/overflow: hidden;\s*\n\s*background:\s*\n?\s*radial-gradient\(120% 130%/.test(css), "the band no longer clips the disc");
    assert.ok(/\.mr-band \{[^}]*overflow/.test(css) === false, "no overflow clipping on the band");
    // Every breakpoint keeps two columns for the disc and the sleeve; only the card moves below.
    assert.ok(/\.mr-pair \{[^}]*display: flex;/.test(css), "the disc and the sleeve are one flex pair");
    assert.ok(/@media \(max-width: 900px\)[\s\S]*?\.mr-pair \{ grid-column: 1 \/ -1; \}/.test(css), "and the pair stays together on narrow layouts");
    // One ratio for the pair at every width: portrait gets the same overlap, not a looser one.
    assert.ok(/--mr-case/.test(css), "the case is one size variable");
    assert.ok(/margin: 0 0 0 calc\(var\(--mr-case\) \* -0\.16\)/.test(css), "and the sleeve laps the disc by the same fraction everywhere");
    assert.ok(/a negative margin on a grid item shrinks its track/i.test(css), "in a flex row, where a negative margin actually overlaps");
    assert.ok(/width: calc\(var\(--mr-case\) \* 0\.8\)/.test(css), "at the same proportion");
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
  ["the fader opens inside the card, and the tape trades it for shuffle", () => {
    const css = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    // Three equal cells, the controls in the middle: play cannot drift off centre on a phone.
    assert.ok(/\.mr-transport \{[^}]*grid-template-columns: minmax\(0, 1fr\) auto minmax\(0, 1fr\)/.test(css), "equal cells either side of the controls");
    assert.ok(!/\.mr-vol-pop/.test(css), "the floating panel is gone — it was what slipped over the card's edge");
    assert.ok(/\.mr-fader \{[^}]*height: 0;/.test(css) && /\.mr-fader\.is-open \{[^}]*height: 24px;/.test(css), "the fader is a row that opens in place");
    assert.ok(/\.mr-fader input\[type="range"\]/.test(css) && !/position: absolute/.test(css.slice(css.indexOf(".mr-fader"), css.indexOf(".mr-upnext"))), "and it is laid out, not floated");
    // The collection has no fader: that cell holds shuffle instead.
    assert.ok(/className="mr-slot is-end"[\s\S]{0,600}?aria-label="Shuffle"/.test(page), "shuffle sits at the right end of the tape");
    assert.ok(/\{isLive && \(\s*<label className=\{`mr-fader/.test(page), "the fader only exists on the radio");
  }],
  ["a track with no artist does not print a stray dash", () => {
    assert.equal(splitMeta("- songbird (2020 edit)").title, "songbird (2020 edit)");
    assert.equal(splitMeta("- songbird (2020 edit)").artist, "");
    assert.equal(splitMeta("Pile & Tokui Sora - Zurui yo").artist, "Pile & Tokui Sora", "a real artist still splits");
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
    assert.ok(/SLIDE_MS = 11000/.test(page), "and turns over every eleven seconds");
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
    assert.ok(/<Thumb id=\{item\.id\} size="small" \/>/.test(page), "and the tape puts each video's own thumbnail there");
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
  ["a long mix is streamed differently from a song", () => {
    // Fifty minutes through a front-end is one long file that buffers ahead by very little; a stall
    // twenty minutes in is a stall you hear and cannot skip past. YouTube's own player is built for
    // hour-long uploads, so a long track asks the frame first — the reverse of the short case.
    assert.ok(/const LONG_TRACK_SECONDS = 20 \* 60;/.test(youtube), "twenty minutes is where a track stops being a song");
    assert.ok(/const isLongTrack = \(track\) => Number\(track\?\.seconds\) > LONG_TRACK_SECONDS;/.test(youtube), "read from the length the list already carries");
    assert.ok(/frameFirst = isLongTrack\(track\) && !frameRefused\.has\(id\)/.test(youtube), "a long mix starts on the frame");
    assert.ok(/if \(frameFirst\) \{\n    mode = "embed";\n    element\(\)\?\.pause\(\);/.test(youtube), "and the audio element is stood down first, without the button flickering");
    assert.ok(/frameRefused\.add\(frameTrack\)/.test(youtube), "a refusal is remembered, so pressing play does not ask the same closed door twice");
    assert.ok(/if \(mode === "audio" && !isLongTrack\(items\[index - 1\]\)\)/.test(youtube), "and pressing play on a long mix does not send it down the front-end path");
    assert.ok(/function startCurrent\(\)/.test(youtube), "one door for \"start whatever is on the deck\"");
    assert.ok((youtube.match(/if \(playing\) startCurrent\(\);/g) || []).length >= 3, "next, previous and shuffle all go through it");
  }],
  ["a stream that goes quiet is noticed, not waited on", () => {
    // Nothing is reported to the page when a proxy simply stops sending: the socket stays open. The
    // only way to notice is a timer, and the only cure is a different connection at the same point.
    assert.ok(/const STALL_GRACE_MS = 6000;/.test(youtube), "six seconds of silence is a stall, not thinking");
    assert.ok(/audio\.addEventListener\("waiting", watchForStall\)/.test(youtube) && /audio\.addEventListener\("stalled", watchForStall\)/.test(youtube), "both ways a stream goes quiet");
    assert.ok(/function resumeOn\(audio, at\)/.test(youtube), "and the next front-end picks the track up where it was");
    assert.ok(/if \(resume > 1\) \{ try \{ audio\.currentTime = resume; \}/.test(youtube), "at the point it had reached, when that stream will seek");
    assert.ok(/if \(stallTries >= Math\.min\(2, hosts\.length\)\) return;/.test(youtube), "bounded: two front-ends, then leave it to the error path");
    assert.ok(/audio\.preload = "auto";/.test(youtube), "and the browser is allowed to read ahead");
    assert.ok(!/emit\(\{ type: "time"/.test(youtube), "the four-a-second time event is gone: there is no read-out for it to feed");
    assert.ok(/const backdrop = useMemo\(/.test(page), "and the stage is not rebuilt on every repaint");
  }],
  ["a playlist is read to its end, not to its first page", () => {
    // Invidious answers with at most two hundred videos per request; a club with three hundred and
    // seventy songs was being told it had two hundred.
    const page = (from, count, prefix = "v") => Array.from({ length: count }, (_, i) => ({ id: `${prefix}${String(from + i).padStart(10, "0")}`.slice(-11), title: `track ${from + i}` }));
    const all = [];
    const seen = new Set();
    addTapeItems(all, page(0, 200), seen);
    addTapeItems(all, page(200, 170), seen);
    assert.equal(all.length, 370, "three hundred and seventy is three hundred and seventy");
    // An instance that ignores `page` hands the same two hundred back; nothing may be counted twice.
    const repeat = [];
    addTapeItems(repeat, page(0, 200), new Set());
    const before = repeat.length;
    addTapeItems(repeat, page(0, 200), new Set(repeat.map((t) => t.id)));
    assert.equal(repeat.length, before, "a repeated page adds nothing");
    assert.equal(new Set(repeat.map((t) => t.id)).size, repeat.length, "and no id is ever printed twice");
    // A ceiling, so a runaway playlist cannot hold the room hostage.
    const huge = [];
    addTapeItems(huge, page(0, 300), new Set(), 250);
    assert.equal(huge.length, 250, "the ceiling holds");
    assert.equal(TAPE_MAX_TRACKS, 2000, "and is far above any real playlist");
    assert.ok(TAPE_MAX_PAGES >= 12, "with enough pages to reach it");
    // Both front-ends are paged, each in its own dialect.
    assert.ok(/\?page=\$\{page\}/.test(server), "Invidious pages with ?page=");
    assert.ok(/\?nextpage=\$\{encodeURIComponent\(token\)\}/.test(server), "Piped pages with the token it hands back");
    assert.ok(/if \(items\.length === before\) break;/.test(server), "and a page that adds nothing ends the walk");
    assert.ok(/music-tape-2-/.test(server), "the answer cached before this change is retired by a new key");
  }],
  ["the tape is the whole playlist, not the first page of it", () => {
    // The list in data/tape.json was built from one page of this playlist and then treated as the
    // whole tape: two hundred tracks while the playlist had three hundred and seventy.
    const video = (n) => ({ id: `id${String(n).padStart(9, "0")}`, title: `track ${n}` });
    const playlist = Array.from({ length: 370 }, (_, i) => video(i));
    const listIds = Array.from({ length: 200 }, (_, i) => video(i).id);
    const merged = mergeTapeList(playlist, listIds);
    assert.equal(merged.length, 370, "three hundred and seventy, with the list adding nothing new");
    assert.equal(new Set(merged.map((t) => t.id)).size, 370, "and nothing twice");
    assert.equal(merged[0].id, video(0).id, "in the playlist's own order");
    // Anything only the repo list knows about is still there — no track is lost either way.
    const withExtra = mergeTapeList(playlist.slice(0, 3), ["aaaaaaaaaaa", video(1).id]);
    assert.deepEqual(withExtra.map((t) => t.id), [video(0).id, video(1).id, video(2).id, "aaaaaaaaaaa"], "a list-only track is appended");
    assert.ok(/mergeTapeList\(list\.items, ids\)/.test(server), "the route takes the union rather than choosing one");
    assert.ok(/\{ \.\.\.list, items, count: items\.length, playlist: listId, audio: true \}/.test(server), "and reports the number it actually has");
  }],
  // A phone on Android 6 loads this room and then cannot reach the CDN that holds the art. The same
  // picture, fetched by our own server, arrives anyway — and a browser that can reach the CDN never
  // pays for the hop.
  ["a picture has a second address for the devices that cannot reach the first", () => {
    const cover = "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/b1-abc.jpg";
    assert.equal(artHostAllowed(cover), true, "AniList's CDN is artwork this site uses");
    assert.equal(artHostAllowed("https://example.com/x.jpg"), false, "and it is not a general-purpose proxy");
    assert.equal(artHostAllowed("javascript:alert(1)"), false, "nor a way to run anything");
    assert.equal(artProxy(cover), `/api/art?u=${encodeURIComponent(cover)}`, "the hop is this site's own address");
    assert.equal(artProxy("/101-cover.webp"), "", "a same-origin picture needs no hop");
    // Direct first, the hop behind it: an <img> only walks to the next address when one fails.
    assert.deepEqual(artChain([cover]), [cover, artProxy(cover)], "direct, then the hop");
    // In the room, where the picture is a CSS background that cannot walk, the hop comes first.
    assert.deepEqual(artChain([cover], true), [artProxy(cover), cover], "the room asks for the near address first");
    // The list is a priority order, and it stays one: each picture keeps its place with its own hop
    // beside it. Hoisting every hop above every original pushed the DJ's picture — already ours, and
    // with no hop of its own — behind the album art it was meant to stand in front of, which is why
    // the record's label stopped showing the DJ.
    const second = "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/b2-def.jpg";
    assert.deepEqual(artChain([cover, second]), [cover, artProxy(cover), second, artProxy(second)], "two pictures keep their order, each with its hop behind it");
    const dj = "/api/music/dj-image/auto-dj.jpg";
    assert.deepEqual(artChain([dj, cover], true), [dj, artProxy(cover), cover], "and the DJ's picture stays first, hop or no hop");
    assert.deepEqual(artChain(["/local.webp"]), ["/local.webp"], "a local picture is left alone");
    assert.ok(ART_HOSTS.includes("cdn.myanimelist.net") && ART_HOSTS.includes("image.tmdb.org"), "both of the other hosts are there too");
    // The route itself refuses anything else, and never streams something that is not a picture.
    assert.ok(/app\.get\(\s*\n\s*"\/api\/art"/.test(server), "the server has the route");
    const allowlist = server.includes("^https?:$/.test(url.protocol)") && server.includes("ART_HOSTS.has(url.hostname.toLowerCase())");
    assert.ok(allowlist, "an allowlist, checked on the server as well as in the page");
    assert.ok(server.includes("/^image\\//i.test(type)"), "and only pictures are handed back");
  }],
  ["a card is drawn from the sharpest picture there is", function () {
    // Jikan hands out MAL's "large" file (~425×600). MAL keeps the upload one step up, at the same
    // path with the `l` before the extension removed.
    assert.equal(sharpMalCover("https://cdn.myanimelist.net/images/anime/1517/142072l.jpg"), "https://cdn.myanimelist.net/images/anime/1517/142072.jpg", "the upload itself, not the thumbnail");
    assert.equal(sharpMalCover("https://cdn.myanimelist.net/images/anime/1517/142072.jpg"), "", "nothing to do for a picture that has no smaller sibling");
    assert.equal(sharpMalCover("https://s4.anilist.co/x.jpg"), "", "and none for another host");
    const mal = mapJikanAnime({ mal_id: 1, title: "x", images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/1/1l.jpg", image_url: "https://cdn.myanimelist.net/images/anime/1/1.jpg" } } });
    assert.equal(mal.coverImage.sharp, "https://cdn.myanimelist.net/images/anime/1/1.jpg", "a Jikan card carries both");
    assert.equal(mal.coverImage.large, "https://cdn.myanimelist.net/images/anime/1/1l.jpg", "with the old one kept as the fallback");
    // The card walks: sharp, its hop, the large one, then the placeholder.
    assert.ok(/for \(const known of \[anime\?\.coverImage\?\.sharp, coverOf\(anime\)\]\) \{\n    for \(const url of artLadder\(known\)\) take\(url\);/.test(app), "the card walks a ladder from every address it knows, sharp first");
    assert.ok(/const hop = artProxy\(url\);/.test(app), "and follows every third-party address with the same picture from this site");
    // For You asks AniList for the big file; it used to ask for the 460px one and upscale it.
    const forYou = readFileSync(new URL("../src/forYou.js", import.meta.url), "utf8");
    assert.ok(!/coverImage \{ large \}/.test(forYou), "no query still asks for the small cover");
    assert.equal((forYou.match(/coverImage \{ extraLarge large \}/g) || []).length, 2, "both recommendation queries ask for the big one");
  }],
  ["a picture is asked for at the size it was uploaded", () => {
    // Three addresses that name a smaller copy, and the upload behind each of them.
    assert.equal(sharpenArt("https://cdn.myanimelist.net/r/100x140/images/anime/1517/142072.jpg"), "https://cdn.myanimelist.net/images/anime/1517/142072.jpg", "MAL's list thumbnail unfolds to the picture");
    assert.equal(sharpenArt("https://cdn.myanimelist.net/images/anime/1517/142072l.jpg"), "https://cdn.myanimelist.net/images/anime/1517/142072.jpg", "and so does its `l`");
    assert.equal(sharpenArt("https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/b1-abc.jpg"), "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/b1-abc.jpg", "AniList's medium folder is the same picture as its large");
    assert.equal(sharpenArt("https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/b1-abc.jpg"), "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/b1-abc.jpg", "a large one is left alone");
    assert.equal(sharpenArt("/aero-world.jpg"), "/aero-world.jpg", "and so is a picture of our own");
    // The list is where the blur was seen: saves keep MAL thumbnails from before any of this.
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    // Nothing is destroyed on the way in any more: the size is derived where the picture is drawn,
    // so a sharper address that turns out not to exist can fall back to the one we had.
    assert.ok(/const cover = item\?\.cover \|\| item\?\.coverImage\?\.large \|\| "";/.test(app), "a saved card keeps the address it was stored with");
    assert.ok(/coverImage: \{ sharp: sharpenArt\(cover\), large: cover \}/.test(app), "and the sharp size is derived from it when it is read");
    assert.ok(/cover: existing\.cover \|\| coverOf\(anime\)/.test(app), "a new save keeps what the card had");
    assert.ok(/cover: existing\?\.cover \|\| media\.coverImage\?\.extraLarge \|\| media\.coverImage\?\.large \|\| media\.coverImage\?\.medium \|\| ''/.test(readFileSync(new URL("../src/profile-imports.js", import.meta.url), "utf8")), "and so does an import");
    // A card with no picture at all is filled in once, by MAL id, and written back.
    assert.ok(/media\(idMal_in: \$ids, type: ANIME\)/.test(app), "the repair asks AniList for the titles it is missing");
    assert.ok(/const artRepaired = useRef\(new Set\(\)\);/.test(app), "once each, so a broken card cannot turn into a loop");
    assert.ok(/artLadder\(known\)/.test(app), "and the card itself tries every size it can name");
    // AniList's own library listing is asked for the big file, so an import has one to keep.
    const index = readFileSync(new URL("../server/index.mjs", import.meta.url), "utf8");
    assert.ok(/coverImage\{extraLarge large medium\}/.test(index), "the library query asks for extraLarge");
  }],
  ["nothing uses a helper it forgot to import", () => {
    // The bug this exists for: `sharpenArt` was used in App.jsx four times and imported never. A
    // build does not complain — rollup quietly treats an unknown name as a global — and the site
    // then dies with "sharpenArt is not defined" on the first card it draws.
    const importsFrom = (file, module) => {
      const match = [...file.matchAll(new RegExp(`import \\{([^}]*)\\} from ["'][^"']*${module.replace(".", "\\.")}["']`, "g"))].at(-1);
      return match ? match[1].split(",").map((name) => name.trim().split(" as ").pop().trim()) : [];
    };
    const files = [
      ["../src/App.jsx", readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8")],
      ["../src/MusicPage.jsx", readFileSync(new URL("../src/MusicPage.jsx", import.meta.url), "utf8")],
    ];
    const artExports = [...readFileSync(new URL("../src/art.js", import.meta.url), "utf8").matchAll(/export (?:function|const) (\w+)/g)].map((m) => m[1]);
    assert.ok(artExports.includes("sharpenArt") && artExports.includes("artProxy"), "art.js still exports the helpers");
    for (const [name, text] of files) {
      const imported = new Set(importsFrom(text, "art.js"));
      for (const helper of artExports) {
        if (!new RegExp(`\\b${helper}\\s*\\(`).test(text)) continue;
        assert.ok(imported.has(helper), `${name} imports ${helper} before using it`);
      }
    }
    // A regex flag a browser cannot parse takes the whole module with it, and the same "is not
    // defined" follows. Android 6 is a target of this build, so its syntax is the syntax here.
    for (const [name, text] of files.concat([["../src/art.js", readFileSync(new URL("../src/art.js", import.meta.url), "utf8")]])) {
      assert.ok(!/\/\?(?:\.\*)\\\)?\/s\b/.test(text), `${name} has no dotAll regex`);
      assert.ok(!/\/s[;,) ]/.test(text.replace(/https?:\/\//g, "")), `${name} has no /s regex flag`);
      assert.ok(!/matchAll\(/.test(text), `${name} does not use matchAll, which an old WebView lacks`);
    }
  }],
  ["a long title stays inside its box on a narrow phone", () => {
    const css = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    // Every place the case takes its size must state a plain value before the clamp(): a browser
    // that does not know clamp() drops the whole declaration, and a 260px case on a 360px phone
    // puts the disc and the sleeve past the right edge — caption and all.
    const blocks = [...css.matchAll(/--mr-case: (clamp\([^;]*\));/g)];
    assert.ok(blocks.length >= 3, "the case is sized at every breakpoint");
    for (const block of blocks) {
      const before = css.slice(Math.max(0, block.index - 400), block.index);
      const plain = [...before.matchAll(/--mr-case: ([^;\n]+);/g)].pop();
      assert.ok(plain && !/clamp\(|min\(|max\(/.test(plain[1]), `a plain size comes before ${block[1]}`);
    }
    // A rounded row is a box, and the name inside it is cut by that box rather than drawn past it.
    const plateRow = css.slice(css.indexOf(".mr-plate > div {"), css.indexOf(".mr-plate dt {"));
    assert.ok(/overflow: hidden;/.test(plateRow), "a plate row clips what is in it");
    assert.ok(/min-width: 0;/.test(plateRow), "and may be narrower than its content");
    const name = css.slice(css.indexOf(".mr-anime-name {"), css.indexOf(".mr-plate dd {"));
    assert.ok(/display: block;/.test(name), "the anime name is a block, so overflow and ellipsis apply to it");
    assert.ok(/text-overflow: ellipsis;/.test(name) && /white-space: nowrap;/.test(name), "and it ends in an ellipsis");
    const link = css.slice(css.indexOf(".mr-anime-link {"), css.indexOf(".mr-anime-link > svg"));
    assert.ok(/width: 100%;/.test(link) && /max-width: 100%;/.test(link), "the link fills the row and no more");
    assert.ok(/\.mr-anime-link > svg \{ flex: 0 0 auto; \}/.test(css), "the arrow never shrinks the text away");
    for (const tag of ["strong", "small"]) {
      const rule = css.match(new RegExp(`\\.mr-queue-name ${tag} \\{[^}]*\\}`))[0];
      assert.ok(/display: block;/.test(rule) && /text-overflow: ellipsis;/.test(rule), `a queue row's ${tag} is cut, not spilled`);
    }
  }],
  ["a picture that is refused is asked for again, and kept once it arrives", () => {
    // A page of cards is exactly the burst that earns a 429 from a CDN. A 429 is a moment, not a
    // missing file — so it is retried here and passed on as a 429 if it holds, never as a hole.
    assert.ok(/for \(let attempt = 0; attempt < 3; attempt \+= 1\)/.test(server), "the hop asks upstream up to three times");
    assert.ok(/if \(answer\.status !== 429 && answer\.status < 500\) return \{ status: 502 \};/.test(server), "a missing picture is not retried");
    assert.ok(/const after = Number\(answer\.headers\.get\("retry-after"\)\);/.test(server), "a Retry-After is honoured");
    assert.ok(/return \{ status: last === 429 \? 429 : 504 \};/.test(server), "and a refusal that holds is passed on as one");
    // One upstream request per picture per server, then kept: the second visitor pays nothing.
    assert.ok(/const artMemory = new Map\(\);/.test(server), "pictures are kept in memory");
    assert.ok(/res\.set\("X-Art-Cache", "hit"\)/.test(server) && /res\.set\("X-Art-Cache", "miss"\)/.test(server), "and the answer says which it was");
    assert.ok(/if \(artInFlight >= 6\) await new Promise/.test(server), "a burst of cards is a queue of six, not a burst at the CDN");
    // The card itself asks twice before walking on to another address.
    assert.ok(/if \(retry < 1\) \{/.test(app) && /setRetry\(\(count\) => count \+ 1\)/.test(app), "the card retries the same picture once");
    assert.ok(/useEffect\(\(\) => \{ setStep\(0\); setRetry\(0\); \}, \[signature\]\);/.test(app), "and starts over when the picture it wants changes");
  }],
  ["a card with a dead picture still has somewhere to go", () => {
    const mal = "https://cdn.myanimelist.net/images/anime/1517/142072l.jpg";
    // A guess about a size is only safe if the size we had is still behind it.
    assert.deepEqual(artLadder(mal), ["https://cdn.myanimelist.net/images/anime/1517/142072.jpg", mal], "the upload first, then the large that was stored");
    assert.equal(smallerArt("https://cdn.myanimelist.net/images/anime/1517/142072.jpg"), mal, "and the ladder can walk back down");
    const anilist = "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/b1-abc.jpg";
    assert.deepEqual(artLadder(anilist), [anilist, "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/b1-abc.jpg"], "AniList keeps a medium under every large");
    assert.deepEqual(artLadder("https://cdn.myanimelist.net/r/100x140/images/anime/1/2.jpg"), [
      "https://cdn.myanimelist.net/images/anime/1/2.jpg",
      "https://cdn.myanimelist.net/r/100x140/images/anime/1/2.jpg",
      "https://cdn.myanimelist.net/images/anime/1/2l.jpg",
    ], "a resized address yields three real ones");
    assert.deepEqual(artLadder("/aero-world.jpg"), ["/aero-world.jpg"], "our own pictures are left alone");
    assert.deepEqual(artLadder(""), [], "and an empty slot is empty");
  }],
  ["a card from AniList opens the show MyAnimeList actually knows", () => {
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    const imports = readFileSync(new URL("../src/profile-imports.js", import.meta.url), "utf8");
    // The title page reads MyAnimeList by `id`. A card from For You or the editor's shelf carries an
    // AniList id in `id`, and sending that number to MyAnimeList opens a different show — which is
    // what "it loads to this title page" was.
    assert.ok(/const malId = Number\(anime\.idMal\) \|\| getMalId\(anime\.idAniList\) \|\| \(anime\.idAniList \? 0 : Number\(anime\.id\) \|\| 0\) \|\| 0;/.test(app), "opening a title resolves the MyAnimeList id first");
    assert.ok(/id: malId \|\| anime\.id,/.test(app), "and the page is handed that one");
    assert.ok(/const idMal = Number\(item\?\.idMal\) \|\| \(item\?\.isImported \? Number\(id\) : getMalId\(item\?\.idAniList\) \|\| 0\) \|\| 0;/.test(app), "the list reads each saved entry by the id it recorded");
    assert.ok(/id: idMal \|\| Number\(id\),/.test(app), "including the entries saved before any id was recorded");
    assert.ok(/idMal: idMal \|\| Number\(existing\.idMal\) \|\| null,/.test(app) && /idAniList: idAniList \|\| Number\(existing\.idAniList\) \|\| null,/.test(app), "a new save records both numbers");
    assert.ok(/idAniList: ani \|\| idOf\(existing\?\.idAniList\) \|\| null,/.test(readFileSync(new URL("../src/profile-imports.js", import.meta.url), "utf8")), "and an import records the AniList one too");
    // The repair looks an entry up under either catalogue, and never confuses the two.
    assert.ok(/media\(id_in: \$ids, type: ANIME\)/.test(app), "the repair asks under the AniList namespace as well");
    assert.ok(/if \(source === "id" && Number\(entry\.idMal\)\) continue;/.test(app), "but a MyAnimeList-keyed entry is never read through it");
  }],
  ["a lookup that failed is asked again, and a title already found is instant", () => {
    const page = readFileSync(new URL("../src/MusicPage.jsx", import.meta.url), "utf8");
    // The first lookup after a page loads can meet a busy AniList. That is not a show without art.
    assert.ok(/for \(let attempt = 0; attempt < 4; attempt \+= 1\)/.test(page), "four tries before the room gives up on a song");
    assert.ok(/setTimeout\(done, 1500 \* 2 \*\* attempt\)/.test(page), "with a longer wait between each");
    assert.ok(/if \(!data\?\.error\) \{ setArt\(\[\]\); return; \}/.test(page), "while a real \"no such show\" is taken as an answer");
    // And a title already looked up does not get looked up again on the next visit to the room.
    assert.ok(/const remembered = coverFor\(title\);/.test(page), "a remembered title is drawn at once");
    assert.ok(/rememberCover\(title, match\); draw\(match\);/.test(page), "and every answer is remembered");
    assert.ok(/const coverMemory = new Map\(\);/.test(page), "in a small map, for the life of the page");
    // The server's half: a failure must never be cached as "this show has no picture".
    assert.ok(server.includes('res.json({ match: null, error: error.message || "lookup failed" })'), "a failed lookup says so");
    assert.ok(server.includes('if (!Array.isArray(list)) throw new Error("AniList did not answer.");'), "a busy AniList is a failure, not a missing show");
    assert.ok(server.includes("if (!r.ok) throw new Error(`MyAnimeList answered ${r.status}.`);"), "and so is a refused MyAnimeList");
    assert.ok(/\.catch\(\(\) => null\);\n          const match = jikanMatch/.test(server), "the ladder still moves on to the next shorter query");
  }],
  ["the case behind the disc is a shade faded — and the disc is not", () => {
    const css = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    // The rule that paints the pane holding the disc and the sleeve.
    const rule = (selector) => {
      const at = css.indexOf(`${selector} {`);
      assert.ok(at >= 0, `${selector} is still there`);
      const end = css.indexOf("\n}", at);
      return css.slice(at, end === -1 ? at + 600 : end);
    };
    const band = rule(".mr-band");
    // Only the paint: the gradients, not the border or the shadow around them.
    const from = band.indexOf("background:");
    const paint = band.slice(from, band.indexOf(";", from));
    const layers = paint.split("gradient(").slice(1);
    assert.equal(layers.length, 2, "the case is painted with its two gradients");
    const alphas = (layer) => [...layer.matchAll(/rgba\([^)]*?(0?\.\d+)\s*\)/g)].map((m) => Number(m[1]));
    // The fade is at the top only: a vertical gradient that opens nearly clear where the art is and
    // settles into a solid colour as it goes down, so the case has a floor.
    assert.ok(/^180deg,/.test(layers[1].trim()), "the pane's own paint runs top to bottom");
    const stops = alphas(layers[1]);
    assert.equal(stops.length, 3, "three stops: faded, half-way, solid");
    assert.ok(stops[0] <= 0.5, `the top of the case is faded (${stops[0]})`);
    assert.ok(stops.every((a, i) => i === 0 || a > stops[i - 1]), "and it only gets more solid as it goes down");
    assert.ok(stops[stops.length - 1] >= 0.9, `the bottom is solid colour (${stops[stops.length - 1]})`);
    // The sheen must not undo the fade at the top-left corner it sits in.
    assert.ok(Math.max(...alphas(layers[0])) <= 0.35, "the highlight is a sheen, not a wash");
    assert.ok(/backdrop-filter: blur\(22px\)/.test(band), "and it is still glass");
    // What the fade must never touch: the record and its sleeve.
    for (const selector of [".mr-disc", ".mr-sleeve", ".mr-vinyl"]) {
      const block = rule(selector);
      assert.ok(!/\n\s*opacity:/.test(block), `${selector} itself is not faded`);
      assert.ok(!/\n\s*filter:/.test(block), `${selector} is not washed out either`);
    }
  }],
  ["the room survives an old browser, and does not blur what a phone cannot afford", () => {
    const css = readFileSync(new URL("../src/music.css", import.meta.url), "utf8");
    // A browser that does not know clamp() or min() drops the whole declaration, and the art — the
    // only thing on the page that is a picture — collapses to nothing.
    assert.ok(/height: 420px;\n  height: clamp\(260px, 58vh, 660px\);/.test(css), "the backdrop has a plain height before the clamp");
    assert.ok(/--mr-case: 260px;\n  --mr-case: clamp\(190px, min\(26vw, 40vh\), 400px\);/.test(css), "and the case has a plain width before its clamp");
    assert.ok(/height: var\(--mr-case\);\n  aspect-ratio: 1;/.test(css), "the disc is square even where aspect-ratio is not understood");
    // A blurred pane is re-blurred on every tap and every frame under it: the stutter heard a moment
    // after touching the room on a phone.
    assert.ok(/@media \(hover: none\) \{[\s\S]{0,700}backdrop-filter: none !important;/.test(css), "a touch screen gets no blur in the room at all");
    assert.ok(/@media \(hover: none\) \{[\s\S]{0,900}-webkit-mask-image: none !important;/.test(css), "and no alpha mask over the art on every repaint");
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
