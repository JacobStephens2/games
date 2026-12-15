import { externalGames, playable, previewPath } from "../src/games.ts";

// ADR 0003 keeps these URLs live even if one drops out of the registry by mistake.
const roundOne = ["sunset-claim", "supply-line", "ice-cut", "order-ledger"];
const slugs = new Set([...roundOne, ...playable.map(({ slug }) => slug)]);
export const releasePages = ["index.html", ...[...slugs].map(slug => `${slug}/index.html`)];

export const releaseAssets = [
  "audio/sunset-claim/day-calm.mp3",
  "audio/sunset-claim/night-raid.mp3",
  ...[...playable, ...externalGames].map(game => previewPath(game).slice(1)),
];
