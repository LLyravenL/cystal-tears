import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const frames = app.split('\n').filter(line => line.includes('<iframe') && line.includes('src={src}'));
assert.equal(frames.length, 2, 'Check both solo and watch-together provider frames');
for (const frame of frames) {
  assert.ok(!frame.includes("sandbox="), "Restore the original unsandboxed provider frames");
  assert.ok(frame.includes('allowFullScreen'));
  assert.ok(frame.includes('allow="autoplay; fullscreen; picture-in-picture"'));
  assert.ok(!/allow-popups|allow-top-navigation|allow-downloads/.test(frame));
}
const bilibili = readFileSync(new URL('../src/BilibiliFrame.jsx', import.meta.url), 'utf8');
assert.ok(bilibili.includes('sandbox="allow-scripts allow-same-origin allow-presentation"'), 'Bilibili restrictions remain unchanged');
console.log('Bugatti original solo/room embed permissions restored; Bilibili sandbox retained');
