import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/App.css", import.meta.url), "utf8");
const provider = vm.runInNewContext(`(${app.match(/porsche: (\{[^\n]+)/)[1].replace(/,$/, "")})`);
assert.equal(provider.label, "Porsche", "keep the saved provider and room key");
assert.equal(provider.variant, false, "do not promise a sub/dub selector that the URL does not support");
assert.equal(provider.url(101, 1, "sub"), "https://plyr.animex.one/e/101/1?autoplay=1");
assert.equal(provider.url(21, 100, "dub"), "https://plyr.animex.one/e/21/100?autoplay=1", "use the selected episode, independently of the prior audio setting");
assert.equal(provider.progress, "aniembed", "Porsche feeds the episode progress bar through the AniEmbed protocol");
assert.doesNotMatch(app, /nekowatch\.xyz|anilet\.fi/);

// The AniEmbed player fills the ordinary responsive iframe. This tests our integration, not its uptime.
assert.match(app, /if \(!special && provider === "porsche"\)\s*return <AniEmbedRoom/, "Porsche mounts the AniEmbed room player");
assert.match(css, /\.player-frame\s*\{[^}]*aspect-ratio:\s*16\s*\/\s*9[^}]*width:\s*100%/s);
assert.match(css, /\.player-frame-inner > iframe[\s\S]*?width:\s*100%;\s*height:\s*100%/);
assert.ok((app.match(/<div className="player-frame-inner">/g) || []).length >= 2, "solo and room players use the responsive frame");
assert.match(app, /else src = p\.url\(id, episode, variant\)/, "rooms use the same provider URL");
assert.match(app, /src = p\.url\(playerId, episode, variant\)/, "solo playback uses the AniList ID");
assert.doesNotMatch(app, /desktopEmbedProps|desktop-embed-clip/, "no fixed, device-dependent crop remains");
assert.match(app, /provider === "porsche" && !SPECIAL\[playerId\] \? "sub" : v/, "history reflects the sub-only server without changing special players");
console.log("Porsche: AniEmbed route, progress protocol, responsive framing and solo/room integration passed");
