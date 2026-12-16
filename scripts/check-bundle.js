import { readdirSync, readFileSync, statSync } from "node:fs";
import {
  audioBudgetBytes, audioExtensions, generatedAssets, manifestPath, releaseAssets, releasePages,
} from "./bundle-files.js";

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

for (const page of releasePages) {
  if (requireFile(page)) checkPage(page);
}
for (const path of ["api/votes", ...releaseAssets]) requireFile(path);

// Public URLs are copied as-is. Vite's manifest lists the generated chunks and their assets.
if (requireFile(manifestPath)) {
  const manifest = JSON.parse(readFileSync(new URL(manifestPath, dist), "utf8"));
  for (const page of releasePages) {
    if (manifest[page]?.isEntry) continue;
    console.error(`dist/${manifestPath} is missing the ${page} entry`);
    process.exitCode = 1;
  }
  for (const path of generatedAssets(manifest)) requireFile(path);
}

// ADR 0005 budgets the audio one Run downloads: a Genre Slice's top-level audio files and its
// cues/ folder, plus the largest alternative soundtrack (each other subfolder; a Run plays one).
const audioRoot = new URL("audio/", dist);
const isAudio = entry => entry.isFile() && audioExtensions.test(entry.name);
const bytesIn = (folder, recursive) => readdirSync(folder, { recursive, withFileTypes: true })
  .filter(isAudio)
  .reduce((sum, entry) => sum + statSync(`${entry.parentPath}/${entry.name}`).size, 0);
const audioFolders = statSync(audioRoot, { throwIfNoEntry: false })?.isDirectory()
  ? readdirSync(audioRoot, { withFileTypes: true }).filter(entry => entry.isDirectory())
  : [];
for (const game of audioFolders) {
  const folder = new URL(`${game.name}/`, audioRoot);
  const subfolders = readdirSync(folder, { withFileTypes: true }).filter(entry => entry.isDirectory());
  const shared = bytesIn(folder, false) + subfolders
    .filter(entry => entry.name === "cues")
    .reduce((sum, entry) => sum + bytesIn(new URL(`${entry.name}/`, folder), true), 0);
  const soundtracks = subfolders
    .filter(entry => entry.name !== "cues")
    .map(entry => bytesIn(new URL(`${entry.name}/`, folder), true));
  const bytes = shared + Math.max(0, ...soundtracks);
  if (bytes <= audioBudgetBytes) continue;
  const megabytes = (bytes / 1024 / 1024).toFixed(2);
  console.error(`A dist/audio/${game.name}/ Run downloads ${megabytes} MB of audio, over the 1.5 MB budget (ADR 0005)`);
  process.exitCode = 1;
}
