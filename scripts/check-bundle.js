import { readFileSync, statSync } from "node:fs";
import { externalGames, playable, previewPath } from "../src/games.ts";

const dist = new URL("../dist/", import.meta.url);

function requireFile(path) {
  const file = statSync(new URL(path, dist), { throwIfNoEntry: false });
  if (file?.isFile() && file.size) return true;
  console.error(`dist/${path} is missing or empty`);
  process.exitCode = 1;
  return false;
}

const pages = ["index.html", ...playable.map(({ slug }) => `${slug}/index.html`)];
const publicFiles = [
  "api/votes",
  "audio/sunset-claim/day-calm.mp3",
  "audio/sunset-claim/night-raid.mp3",
  ...[...playable, ...externalGames].map(game => previewPath(game).slice(1)),
];
for (const path of [...pages, ...publicFiles]) requireFile(path);

// Public URLs are copied as-is. Vite's manifest lists the generated chunks and their assets.
const manifestPath = ".vite/manifest.json";
if (requireFile(manifestPath)) {
  const manifest = JSON.parse(readFileSync(new URL(manifestPath, dist), "utf8"));
  for (const page of pages) {
    if (manifest[page]?.isEntry) continue;
    console.error(`dist/${manifestPath} is missing the ${page} entry`);
    process.exitCode = 1;
  }
  const assets = new Set();
  for (const entry of Object.values(manifest)) {
    for (const path of [entry.file, ...(entry.css ?? []), ...(entry.assets ?? [])]) assets.add(path);
  }
  for (const path of assets) requireFile(path);
}
