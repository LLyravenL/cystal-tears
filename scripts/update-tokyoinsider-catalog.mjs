// Import a supplied TokyoInsider index/autocomplete file, or refresh from the live site.
// Usage:
//   node scripts/update-tokyoinsider-catalog.mjs ./tokyoinsider-index.html
//   node scripts/update-tokyoinsider-catalog.mjs ./autocomplete.js
//   node scripts/update-tokyoinsider-catalog.mjs --live
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  parseTokyoInsiderIndex, parseTokyoInsiderAutocomplete,
  TOKYOINSIDER_INDEX_URL, TOKYOINSIDER_AUTOCOMPLETE_URL,
} from "../server/tokyoinsider.mjs";

const target = fileURLToPath(new URL("../data/tokyoinsider-catalog.json", import.meta.url));
const arg = process.argv[2];
if (!arg) {
  console.error("Provide an index HTML / autocomplete JS file, or --live.");
  process.exit(1);
}

let previous = { entries: [] };
try { previous = JSON.parse(readFileSync(target, "utf8")); } catch {}
const previousByUrl = new Map((previous.entries || []).map((e) => [e.url, e]));

async function readSource() {
  if (arg !== "--live") return readFileSync(arg, "utf8");
  const res = await fetch(TOKYOINSIDER_AUTOCOMPLETE_URL, { signal: AbortSignal.timeout(20000) });
  if (res.ok) {
    const text = await res.text();
    if (parseTokyoInsiderAutocomplete(text).length) return text;
  }
  const index = await fetch(TOKYOINSIDER_INDEX_URL, { signal: AbortSignal.timeout(20000) });
  if (!index.ok) throw new Error(`TokyoInsider index answered ${index.status}`);
  return index.text();
}

const text = await readSource();
let entries = parseTokyoInsiderAutocomplete(text);
if (!entries.length) entries = parseTokyoInsiderIndex(text);
if (!entries.length) {
  console.error("No valid TokyoInsider series links were found in the source.");
  process.exit(1);
}
const merged = entries.map((e) => ({ ...previousByUrl.get(e.url), title: e.title, url: e.url }));
merged.sort((a, b) => a.title.localeCompare(b.title));
writeFileSync(target, JSON.stringify({ complete: true, entries: merged }, null, 2) + "\n");
console.log(`Wrote ${merged.length} verified TokyoInsider links to data/tokyoinsider-catalog.json`);
