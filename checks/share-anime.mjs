// Checks for the share-link page (api/share-anime.js): Open Graph HTML, escaping, synopsis, handler.
import assert from "node:assert/strict";
import handler, { buildShareHtml, cleanSynopsis, escapeHtml } from "../api/share-anime.js";

const cases = [
  ["the page carries Open Graph and Twitter tags for the anime", () => {
    const html = buildShareHtml({
      origin: "https://crystal-tears.vercel.app",
      anime: { id: 5680, title: "Perfect Blue", synopsis: "A short synopsis.", image: "https://image.tmdb.org/t/p/w1280/x.jpg" },
    });
    assert.match(html, /<meta property="og:title" content="Perfect Blue">/);
    assert.match(html, /<meta property="og:description" content="A short synopsis.">/);
    assert.match(html, /<meta property="og:image" content="https:\/\/image\.tmdb\.org\/t\/p\/w1280\/x\.jpg">/);
    assert.match(html, /<meta property="og:url" content="https:\/\/crystal-tears\.vercel\.app\/share\/anime\/5680">/);
    assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
  }],
  ["people are sent on to the app's title page", () => {
    const html = buildShareHtml({ origin: "https://x.test", anime: { id: 42, title: "T", synopsis: "", image: "https://x.test/a.jpg" } });
    assert.match(html, /location\.replace\("\/\?anime=42"\)/);
    assert.match(html, /<meta http-equiv="refresh" content="0; url=\/\?anime=42">/);
  }],
  ["titles and descriptions are escaped, so they cannot inject markup", () => {
    const html = buildShareHtml({
      origin: "https://x.test",
      anime: { id: 1, title: `<script>alert("x")</script> & "q"`, synopsis: "<b>bold</b>", image: "https://x.test/a.jpg" },
    });
    assert.ok(!html.includes("<script>alert"), "raw script tag must not appear");
    assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; &amp; &quot;q&quot;/);
    assert.match(html, /&lt;b&gt;bold&lt;\/b&gt;/);
  }],
  ["escapeHtml handles all five characters and empty values", () => {
    assert.equal(escapeHtml(`&<>"'`), "&amp;&lt;&gt;&quot;&#39;");
    assert.equal(escapeHtml(undefined), "");
  }],
  ["the synopsis drops the MAL rewrite tag, collapses spaces and is shortened", () => {
    assert.equal(cleanSynopsis("  Hello \n\n world.\n\n[Written by MAL Rewrite]"), "Hello world.");
    const long = "word ".repeat(100);
    const short = cleanSynopsis(long, 50);
    assert.ok(short.length <= 50 && short.endsWith("…"), short);
  }],
  ["the handler returns the page with the TMDB banner when Tenrai and TMDB answer", async () => {
    const realFetch = globalThis.fetch;
    process.env.VITE_TMDB_API_KEY = "test-key";
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes("api.tenrai.org/v1/anime/5680/full")) {
        return Response.json({ data: { mal_id: 5680, title: "Perfect Blue", title_english: "Perfect Blue", synopsis: "Synopsis.", images: { jpg: { large_image_url: "https://cdn/x.jpg" } } } });
      }
      if (u.includes("api.themoviedb.org/3/search/movie")) {
        return Response.json({ results: [{ title: "Perfect Blue", original_language: "ja", genre_ids: [53], backdrop_path: "/backdrop.jpg" }] });
      }
      if (u.includes("api.themoviedb.org/3/search/tv")) return Response.json({ results: [] });
      throw new Error("unexpected " + u);
    };
    try {
      const sent = await runHandler({ query: { id: "5680" }, headers: { host: "crystal-tears.vercel.app" } });
      assert.equal(sent.status, 200);
      assert.match(sent.headers["Content-Type"], /text\/html/);
      assert.match(sent.body, /<meta property="og:image" content="https:\/\/image\.tmdb\.org\/t\/p\/w1280\/backdrop\.jpg">/);
      assert.match(sent.body, /<meta property="og:title" content="Perfect Blue">/);
    } finally {
      globalThis.fetch = realFetch;
      delete process.env.VITE_TMDB_API_KEY;
    }
  }],
  ["the handler falls back to the MAL image when TMDB has no backdrop", async () => {
    const realFetch = globalThis.fetch;
    process.env.VITE_TMDB_API_KEY = "test-key";
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes("/anime/7/full")) return Response.json({ data: { title: "Seven", synopsis: "", images: { jpg: { large_image_url: "https://cdn/seven.jpg" } } } });
      return Response.json({ results: [] });
    };
    try {
      const sent = await runHandler({ query: { id: "7" }, headers: { host: "h.test" } });
      assert.match(sent.body, /<meta property="og:image" content="https:\/\/cdn\/seven\.jpg">/);
    } finally {
      globalThis.fetch = realFetch;
      delete process.env.VITE_TMDB_API_KEY;
    }
  }],
  ["a bad id gets a 404 and no page", async () => {
    const sent = await runHandler({ query: { id: "abc" }, headers: { host: "h.test" } });
    assert.equal(sent.status, 404);
    assert.equal(sent.body, "Not found");
  }],
];

// Minimal stand-in for the Vercel response object.
function runHandler(req) {
  const out = { status: 0, headers: {}, body: "" };
  const res = {
    setHeader(name, value) { out.headers[name] = value; },
    status(code) { out.status = code; return res; },
    send(body) { out.body = body; return res; },
  };
  return handler(req, res).then(() => out);
}

let failed = 0;
for (const [name, fn] of cases) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
  } catch (e) {
    failed += 1;
    console.log(`FAIL: ${name}\n${e.message}`);
  }
}
console.log(`share anime (${cases.length} cases)`);
if (failed) process.exit(1);
