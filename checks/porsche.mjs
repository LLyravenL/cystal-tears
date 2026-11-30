import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/App.css", import.meta.url), "utf8");
const provider = vm.runInNewContext(`(${app.match(/porsche: (\{[^\n]+)/)[1].replace(/,$/, "")})`);
assert.equal(provider.label, "Porsche", "keep the saved provider and room key");
assert.equal(provider.variant, false, "AniLet defaults to subtitled audio; do not promise a dub switch");
assert.equal(provider.note, "Sub only");
assert.equal(provider.desktopEmbed, true);
assert.equal(provider.url(101, 1, "sub"), "https://anilet.fi/anime/101/watch/1");
assert.equal(provider.url(21, 12, "dub"), "https://anilet.fi/anime/21/watch/12", "the episode changes, not the audio");
assert.doesNotMatch(app, /nekowatch\.xyz/);

// The fixed desktop iframe stays in AniLet's <=1100px single-column breakpoint.
// The published CSS uses 24px side margins, a 66px header, and a 16:9 player.
const number = (name) => Number(app.match(new RegExp(`const ${name} = ([0-9.]+);`))[1]);
const width = number("DESKTOP_EMBED_WIDTH");
const left = number("DESKTOP_PLAYER_LEFT");
const top = number("DESKTOP_PLAYER_TOP");
const playerWidth = number("DESKTOP_PLAYER_WIDTH");
const playerHeight = number("DESKTOP_PLAYER_HEIGHT");
assert.equal(width, 1080);
assert.equal(left, 24);
assert.equal(top, 66);
assert.equal(playerWidth, width - 2 * left);
assert.equal(playerHeight, playerWidth * 9 / 16);
assert.match(css, /\.desktop-embed-clip[\s\S]*?overflow:\s*hidden/);
assert.equal((app.match(/useDesktopEmbedScale\((?:iframeRef|soloIframeRef), desktopMode\)/g) || []).length, 2, "solo and room players share the crop");
assert.match(app, /desktopEmbedProps\(desktopMode, embedScale\)/);
assert.match(app, /provider === "porsche" && !SPECIAL\[playerId\] \? "sub" : v/, "history reflects the sub-only server without changing special players");
console.log("Porsche: AniLet episode URL, sub-only UI, crop geometry and solo/room integration passed");
