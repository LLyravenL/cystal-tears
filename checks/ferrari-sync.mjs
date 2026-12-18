// Ferrari host sync: the guest's decisions, the host's seek detection, and the wiring.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hostSeekDetected, planGuest, guestPosition, VIDRIFT_ORIGIN, DRIFT, SEEK_GAP, COMMAND_GAP } from "../src/ferrari-sync.js";

const base = { lastSeekAt: 0, lastCommandAt: 0 };
const types = (list) => list.map((c) => c.type);
const cases = [
  ["the origin is the documented VidRift origin", () => assert.equal(VIDRIFT_ORIGIN, "https://embed.vidrift.net")],
  ["a host seek is a jump beyond the expected position", () => {
    assert.equal(hostSeekDetected(100, 101), false);
    assert.equal(hostSeekDetected(100, 140), true);
    assert.equal(hostSeekDetected(100, 60), true);
  }],
  ["host playing, guest paused: play, and no seek when in step", () => {
    const now = 10000;
    const plan = planGuest({ ...base, now, host: { time: 50, playing: true, at: now }, guest: { time: 50, paused: true, at: now } });
    assert.deepEqual(types(plan), ["vidrift:play"]);
  }],
  ["host paused, guest playing: pause", () => {
    const now = 10000;
    const plan = planGuest({ ...base, now, host: { time: 50, playing: false, at: now }, guest: { time: 50, paused: false, at: now } });
    assert.deepEqual(types(plan), ["vidrift:pause"]);
  }],
  ["host and guest in step and matching: nothing to send", () => {
    const now = 10000;
    assert.deepEqual(planGuest({ ...base, now, host: { time: 50, playing: true, at: now }, guest: { time: 50, paused: false, at: now } }), []);
  }],
  ["guest far from the host: resume at the host's position", () => {
    const now = 10000;
    const plan = planGuest({ ...base, now, host: { time: 200, playing: false, at: now }, guest: { time: 50, paused: true, at: now } });
    assert.deepEqual(plan, [{ type: "vidrift:resume", currentTime: 200 }]);
  }],
  ["a playing host is extrapolated, so the guest seeks to where it is now", () => {
    const now = 10000;
    const plan = planGuest({ ...base, now, host: { time: 100, playing: true, at: now - 5000 }, guest: { time: 100, paused: false, at: now } });
    assert.deepEqual(types(plan), ["vidrift:resume"]);
    assert.ok(Math.abs(plan[0].currentTime - 105) < 0.01);
  }],
  ["no seek while the last one is recent", () => {
    const now = 10000;
    const plan = planGuest({ host: { time: 200, playing: false, at: now }, guest: { time: 50, paused: true, at: now }, now, lastSeekAt: now - (SEEK_GAP - 1), lastCommandAt: 0 });
    assert.deepEqual(plan, []);
  }],
  ["no play/pause while the last command is recent", () => {
    const now = 10000;
    const plan = planGuest({ host: { time: 50, playing: true, at: now }, guest: { time: 50, paused: true, at: now }, now, lastSeekAt: now, lastCommandAt: now - (COMMAND_GAP - 1) });
    assert.deepEqual(plan, []);
  }],
  ["no host yet: a guest that is playing is paused", () => {
    const now = 10000;
    assert.deepEqual(types(planGuest({ ...base, now, host: null, guest: { time: 1, paused: false, at: now } })), ["vidrift:pause"]);
  }],
  ["a guest with no reports yet is set to the host's position once", () => {
    const now = 10000;
    const first = planGuest({ ...base, now, host: { time: 30, playing: true, at: now }, guest: null });
    assert.equal(first[0].type, "vidrift:resume");
    const again = planGuest({ host: { time: 30, playing: true, at: now }, guest: null, now: now + 10000, lastSeekAt: now, lastCommandAt: now });
    assert.equal(again.some((c) => c.type === "vidrift:resume"), false);
  }],
  ["guest position is estimated from its last report while playing", () => {
    assert.equal(guestPosition({ time: 10, paused: false, at: 0 }, 2000), 12);
    assert.equal(guestPosition({ time: 10, paused: true, at: 0 }, 2000), 10);
  }],
  ["the room is wired to the Ferrari room player, with the documented commands", () => {
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    assert.ok(app.includes("else if (p.ferrari) return <FerrariRoom"));
    const room = readFileSync(new URL("../src/FerrariRoom.jsx", import.meta.url), "utf8");
    assert.ok(room.includes("VIDRIFT_ORIGIN"));
    assert.ok(room.includes("event.origin !== VIDRIFT_ORIGIN"));
    assert.ok(room.includes("event.source !== frame.current?.contentWindow"));
  }],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
