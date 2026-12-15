import { readFileSync, statSync } from "node:fs";
import { externalGames, playable, previewPath } from "../src/games.ts";

const dist = new URL("../dist/", import.meta.url);
const site = new URL("https://bundle.invalid/");

function requireFile(path, page) {
  const file = statSync(new URL(path, dist), { throwIfNoEntry: false });
  if (file?.isFile() && file.size) return true;
  const reference = page ? ` (referenced by dist/${page})` : "";
  console.error(`dist/${path} is missing or empty${reference}`);
  process.exitCode = 1;
  return false;
}

function checkPage(page) {
  const html = readFileSync(new URL(page, dist), "utf8");
  const base = new URL(page, site);
  // Read literal src/href attributes in the built markup. Playwright covers links added at runtime.
  const tags = /<!--[\s\S]*?-->|<[a-z][\w:-]*(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi;
  const attributes = /\s(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))|"[^"]*"|'[^']*'/gi;
  for (const [tag] of html.matchAll(tags)) {
    if (tag.startsWith("<!--")) continue;
    for (const [, doubleQuoted, singleQuoted, unquoted] of tag.matchAll(attributes)) {
      const reference = doubleQuoted ?? singleQuoted ?? unquoted;
      if (reference === undefined) continue;
      const url = new URL(reference, base);
      if (url.origin !== site.origin) continue;
      const path = url.pathname.slice(1);
      requireFile(url.pathname.endsWith("/") ? `${path}index.html` : path, page);
    }
  }
}

// ADR 0003 keeps the four Round 1 URLs live. Require them even if one drops out of the
// registry by mistake, so rsync --delete can never remove a page people have linked to.
const roundOne = ["sunset-claim", "supply-line", "ice-cut", "order-ledger"];
const slugs = new Set([...roundOne, ...playable.map(({ slug }) => slug)]);
const pages = ["index.html", ...[...slugs].map(slug => `${slug}/index.html`)];
const publicFiles = [
  "api/votes",
  "audio/sunset-claim/day-calm.mp3",
  "audio/sunset-claim/night-raid.mp3",
  ...[...playable, ...externalGames].map(game => previewPath(game).slice(1)),
];
for (const page of pages) {
  if (requireFile(page)) checkPage(page);
}
for (const path of publicFiles) requireFile(path);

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
