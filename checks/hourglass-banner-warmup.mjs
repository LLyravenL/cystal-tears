// The server's Catbox route, driven over real HTTP. Only the Catbox address is redirected to a local
// server with a real delay; the route, the cache and the response are the real code.
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import { installHourglassBanner } from "../server/hourglass-banner.mjs";

const PNG = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(4096, 7)]);
let upstreamHits = 0;
const origin = http.createServer((req, res) => {
  upstreamHits += 1;
  setTimeout(() => { res.setHeader("content-type", "image/png"); res.end(PNG); }, 2500);
});
await new Promise((r) => origin.listen(0, "127.0.0.1", r));
const localFetch = (_url, init) => fetch(`http://127.0.0.1:${origin.address().port}/uhsqvs.png`, init);

const app = express();
installHourglassBanner(app, { fetchImpl: localFetch });
const server = app.listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const base = `http://127.0.0.1:${server.address().port}`;

// The picture is fetched once at start-up, before any visitor asks for it.
await new Promise((r) => setTimeout(r, 3500));
assert.equal(upstreamHits, 1, "warmed at start-up");

const started = Date.now();
const answer = await fetch(`${base}/api/hourglass-banner`);
const body = Buffer.from(await answer.arrayBuffer());
const took = Date.now() - started;
assert.equal(answer.status, 200);
assert.equal(answer.headers.get("content-type"), "image/png");
assert.ok(body.equals(PNG), "the exact picture is served");
assert.ok(took < 500, `served from memory, not refetched (${took} ms)`);
assert.equal(upstreamHits, 1, "no second upstream fetch");

console.log("ok   - warmed at start-up, served from memory");
server.close();
origin.close();
process.exit(0);
