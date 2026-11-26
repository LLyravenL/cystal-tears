import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { forYouScrollDistance } from "../src/shelf-scroll.js";

assert.equal(forYouScrollDistance(112, 12, true), 124, "phones move one card including its gap");
assert.equal(forYouScrollDistance(150, 15, false), 495, "tablets and desktops move three cards including gaps");
assert.equal(forYouScrollDistance(0, 0, true), 0);
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
assert.match(app, /<Shelf cardStep title="For You"/);
assert.match(app, /matchMedia\("\(max-width: 600px\)"\)/);
console.log("PASS: For You shelf arrow distances");
