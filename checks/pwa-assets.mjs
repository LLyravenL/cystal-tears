// Checks the PWA files: manifest JSON, icon files and their PNG sizes, and service worker syntax.
// Run after `npm run build` (reads dist/ when present, otherwise public/).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const root = existsSync("dist/manifest.webmanifest") ? "dist" : "public";
const read = (rel) => readFileSync(path.join(root, rel));

function pngSize(buf) {
  assert.equal(buf.readUInt32BE(0), 0x89504e47, "not a PNG");
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

const cases = [
  ["manifest is valid and standalone", () => {
    const m = JSON.parse(read("manifest.webmanifest").toString("utf8"));
    assert.equal(m.name, "Crystal Tears");
    assert.equal(m.display, "standalone");
    assert.equal(m.start_url, "/");
    assert.equal(m.scope, "/");
    assert.ok(m.icons.some((i) => i.sizes === "192x192"));
    assert.ok(m.icons.some((i) => i.sizes === "512x512" && i.purpose === "any"));
    assert.ok(m.icons.some((i) => i.purpose === "maskable"));
  }],
  ["every manifest icon exists and has the declared size", () => {
    const m = JSON.parse(read("manifest.webmanifest").toString("utf8"));
    for (const icon of m.icons) {
      const { w, h } = pngSize(read(icon.src.replace(/^\//, "")));
      const [dw, dh] = icon.sizes.split("x").map(Number);
      assert.equal(w, dw, `${icon.src} width`);
      assert.equal(h, dh, `${icon.src} height`);
    }
  }],
  ["apple touch icon is 180px", () => {
    const { w, h } = pngSize(read("icons/apple-touch-icon.png"));
    assert.equal(w, 180);
    assert.equal(h, 180);
  }],
  ["service worker parses", () => {
    execFileSync(process.execPath, ["--check", path.join(root, "sw.js")]);
  }],
  ["service worker never caches live data routes", () => {
    const sw = read("sw.js").toString("utf8");
    for (const route of ["/api", "/socket.io", "/tenrai-api", "/tmdb-"]) {
      assert.ok(sw.includes(`"${route}`), `missing bypass for ${route}`);
    }
  }],
  ["index.html links the manifest and icons", () => {
    const html = (existsSync("dist/index.html") ? readFileSync("dist/index.html") : readFileSync("index.html")).toString("utf8");
    assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/);
    assert.match(html, /rel="apple-touch-icon"/);
    assert.match(html, /viewport-fit=cover/);
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try {
    fn();
    console.log("PASS:", name);
  } catch (e) {
    failed++;
    console.error("FAIL:", name, "\n ", e.message);
  }
}
if (failed) process.exit(1);
console.log(`PASS: pwa assets (${cases.length} cases)`);
