import assert from 'node:assert/strict';
import { isLowPowerDevice } from '../src/weak-device.js';

function fakeWindow({ cores = 0, memory = 0, touch = false, narrow = false, motion = false, saveData = false } = {}) {
  return {
    matchMedia: (query) => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? motion
        : query === '(hover: none) and (pointer: coarse)' ? touch
        : query === '(max-width: 1024px)' ? narrow
        : false,
    }),
    navigator: {
      hardwareConcurrency: cores || undefined,
      deviceMemory: memory || undefined,
      connection: { saveData },
    },
  };
};

// Strong wired laptop: nothing to save, keep the default "high" profile.
assert.equal(isLowPowerDevice(fakeWindow({ cores: 8, memory: 16 })), false);
// Reduced motion: the site opts out of heavy effects — use the light profile.
assert.equal(isLowPowerDevice(fakeWindow({ cores: 8, memory: 16, motion: true })), true);
// Data-saver mode: also light.
assert.equal(isLowPowerDevice(fakeWindow({ cores: 8, memory: 16, saveData: true })), true);
// Fewer than 5 CPU cores → weak.
assert.equal(isLowPowerDevice(fakeWindow({ cores: 4 })), true);
assert.equal(isLowPowerDevice(fakeWindow({ cores: 2 })), true);
// Four gigabytes or less → weak.
assert.equal(isLowPowerDevice(fakeWindow({ cores: 0, memory: 4 })), true);
// Touch + small screen with no usable CPU/memory signal → weak.
assert.equal(isLowPowerDevice(fakeWindow({ touch: true, narrow: true })), true);
// Touch + small screen but the handset reports strong hardware: keep the default profile.
assert.equal(isLowPowerDevice(fakeWindow({ touch: true, narrow: true, cores: 8, memory: 8 })), false);
// Touch desktop-ish large screen with strong hardware: not weak.
assert.equal(isLowPowerDevice(fakeWindow({ touch: true, narrow: false, cores: 8, memory: 16 })), false);
// An old phone with no navigator info at all: conservative default still kept (no false positives).
assert.equal(isLowPowerDevice(fakeWindow({ touch: false, narrow: false })), false);
// No window / no matchMedia: never guess for a machine we cannot probe.
assert.equal(isLowPowerDevice(typeof window === 'undefined' ? undefined : window), false);
assert.equal(isLowPowerDevice(null), false);

console.log('Weak-device detection: reduced motion, data-saver, <=4 cores, <=4 GB, touch+narrow handsets detected; strong devices left at the default profile.');
