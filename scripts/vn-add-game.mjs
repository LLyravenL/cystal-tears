// Puts a visual novel into the cloud store.
//
//   node scripts/vn-add-game.mjs <folder> --id kanon --title "Kanon" --engine rlvm [--language Japanese]
//
// Walks the folder, writes every file under games/<id>/, generates the manifest the runtime stages
// from, and adds the title to the shelf. Which store it writes to comes from the same environment
// as the server (VN_DRIVER / VN_S3_*), so this is how a game reaches R2 too — not just a laptop.
//
// Point it at the folder holding Gameexe.ini and Seen.txt. Some releases put those in a
// KINETICDATA or REALLIVEDATA subfolder; point it at that one instead, because rlvm expects them
// directly under the game root.
//
// This only ever copies files you already have. It uploads nothing from the internet.

import { readdir, stat } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { readFile } from "node:fs/promises";
import { createStoreFromEnv } from "../server/vn-cloud.mjs";

const args = process.argv.slice(2);
const folder = args.find((a) => !a.startsWith("--"));
const flag = (name) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};

const id = flag("id");
const title = flag("title") || id;
const engine = flag("engine") || "rlvm";
const language = flag("language");

if (!folder || !id) {
  console.error("usage: node scripts/vn-add-game.mjs <folder> --id <id> [--title T] [--engine E] [--language L]");
  process.exit(2);
}
if (!/^[a-z0-9._-]+$/i.test(id)) {
  console.error(`--id must be a plain name (letters, digits, . _ -). Got "${id}".`);
  process.exit(2);
}

const root = resolve(folder);
const { driver } = createStoreFromEnv(process.env, { log: (m) => console.warn(m) });

// --- walk ------------------------------------------------------------------

async function walk(dir, out = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

const files = await walk(root);
if (!files.length) {
  console.error(`No files under ${root}.`);
  process.exit(1);
}

// A RealLive game is recognisable, and pointing the tool at the wrong folder is the most likely
// mistake — the engine would boot and find nothing. Warn rather than upload 2 GB of the wrong thing.
const names = files.map((f) => relative(root, f).toLowerCase());
const markers = {
  rlvm: ["gameexe.ini", "seen.txt"],
  onscripter: ["nscript.dat", "0.txt", "00.txt"],
  kirikiri: [".xp3"],
  siglus: ["scene.pck"],
  renpy: ["script_version.txt"],
};
const wanted = markers[engine] || [];
const found = wanted.filter((marker) =>
  marker.startsWith(".") ? names.some((n) => n.endsWith(marker)) : names.some((n) => n === marker || n.endsWith(sep + marker)),
);
if (wanted.length && !found.length) {
  console.error(
    `\nThat folder does not look like a ${engine} game.\n`
    + `  expected one of: ${wanted.join(", ")}\n`
    + `  top level holds: ${(await readdir(root)).slice(0, 12).join(", ")}\n`
    + `\nFor RealLive, point at the folder holding Gameexe.ini (sometimes KINETICDATA or REALLIVEDATA).\n`,
  );
  process.exit(1);
}

// --- upload ----------------------------------------------------------------

const manifest = { id, title, engine, files: [] };
let bytes = 0;
let count = 0;
const started = Date.now();

for (const file of files) {
  const path = relative(root, file).split(sep).join("/");
  // A path that would escape the game's own folder is refused here rather than written somewhere
  // surprising — the same guard the read side applies.
  if (path.split("/").some((part) => part === ".." || part === ".")) {
    console.warn(`skipping ${path}: unsafe path`);
    continue;
  }
  const info = await stat(file);
  await driver.put(`games/${id}/${path}`, await readFile(file));
  manifest.files.push({ path, size: info.size });
  bytes += info.size;
  count += 1;
  if (count % 250 === 0) {
    const mb = (bytes / 1048576).toFixed(0);
    process.stdout.write(`\r  ${count} files, ${mb} MB…`);
  }
}
process.stdout.write(`\r  ${count} files, ${(bytes / 1048576).toFixed(1)} MB uploaded\n`);

manifest.files.sort((a, b) => a.path.localeCompare(b.path));
await driver.put(`games/${id}/manifest.json`, JSON.stringify(manifest));

// --- the shelf -------------------------------------------------------------

const existingRaw = await driver.get("catalog.json");
const catalog = existingRaw ? JSON.parse(existingRaw.body.toString("utf8")) : { games: [] };
catalog.games = catalog.games || [];
const entry = {
  id,
  title,
  engine,
  ...(language ? { language } : {}),
  files: manifest.files.length,
  bytes,
  added: new Date().toISOString(),
};
const at = catalog.games.findIndex((g) => g.id === id);
if (at >= 0) catalog.games[at] = { ...catalog.games[at], ...entry };
else catalog.games.push(entry);
catalog.games.sort((a, b) => a.title.localeCompare(b.title));
await driver.put("catalog.json", JSON.stringify(catalog));

console.log(`\n${title} is on the shelf.`);
console.log(`  ${count} files, ${(bytes / 1048576).toFixed(1)} MB`);
console.log(`  engine  ${engine}`);
console.log(`  store   ${driver.label}`);
console.log(`  took    ${((Date.now() - started) / 1000).toFixed(1)}s`);
if (found.length) console.log(`  found   ${found.join(", ")}`);
