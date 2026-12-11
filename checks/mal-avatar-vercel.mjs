import assert from "node:assert/strict";
import { resolveMalAvatar, default as handler } from "../api/mal-avatar.js";

const avatarUrl = "https://cdn.myanimelist.net/s/common/userimages/a8e8364e-1f05-413c-b82c-e552ed024294_225w?s=104fda2328af749bb2669c0892ac1bb8";
const response = (status, body) => ({ status, ok: status >= 200 && status < 300, text: async () => body });

const cases = [
  ["Vercel egress reads an avatar directly from MAL when its HTML includes it", async () => {
    const calls = [];
    const result = await resolveMalAvatar("Leloill-vi", async (url, options) => {
      calls.push({ url, options });
      return response(200, `<div class="user-image"><img src="${avatarUrl}"></div>`);
    });
    assert.equal(result.avatar, avatarUrl);
    assert.equal(result.malAvatarFound, true);
    assert.equal(calls.length, 1, "Jikan is not called when MAL succeeds");
    assert.equal(calls[0].options.headers.Referer, "https://myanimelist.net/");
  }],
  ["Vercel egress extracts an avatar from MAL Open Graph metadata", async () => {
    const calls = [];
    const ogAvatar = "https://cdn.myanimelist.net/s/common/userimages/og-avatar.jpg";
    const result = await resolveMalAvatar("Leloill-vi", async (url) => {
      calls.push(url);
      return response(200, `<html><head><meta property="og:image" content="${ogAvatar}"></head></html>`);
    });
    assert.equal(result.avatar, ogAvatar);
    assert.equal(result.malAvatarFound, true);
    assert.equal(calls.length, 1, "Jikan is not called when MAL's OG image is available");
  }],
  ["Vercel egress uses Jikan only if MAL blocks profile HTML", async () => {
    const calls = [];
    const result = await resolveMalAvatar("Leloill-vi", async (url) => {
      calls.push(url);
      if (url.includes("myanimelist.net/profile")) return response(202, "Accepted");
      return response(200, JSON.stringify({ data: { images: { jpg: { image_url: avatarUrl } } } }));
    });
    assert.equal(result.avatar, avatarUrl);
    assert.equal(result.malProfileStatus, 202);
    assert.equal(result.jikanAvatarFound, true);
    assert.equal(calls.length, 2);
  }],
  ["an avatar lookup failure stays optional and reports source status", async () => {
    const result = await resolveMalAvatar("Leloill-vi", async (url) => response(url.includes("myanimelist.net/profile") ? 202 : 502, "upstream unavailable"));
    assert.deepEqual(result, {
      avatar: "",
      malProfileStatus: 202,
      malAvatarFound: false,
      jikanStatus: 502,
      jikanAvatarFound: false,
    });
  }],
  ["the Vercel route rejects invalid usernames", async () => {
    const req = { method: "GET", query: { username: "../bad" } };
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
      setHeader() {},
    };
    await handler(req, res);
    assert.equal(res.statusCode, 400);
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try {
    await fn();
    console.log("ok   -", name);
  } catch (error) {
    failed++;
    console.log("FAIL -", name, "\n     ", error.stack || error.message);
  }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
