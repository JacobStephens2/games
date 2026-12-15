import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { externalGames, playable } from "../src/games.ts";
import { releaseAssets, releasePages } from "./bundle-files.js";

const [origin = "https://games.stephens.page/", dist = fileURLToPath(new URL("../dist/", import.meta.url))] = process.argv.slice(2);

async function expectStatus(path, status) {
  const response = await fetch(new URL(path, origin), { redirect: "manual", signal: AbortSignal.timeout(10_000) });
  if (response.status !== status) {
    await response.body?.cancel();
    throw new Error(`${path} returned HTTP ${response.status}, expected ${status}`);
  }
  return response;
}

try {
  for (const file of [...releasePages, ...releaseAssets]) {
    const path = `/${file.replace(/\bindex\.html$/, "")}`;
    const local = await readFile(join(dist, file));
    const response = await expectStatus(path, 200);
    const published = Buffer.from(await response.arrayBuffer());
    if (!published.equals(local)) throw new Error(`${path} does not match ${file} in the built bundle`);
  }
  console.log(`Verified ${releasePages.length} published pages and ${releaseAssets.length} Previews and Adaptive Stems`);

  for (const path of ["/prototypes/", "/shared/seed-controls.js"]) {
    const response = await expectStatus(path, 404);
    await response.body?.cancel();
  }
  console.log("Verified retired prototype URLs return 404");

  const health = await (await expectStatus("/api/health", 200)).json();
  if (health?.ok !== true) throw new Error("/api/health did not report a healthy Vote API");
  const tallies = await (await expectStatus("/api/votes", 200)).json();
  for (const { slug } of [...playable, ...externalGames]) {
    const tally = tallies?.[slug];
    if (![tally?.up, tally?.down, tally?.launches].every(Number.isSafeInteger)) {
      throw new Error(`/api/votes has no valid tally for ${slug}`);
    }
  }
  const feedback = await expectStatus("/api/feedback", 401);
  await feedback.body?.cancel();
  console.log("Verified the live Vote API, all Catalog tallies and the owner-only Feedback boundary");
} catch (error) {
  console.error(`Release verification failed: ${error.message}`);
  process.exitCode = 1;
}
