import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { externalGames, playable } from "../src/games.ts";
import { generatedAssets, manifestPath, releaseAssets, releasePages } from "./bundle-files.js";

const [origin = "https://games.stephens.page/", dist = fileURLToPath(new URL("../dist/", import.meta.url))] = process.argv.slice(2);
const retryableStatuses = new Set([408, 429, 500, 502, 503, 504]);
const browserContentTypes = {
  ".html": ["text/html"],
  ".css": ["text/css"],
  ".js": ["text/javascript", "application/javascript"],
};

async function expectStatus(path, expectedStatus) {
  const url = new URL(path, origin);
  for (let retries = 5; ; retries--) {
    let response;
    try {
      response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
    } catch (error) {
      if (retries === 0) throw new Error(`${path}: ${error.message}`, { cause: error });
      await delay(2_000);
      continue;
    }
    if (response.status === expectedStatus) return response;
    await response.body?.cancel();
    if (retries === 0 || !retryableStatuses.has(response.status)) {
      throw new Error(`${path} returned HTTP ${response.status}, expected ${expectedStatus}`);
    }
    await delay(2_000);
  }
}

async function verifyFile(file, path = `/${file}`) {
  let local = await readFile(join(dist, file));
  // Apache adds one fixed tag to the catalog and local game pages on this host.
  // Reproduce that exact response from the build. Never strip scripts from the live page.
  if (new URL(origin).origin === "https://games.stephens.page" && releasePages.includes(file)) {
    const analytics = "<script defer src='https://analytics.stephens.page/script.js' data-website-id='a9570a6f-4f63-4452-879d-0f17b90dc0f4' data-domains='games.stephens.page' data-exclude-search='true' data-exclude-hash='true'></script>";
    local = Buffer.from(local.toString("utf8").replace("</head>", analytics + "</head>"));
  }
  const response = await expectStatus(path, 200);
  const expectedTypes = browserContentTypes[extname(file)];
  const contentType = response.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase();
  if (expectedTypes && !expectedTypes.includes(contentType)) {
    await response.body?.cancel();
    throw new Error(`${path} has Content-Type ${contentType ?? "missing"}, expected ${expectedTypes.join(" or ")}`);
  }
  const published = Buffer.from(await response.arrayBuffer());
  if (!published.equals(local)) throw new Error(`${path} does not match ${file} in the built bundle`);
}

try {
  const manifest = JSON.parse(await readFile(join(dist, manifestPath), "utf8"));
  const generated = generatedAssets(manifest);
  for (const file of releasePages) await verifyFile(file, `/${file.replace(/index\.html$/, "")}`);
  for (const file of [...releaseAssets, ...generated]) await verifyFile(file);
  console.log(`Verified ${releasePages.length} published pages, ${releaseAssets.length} Previews and Adaptive Stems, and ${generated.size} generated assets`);

  for (const path of ["/prototypes/", "/shared/seed-controls.js"]) {
    const response = await expectStatus(path, 404);
    await response.body?.cancel();
  }
  console.log("Verified retired prototype URLs return 404");

  const health = await (await expectStatus("/api/health", 200)).json();
  if (health?.ok !== true) throw new Error("/api/health did not report a healthy Vote API");
  const tallies = await (await expectStatus("/api/votes", 200)).json();
  const games = [...playable, ...externalGames];
  const entries = tallies && typeof tallies === "object" ? tallies : {};
  // The Vote API follows main on its own schedule, so a game this release adds can deploy
  // a few minutes before the API knows it. That lag is a warning; an API that knows none of
  // the Catalog (the static fallback, or a broken proxy) still fails the release.
  const missing = games.filter(({ slug }) => !Object.hasOwn(entries, slug));
  if (missing.length === games.length) throw new Error(`/api/votes has no valid tally for ${games[0].slug}`);
  for (const [slug, tally] of Object.entries(entries)) {
    const { up, down, launches, net } = tally ?? {};
    const validCounts = [up, down, launches].every(count => Number.isSafeInteger(count) && count >= 0);
    if (!validCounts || net !== up - down) {
      throw new Error(`/api/votes has no valid tally for ${slug}`);
    }
    if (Object.keys(tally).length !== 4) {
      throw new Error(`/api/votes has unexpected tally fields for ${slug}`);
    }
  }
  if (missing.length) {
    console.warn(`Warning: the Vote API does not list ${missing.map(({ slug }) => slug).join(", ")} yet; it follows main within 15 minutes`);
  }
  const feedback = await expectStatus("/api/feedback", 401);
  await feedback.body?.cancel();
  console.log("Verified live Vote API health, anonymous Catalog tallies and unauthenticated Feedback rejection");
} catch (error) {
  console.error(`Release verification failed: ${error.message}`);
  process.exitCode = 1;
}
