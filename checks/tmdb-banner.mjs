// Unit check for the TMDB banner matcher in src/catalogue.js (pickTmdbBackdrop).
import assert from "node:assert/strict";
import { pickTmdbBackdrop } from "../src/tmdb-match.js";

const cases = [
  ["uses Japanese animation with a backdrop (the usual match)", () => {
    const results = [
      { title: "Perfect Blue", original_language: "ja", genre_ids: [16, 53], backdrop_path: "/anim.jpg" },
    ];
    assert.equal(pickTmdbBackdrop(results, "Perfect Blue"), "/anim.jpg");
  }],
  ["falls back to an exact Japanese title match when the genre is not Animation", () => {
    const results = [
      { title: "Perfect Blue", original_title: "Perfect Blue", original_language: "ja", genre_ids: [53, 18], backdrop_path: "/film.jpg" },
    ];
    assert.equal(pickTmdbBackdrop(results, "Perfect Blue"), "/film.jpg");
  }],
  ["matches names that differ only in case or punctuation", () => {
    const results = [
      { name: "Perfect-Blue!", original_name: "パーフェクトブルー", original_language: "ja", genre_ids: [53], backdrop_path: "/x.jpg" },
    ];
    assert.equal(pickTmdbBackdrop(results, "perfect blue"), "/x.jpg");
  }],
  ["skips results without a backdrop", () => {
    const results = [
      { title: "Perfect Blue", original_language: "ja", genre_ids: [16], backdrop_path: null },
      { title: "Perfect Blue", original_language: "ja", genre_ids: [16], backdrop_path: "/second.jpg" },
    ];
    assert.equal(pickTmdbBackdrop(results, "Perfect Blue"), "/second.jpg");
  }],
  ["does not take a non-Japanese film with the same name", () => {
    const results = [
      { title: "Perfect Blue", original_language: "en", genre_ids: [53], backdrop_path: "/live.jpg" },
    ];
    assert.equal(pickTmdbBackdrop(results, "Perfect Blue"), null);
  }],
  ["returns null when nothing matches or nothing has a backdrop", () => {
    assert.equal(pickTmdbBackdrop([], "Perfect Blue"), null);
    assert.equal(pickTmdbBackdrop(null, "Perfect Blue"), null);
    assert.equal(pickTmdbBackdrop([{ title: "Other", original_language: "ja", genre_ids: [53], backdrop_path: "/o.jpg" }], "Perfect Blue"), null);
    assert.equal(pickTmdbBackdrop([{ title: "Perfect Blue", original_language: "ja", genre_ids: [16], backdrop_path: null }], "Perfect Blue"), null);
  }],
  ["an empty title never matches by name", () => {
    const results = [{ title: "", original_language: "ja", genre_ids: [53], backdrop_path: "/e.jpg" }];
    assert.equal(pickTmdbBackdrop(results, ""), null);
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (e) {
    failed += 1;
    console.log(`FAIL: ${name}\n${e.message}`);
  }
}
console.log(`tmdb banner (${cases.length} cases)`);
if (failed) process.exit(1);
