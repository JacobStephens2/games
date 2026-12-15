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

// Each Genre Slice's audio folder, including any subfolders, must fit the ADR 0005 budget.
const audioRoot = new URL("audio/", dist);
const audioFolders = statSync(audioRoot, { throwIfNoEntry: false })?.isDirectory()
  ? readdirSync(audioRoot, { withFileTypes: true }).filter(entry => entry.isDirectory())
  : [];
for (const game of audioFolders) {
  const files = readdirSync(new URL(`${game.name}/`, audioRoot), { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && audioExtensions.test(entry.name));
  const bytes = files.reduce((sum, entry) => sum + statSync(`${entry.parentPath}/${entry.name}`).size, 0);
  if (bytes <= audioBudgetBytes) continue;
  const megabytes = (bytes / 1024 / 1024).toFixed(2);
  console.error(`dist/audio/${game.name}/ holds ${megabytes} MB of audio, over the 1.5 MB budget (ADR 0005)`);
  process.exitCode = 1;
}
