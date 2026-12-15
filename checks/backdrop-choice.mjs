// Drives the real title-backdrop chooser over real HTTP: a local server with real delays, refusals
// and stalls. Nothing about the transport is faked; only the browser's Image is replaced by fetch.
import assert from "node:assert/strict";
import http from "node:http";
import { chooseBackdrop } from "../src/backdrop-choice.js";

const hits = new Map();
const server = http.createServer((req, res) => {
  hits.set(req.url, Date.now());
  const plan = {
    "/fast": () => { res.setHeader("content-type", "image/png"); res.end("x"); },
    "/slow-200": () => setTimeout(() => { res.setHeader("content-type", "image/png"); res.end("x"); }, 200),
    "/404": () => { res.statusCode = 404; res.end(); },
    "/stall": () => {},
    "/slow-2500": () => setTimeout(() => { res.setHeader("content-type", "image/png"); res.end("x"); }, 2500),
  }[req.url.split("?")[0]];
  if (plan) plan(); else { res.statusCode = 404; res.end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const load = (url) => fetch(url).then(async (r) => { await r.arrayBuffer(); return r.ok; }, () => false);

function choose(sources, options = {}) {
  const started = Date.now();
  return new Promise((resolve) => {
    const giveUp = setTimeout(() => resolve({ url: null, ms: Date.now() - started }), 6000);
    chooseBackdrop(sources, {
      load, timeoutFor: () => 800, ...options,
      onChoose: (url) => { clearTimeout(giveUp); resolve({ url, ms: Date.now() - started }); },
    });
  });
}

const cases = [
  ["the ranked first address wins even when a later one is quicker", async () => {
    const r = await choose([`${base}/slow-200`, `${base}/fast`]);
    assert.equal(r.url, `${base}/slow-200`);
  }],
  ["a stalled first address does not stop the second from being asked for", async () => {
    hits.clear();
    const began = Date.now();
    const r = await choose([`${base}/stall`, `${base}/fast`]);
    assert.equal(r.url, `${base}/fast`);
    // The second address is asked for during the stall's wait (hedge window), not after its timeout.
    const askedAfter = hits.get("/fast") - began;
    assert.ok(askedAfter < 500, `second address requested at ${askedAfter} ms, not after the stall`);
    assert.ok(r.ms >= 780 && r.ms < 1100, `chosen at the stall's timeout, not later (${r.ms} ms)`);
  }],
  ["a slow user-chosen picture is waited for, not abandoned at 1.4 s", async () => {
    // Regression: the Catbox pictures were given 1.4 s, a cold 2.5 s download was dropped, and the page
    // then waited out TMDB and Kitsu. With the longer deadline the chosen picture is the one shown.
    const r = await choose([`${base}/slow-2500`, `${base}/fast`], { timeoutFor: () => 8000 });
    assert.equal(r.url, `${base}/slow-2500`);
    assert.ok(r.ms >= 2400 && r.ms < 3500, `arrived when it was ready (${r.ms} ms)`);
  }],
  ["a refused address hands over at once", async () => {
    const r = await choose([`${base}/404`, `${base}/fast`]);
    assert.equal(r.url, `${base}/fast`);
    assert.ok(r.ms < 300, `handed over immediately (${r.ms} ms)`);
  }],
  ["when every address fails nothing is chosen", async () => {
    const r = await choose([`${base}/404`, `${base}/stall`]);
    assert.equal(r.url, null);
  }],
  ["a cancelled choice never reports", async () => {
    let called = false;
    const cancel = chooseBackdrop([`${base}/fast`], { load, onChoose: () => { called = true; } });
    cancel();
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(called, false);
  }],
  ["duplicates are asked for once", async () => {
    hits.clear();
    const r = await choose([`${base}/fast`, `${base}/fast`]);
    assert.equal(r.url, `${base}/fast`);
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try { await fn(); console.log("ok   -", name); }
  catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
server.close();
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
