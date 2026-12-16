import { externalGames, playable, previewPath } from "../src/games.ts";
import { stems } from "../src/sunset-claim/stems.ts";

// ADR 0003 keeps these URLs live even if one drops out of the registry by mistake.
const roundOne = ["sunset-claim", "supply-line", "ice-cut", "order-ledger"];
const slugs = new Set([...roundOne, ...playable.map(({ slug }) => slug)]);
export const releasePages = ["index.html", ...[...slugs].map(slug => `${slug}/index.html`)];

export const releaseAssets = [
  ...Object.values(stems).map(url => url.slice(1)),
  ...[...playable, ...externalGames].map(game => previewPath(game).slice(1)),
];

export const manifestPath = ".vite/manifest.json";

// ADR 0005: Adaptive Stems and Sampled Cues together stay within 1.5 MB per Genre Slice.
export const audioBudgetBytes = 1.5 * 1024 * 1024;
export const audioExtensions = /\.(?:mp3|ogg|opus|wav|flac|m4a|aac)$/i;

export function generatedAssets(manifest) {
  const assets = new Set();
  for (const entry of Object.values(manifest)) {
    for (const path of [entry.file, ...(entry.css ?? []), ...(entry.assets ?? [])]) assets.add(path);
  }
  return assets;
}
