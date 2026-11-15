import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const frames = app.split('\n').filter(line => line.includes('<iframe') && line.includes('src={src}'));
assert.equal(frames.length, 2, 'Check both solo and watch-together provider frames');
for (const frame of frames) {
  assert.ok(frame.includes('sandbox={!special && provider === "bugatti" ? "allow-scripts allow-same-origin allow-presentation" : undefined}'), 'Restrict Bugatti only, not special fallbacks or other servers');
  assert.ok(frame.includes('allowFullScreen'));
  assert.ok(frame.includes('allow="autoplay; fullscreen; picture-in-picture"'));
  assert.ok(!/allow-popups|allow-top-navigation|allow-downloads/.test(frame));
}
console.log('Bugatti solo/room iframe sandbox blocks popups and parent navigation while preserving media permissions');
