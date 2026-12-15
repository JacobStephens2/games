import { statSync } from "node:fs";
import { externalGames, playable, previewPath } from "../src/games.ts";

for (const game of [...playable, ...externalGames]) {
  const path = `dist${previewPath(game)}`;
  const file = statSync(new URL(`../${path}`, import.meta.url), { throwIfNoEntry: false });
  if (!file?.isFile() || !file.size) {
    console.error(`${path} is missing or empty`);
    process.exitCode = 1;
  }
}
