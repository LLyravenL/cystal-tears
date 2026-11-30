import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/App.css", import.meta.url), "utf8");
const provider = vm.runInNewContext(`(${app.match(/porsche: (\{[^\n]+)/)[1].replace(/,$/, "")})`);
assert.equal(provider.label, "Porsche", "keep the saved provider and room key");
assert.equal(provider.variant, false, "do not promise a sub/dub selector that the URL does not support");
assert.equal(provider.note, "Available audio");
assert.equal(provider.url(101, 1, "sub"), "https://lunarx.to/anime/101/1/1/tv");
assert.equal(provider.url(21, 100, "dub"), "https://lunarx.to/anime/21/1/100/tv", "use the selected episode, independently of the prior audio setting");
assert.doesNotMatch(app, /nekowatch\.xyz|anilet\.fi/);

// The /tv route is player-focused: it can fill the ordinary responsive iframe without
// guessing an offset for another site's page layout. This tests our integration, not its uptime.
assert.match(css, /\.player-frame\s*\{[^}]*aspect-ratio:\s*16\s*\/\s*9[^}]*width:\s*100%/s);
assert.match(css, /\.player-frame-inner > iframe[\s\S]*?width:\s*100%;\s*height:\s*100%/);
assert.ok((app.match(/<div className="player-frame-inner">/g) || []).length >= 2, "solo and room players use the responsive frame");
assert.match(app, /else src = p\.url\(id, episode, variant\)/, "rooms use the same provider URL");
assert.match(app, /src = p\.url\(playerId, episode, variant\)/, "solo playback uses the AniList ID");
assert.doesNotMatch(app, /desktopEmbedProps|desktop-embed-clip/, "no fixed, device-dependent crop remains");
assert.match(app, /provider === "porsche" && !SPECIAL\[playerId\] \? "sub" : v/, "history reflects the sub-only server without changing special players");
console.log("Porsche: Lunar TV route, audio note, responsive framing and solo/room integration passed");
