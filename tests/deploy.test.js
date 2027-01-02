import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import sirv from "sirv";
import { externalGames, playable, previewPath } from "../src/games.ts";
import { stems } from "../src/sunset-claim/stems.ts";

const pages = ["index.html", ...playable.map(({ slug }) => `${slug}/index.html`)];
const assets = ["api/votes", ...Object.values(stems).map(url => url.slice(1))];

// A throwaway repo holding the deploy scripts, a dist/ with the given files, and an
// rsync stub that prints its arguments, so no test touches the real bundle or the network.
function fakeRepo(t, missing) {
  const root = mkdtempSync(join(tmpdir(), "slice-deploy-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "scripts"));
  mkdirSync(join(root, "bin"));
  const script = join(root, "scripts", "deploy.sh");
  for (const name of ["deploy.sh", "check-bundle.js", "bundle-files.js"]) {
    copyFileSync(fileURLToPath(new URL(`../scripts/${name}`, import.meta.url)), join(root, "scripts", name));
  }
  mkdirSync(join(root, "src", "sunset-claim"), { recursive: true });
  copyFileSync(fileURLToPath(new URL("../src/games.ts", import.meta.url)), join(root, "src", "games.ts"));
  copyFileSync(fileURLToPath(new URL("../src/sunset-claim/stems.ts", import.meta.url)), join(root, "src", "sunset-claim", "stems.ts"));
  writeFileSync(join(root, "package.json"), '{"type":"module"}');
  function writeBundleFile(path, content) {
    const file = join(root, "dist", path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  for (const game of [...playable, ...externalGames]) writeBundleFile(previewPath(game).slice(1), "Preview");
  for (const path of pages) {
    if (path !== missing) writeBundleFile(path, '<script type="module" src="/assets/entry.js"></script><a href="/">Catalog</a>');
  }
  for (const path of [...assets, "assets/entry.js", "assets/game.css", "assets/font.woff2"]) {
    if (path !== missing) writeBundleFile(path, path === "api/votes" ? "{}" : path);
  }
  const manifest = Object.fromEntries(pages.map(path => [path, { file: "assets/entry.js", isEntry: true }]));
  manifest["index.html"].css = ["assets/game.css"];
  manifest["index.html"].assets = ["assets/font.woff2"];
  writeBundleFile(".vite/manifest.json", JSON.stringify(manifest));
  writeFileSync(join(root, "bin", "rsync"), '#!/bin/sh\nprintf "%s\\n" "$@"\n', { mode: 0o700 });
  // An empty DEPLOY_TARGET falls back to the SSH default, like an unset one.
  const run = (env = {}) => spawnSync("sh", [script], {
    cwd: root,
    env: { ...process.env, DEPLOY_TARGET: "", ...env, PATH: `${join(root, "bin")}:${process.env.PATH}` },
    encoding: "utf8",
  });
  return { root, run };
}

test("deploy mirrors the production bundle and removes stale files on the destination", (t) => {
  const { root, run } = fakeRepo(t);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const args = result.stdout.trimEnd().split("\n");
  assert.ok(args.includes("--exclude=/codex/"), "keep the independently deployed Codex game");
  assert.ok(args.includes("--exclude=/play/"), "keep the independently deployed online games");
  assert.ok(args.includes("--exclude=/catalog-data/"), "keep the daily Catalog update dates");
  assert.ok(args.includes("--delete"), "rsync must receive --delete");
  assert.deepEqual(args.slice(-2), [`${join(root, "dist")}/`, "jacob@stephens.page:/var/www/games.stephens.page/"]);
});

test("DEPLOY_TARGET syncs to a local web root on the host itself", (t) => {
  const { root, run } = fakeRepo(t);
  const result = run({ DEPLOY_TARGET: "/var/www/games.stephens.page/" });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.trimEnd().split("\n").slice(-2), [`${join(root, "dist")}/`, "/var/www/games.stephens.page/"]);
});

test("deploy refuses to sync if a local or External Game Preview is missing", t => {
  const { root, run } = fakeRepo(t);
  for (const path of ["previews/slices/sunset-claim.webp", "previews/external/thereish.webp"]) {
    const screenshot = join(root, "dist", path);
    rmSync(screenshot);
    const result = run();
    assert.equal(result.status, 1, result.stdout);
    assert.ok(result.stderr.includes(`dist/${path} is missing`), result.stderr);
    assert.equal(result.stdout, "", "rsync must not run");
    writeFileSync(screenshot, "Preview");
  }
});

test("deploy refuses to sync a bundle missing Beltline", t => {
  const { run } = fakeRepo(t, "beltline/index.html");
  const result = run();
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /dist\/beltline\/index\.html is missing/);
  assert.equal(result.stdout, "", "rsync must not run");
});

for (const [markup, missing] of [
  ['<script type="module" src="/shared/seed-controls.js"></script>', "shared/seed-controls.js"],
  ["<a href='../prototypes/?seed=snow'>All prototypes</a>", "prototypes/index.html"],
]) {
  test(`deploy refuses to sync a page that links to missing ${missing}`, t => {
    const { root, run } = fakeRepo(t);
    writeFileSync(join(root, "dist", "sunset-claim", "index.html"), markup);
    const result = run();
    assert.equal(result.status, 1, result.stdout);
    assert.ok(result.stderr.includes(`dist/${missing} is missing`), result.stderr);
    assert.equal(result.stdout, "", "rsync must not run");
  });
}

for (const missing of ["index.html", "sunset-claim/index.html", ...assets, "assets/entry.js", "assets/game.css", "assets/font.woff2"]) {
  test(`deploy refuses to sync a bundle missing ${missing}`, (t) => {
    const { run } = fakeRepo(t, missing);
    const result = run({ DEPLOY_TARGET: "/var/www/games.stephens.page/" });
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes(`dist/${missing} is missing`), result.stderr);
    assert.equal(result.stdout, "", "rsync must not run");
  });
}

test("deploy refuses to sync a Genre Slice whose Run downloads over 1.5 MB of audio", t => {
  const { root, run } = fakeRepo(t);
  const folder = join(root, "dist", "audio", "deep-vein");
  for (const sub of ["cues", "take-a", "take-b"]) mkdirSync(join(folder, sub), { recursive: true });
  // Provenance files do not count toward the budget.
  writeFileSync(join(folder, "README.md"), "x".repeat(1024 * 1024));
  writeFileSync(join(folder, "cues", "shot.mp3"), Buffer.alloc(512 * 1024));
  // A Run plays one soundtrack, so only the larger take counts.
  writeFileSync(join(folder, "take-a", "relax.mp3"), Buffer.alloc(1024 * 1024));
  writeFileSync(join(folder, "take-b", "relax.mp3"), Buffer.alloc(900 * 1024));
  assert.equal(run().status, 0, "cues plus the larger take, exactly 1.5 MB, fits");

  writeFileSync(join(folder, "take-a", "peak.mp3"), Buffer.alloc(1));
  const over = run();
  assert.equal(over.status, 1, over.stdout);
  assert.match(over.stderr, /A dist\/audio\/deep-vein\/ Run downloads 1\.50 MB of audio, over the 1\.5 MB budget/);
  assert.equal(over.stdout, "", "rsync must not run");
});

test("the deploy guard tracks a renamed Sunset Claim Day Stem", t => {
  const { root, run } = fakeRepo(t);
  const renamed = "/audio/sunset-claim/day-calm-remix.mp3";
  writeFileSync(join(root, "src", "sunset-claim", "stems.ts"), `export const stems = ${JSON.stringify({ ...stems, day: renamed })};\n`);
  renameSync(join(root, "dist", stems.day.slice(1)), join(root, "dist", renamed.slice(1)));
  const complete = run();
  assert.equal(complete.status, 0, complete.stderr);

  rmSync(join(root, "dist", renamed.slice(1)));
  const missing = run();
  assert.equal(missing.status, 1, missing.stdout);
  assert.ok(missing.stderr.includes(`dist${renamed} is missing`), missing.stderr);
});

test("release verification checks the deployed bundle and the live Vote API", async t => {
  const { root } = fakeRepo(t);
  const dist = join(root, "dist");
  const serve = sirv(dist, { dev: true });
  const tallies = Object.fromEntries([...playable, ...externalGames].map(({ slug }) => [slug, { up: 0, down: 0, net: 0, launches: 0 }]));
  let staleIceCut = false;
  let missingEntry = false;
  let wrongScriptType = false;
  let transientCatalogFailure = false;
  let staticFallback = false;
  let feedbackStatus = 401;
  const server = createServer((request, response) => {
    if (request.url === "/" && transientCatalogFailure) {
      transientCatalogFailure = false;
      return response.writeHead(503).end();
    }
    if (request.url === "/ice-cut/" && staleIceCut) {
      return response.writeHead(200, { "Content-Type": "text/html" }).end("Stale Ice Cut");
    }
    if (request.url === "/assets/entry.js" && missingEntry) return response.writeHead(404).end();
    if (request.url === "/assets/entry.js" && wrongScriptType) {
      return response.writeHead(200, { "Content-Type": "text/plain" }).end(readFileSync(join(dist, "assets/entry.js")));
    }
    if (request.url === "/api/health") return response.end('{"ok":true}');
    if (request.url === "/api/votes" && !staticFallback) return response.end(JSON.stringify(tallies));
    if (request.url === "/api/feedback") return response.writeHead(feedbackStatus).end();
    serve(request, response);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const script = fileURLToPath(new URL("../scripts/verify-release.js", import.meta.url));
  const verify = () => promisify(execFile)(process.execPath, ["--experimental-strip-types", script, origin, dist]);

  await verify();
  transientCatalogFailure = true;
  await verify();

  wrongScriptType = true;
  await assert.rejects(verify(), /\/assets\/entry\.js has Content-Type text\/plain/);
  wrongScriptType = false;

  staleIceCut = true;
  await assert.rejects(verify(), /\/ice-cut\/ does not match/);
  staleIceCut = false;

  missingEntry = true;
  await assert.rejects(verify(), /\/assets\/entry\.js returned HTTP 404.*200/);
  missingEntry = false;

  mkdirSync(join(dist, "prototypes"));
  writeFileSync(join(dist, "prototypes", "index.html"), "Retired Catalog");
  await assert.rejects(verify(), /\/prototypes\/ returned HTTP 200.*404/);
  rmSync(join(dist, "prototypes"), { recursive: true });

  staticFallback = true;
  await assert.rejects(verify(), /\/api\/votes has no valid tally for sunset-claim/);
  staticFallback = false;

  const tally = tallies["sunset-claim"];
  for (const malformed of [{ up: 0, down: 0, launches: 0 }, { ...tally, launches: -1 }, { ...tally, net: 1 }]) {
    tallies["sunset-claim"] = malformed;
    await assert.rejects(verify(), /\/api\/votes has no valid tally for sunset-claim/);
  }
  tallies["sunset-claim"] = { ...tally, feedback: "Private fixture note", authorName: "Sam" };
  await assert.rejects(verify(), /\/api\/votes has unexpected tally fields for sunset-claim/);
  tallies["sunset-claim"] = tally;

  // A game this release adds can reach the site before the Vote API follows main.
  delete tallies["watchfires"];
  const lagging = await verify();
  assert.match(lagging.stderr, /does not list watchfires yet/);
  tallies["watchfires"] = { up: 0, down: 0, net: 0, launches: 0 };

  feedbackStatus = 200;
  await assert.rejects(verify(), /\/api\/feedback returned HTTP 200.*401/);
});
