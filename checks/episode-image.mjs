// Checks for episode image delivery (server/episode-images.mjs): the Accept header asked of upstream.
import assert from "node:assert/strict";
import { ACCEPT_HEADER } from "../server/episode-images.mjs";

const cases = [
  ["the Accept header does not ask for AVIF (Android 6 cannot show it)", () => {
    assert.ok(!/avif/i.test(ACCEPT_HEADER), ACCEPT_HEADER);
  }],
  ["the Accept header still asks for WebP, PNG and JPEG first", () => {
    const types = ACCEPT_HEADER.split(",").map((t) => t.split(";")[0].trim());
    assert.deepEqual(types.slice(0, 3), ["image/webp", "image/png", "image/jpeg"]);
  }],
  ["the Accept header keeps a wildcard fallback so CDNs do not reject the request", () => {
    assert.ok(ACCEPT_HEADER.includes("*/*"));
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (e) {
    failed += 1;
    console.log(`FAIL: ${name}\n${e.message}`);
  }
}
console.log(`episode image (${cases.length} cases)`);
if (failed) process.exit(1);
