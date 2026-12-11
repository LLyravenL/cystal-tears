import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const community = readFileSync(new URL("../src/Community.jsx", import.meta.url), "utf8");
const server = readFileSync(new URL("../server/index.mjs", import.meta.url), "utf8");
assert.doesNotMatch(app, /AnigatoRoom|anigato-room-sync/, "Aston Martin does not mount room-sync logic");
assert.match(app, /if \(!special && provider === "mclaren"\)[\s\S]*?return <AniEmbedRoom/, "McLaren retains AniEmbed synchronization");
assert.match(app, /title=\{`\$\{selection\.title\} — independent room player`\}/, "Aston Martin uses the generic independent room iframe");
assert.match(community, /const roomFullscreenable[^\n]*selection\.provider === "astonmartin"/, "Aston Martin keeps the Watch2Gether fullscreen button");
assert.match(community, /INDEPENDENT PLAYBACK/, "the room identifies independent anime playback");
assert.match(server, /\["mclaren", "koenigsegg"\]\.includes\(sel\.provider\)/, "only McLaren and Anixo hosts publish synchronized telemetry");
console.log("PASS: Aston Martin remains independent in Watch2Gether and retains fullscreen");
