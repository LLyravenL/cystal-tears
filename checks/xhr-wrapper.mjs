// Unit check for src/xhr.js and apiJson in src/network.js.
// Uses a fake XMLHttpRequest because Node has none. No network access.
import assert from "node:assert/strict";
import { xhrRequest, xhrJson } from "../src/xhr.js";

// Fake XHR: each test sets `plan` to decide how the request completes.
let plan = null;
const sent = [];
class FakeXHR {
  constructor() {
    this.readyState = 0;
    this.status = 0;
    this.responseText = "";
    this.headers = {};
    this.aborted = false;
    this.withCredentials = false;
  }
  open(method, url, async) {
    Object.assign(this, { method, url, async });
  }
  setRequestHeader(name, value) {
    this.headers[name] = value;
  }
  send(body) {
    sent.push({ method: this.method, url: this.url, headers: this.headers, body });
    if (plan?.throwOnSend) throw new Error("send blocked");
    if (plan?.hang) return; // never completes: exercises the timeout path
    setTimeout(() => {
      if (plan?.networkError) {
        this.onerror?.();
        return;
      }
      this.readyState = 4;
      this.status = plan.status;
      this.responseText = plan.text;
      this.onreadystatechange?.();
    }, 0);
  }
  abort() {
    this.aborted = true;
    this.readyState = 4;
    this.status = 0;
  }
}
globalThis.XMLHttpRequest = FakeXHR;

const pass = [];
const check = (name, fn) => pass.push([name, fn]);

check("2xx JSON resolves with parsed data and sends headers/body", async () => {
  plan = { status: 200, text: '{"data":{"ok":true}}' };
  const d = await xhrJson("/tenrai-api/anime/1/full", {
    method: "post",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: '{"x":1}',
  });
  assert.deepEqual(d, { data: { ok: true } });
  const last = sent.at(-1);
  assert.equal(last.method, "POST");
  assert.equal(last.url, "/tenrai-api/anime/1/full");
  assert.equal(last.headers.Accept, "application/json");
  assert.equal(last.body, '{"x":1}');
});

check("non-2xx rejects with status and parsed error body", async () => {
  plan = { status: 429, text: '{"error":"slow down"}' };
  await assert.rejects(xhrJson("/x"), (e) => e.status === 429 && e.data.error === "slow down");
});

check("xhrRequest resolves non-2xx responses instead of throwing", async () => {
  plan = { status: 404, text: "" };
  const r = await xhrRequest("/missing");
  assert.equal(r.ok, false);
  assert.equal(r.status, 404);
  assert.equal(r.data, null);
});

check("2xx with invalid JSON rejects", async () => {
  plan = { status: 200, text: "<html>captive portal</html>" };
  await assert.rejects(xhrJson("/x"), /not valid JSON/);
});

check("network failure (status 0) rejects", async () => {
  plan = { networkError: true };
  await assert.rejects(xhrJson("/x"), /Network request failed/);
});

check("synchronous send failure rejects", async () => {
  plan = { throwOnSend: true };
  await assert.rejects(xhrRequest("/x"), /send blocked/);
});

check("hung request times out and aborts", async () => {
  plan = { hang: true };
  const before = sent.length;
  const xhrRef = { current: null };
  const origOpen = FakeXHR.prototype.open;
  FakeXHR.prototype.open = function (...args) {
    xhrRef.current = this;
    return origOpen.apply(this, args);
  };
  try {
    await assert.rejects(xhrRequest("/slow", { timeout: 30 }), /timed out/);
    assert.equal(sent.length, before + 1);
    assert.equal(xhrRef.current.aborted, true);
  } finally {
    FakeXHR.prototype.open = origOpen;
  }
});

check("apiJson dispatches ct-access-expired on SITE_LOCKED and rejects", async () => {
  const target = new EventTarget();
  globalThis.window = { dispatchEvent: (e) => target.dispatchEvent(e) };
  let fired = 0;
  target.addEventListener("ct-access-expired", () => fired++);
  const { apiJson } = await import("../src/network.js");
  plan = { status: 401, text: '{"error":"Enter the site password first.","code":"SITE_LOCKED"}' };
  await assert.rejects(apiJson("/api/anilist", { method: "POST" }), (e) => e.status === 401 && e.code === "SITE_LOCKED");
  assert.equal(fired, 1);
  delete globalThis.window;
});

check("apiJson resolves the body for 2xx without firing the lock event", async () => {
  const { apiJson } = await import("../src/network.js");
  globalThis.window = { dispatchEvent: () => assert.fail("should not fire lock event") };
  plan = { status: 200, text: '{"data":{"Media":null}}' };
  const d = await apiJson("/api/anilist", { method: "POST" });
  assert.deepEqual(d, { data: { Media: null } });
  delete globalThis.window;
});

check("apiJson rejects a 2xx response that is not JSON", async () => {
  const { apiJson } = await import("../src/network.js");
  plan = { status: 200, text: "<html>proxy error</html>" };
  await assert.rejects(apiJson("/api/anilist", { method: "POST" }), /not valid JSON/);
});

let failed = 0;
for (const [name, fn] of pass) {
  try {
    await fn();
    console.log("PASS:", name);
  } catch (e) {
    failed++;
    console.error("FAIL:", name, "\n ", e.message);
  }
}
if (failed) process.exit(1);
console.log(`PASS: xhr wrapper checks (${pass.length} cases)`);
