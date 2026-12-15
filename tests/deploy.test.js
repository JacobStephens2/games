import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { externalGames, playable } from "../src/games.ts";

const roundOne = ["sunset-claim", "supply-line", "ice-cut", "order-ledger", "shared"];

// A throwaway repo holding the deploy scripts, a dist/ with the given directories, and an
// rsync stub that prints its arguments, so no test touches the real bundle or the network.
function fakeRepo(t, distDirs) {
  const root = mkdtempSync(join(tmpdir(), "prototype-deploy-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "scripts"));
  mkdirSync(join(root, "bin"));
  const script = join(root, "scripts", "deploy.sh");
  for (const name of ["deploy.sh", "check-round-one.sh", "check-previews.js"]) {
    copyFileSync(fileURLToPath(new URL(`../scripts/${name}`, import.meta.url)), join(root, "scripts", name));
  }
  mkdirSync(join(root, "src"));
  copyFileSync(fileURLToPath(new URL("../src/games.ts", import.meta.url)), join(root, "src", "games.ts"));
  writeFileSync(join(root, "package.json"), '{"type":"module"}');
  for (const [directory, games] of [["slices", playable], ["external", externalGames]]) {
    const previews = join(root, "dist", "previews", directory);
    mkdirSync(previews, { recursive: true });
    for (const { slug } of games) writeFileSync(join(previews, `${slug}.webp`), "Preview");
  }
  for (const dir of distDirs) {
    mkdirSync(join(root, "dist", dir), { recursive: true });
    if (dir !== "shared") writeFileSync(join(root, "dist", dir, "index.html"), dir);
  }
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
  const { root, run } = fakeRepo(t, roundOne);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const args = result.stdout.trimEnd().split("\n");
  assert.ok(args.includes("--delete"), "rsync must receive --delete");
  assert.deepEqual(args.slice(-2), [`${join(root, "dist")}/`, "jacob@stephens.page:/var/www/fun.stephens.page/"]);
});

test("DEPLOY_TARGET syncs to a local web root on the host itself", (t) => {
  const { root, run } = fakeRepo(t, roundOne);
  const result = run({ DEPLOY_TARGET: "/var/www/fun.stephens.page/" });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.trimEnd().split("\n").slice(-2), [`${join(root, "dist")}/`, "/var/www/fun.stephens.page/"]);
});

test("deploy refuses to sync if a local or External Game Preview is missing", t => {
  const { root, run } = fakeRepo(t, roundOne);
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

test("deploy requires shared until the last Round 1 game graduates", t => {
  const games = roundOne.filter(dir => dir !== "shared");
  const { root, run } = fakeRepo(t, games);
  for (const game of games) {
    assert.match(run().stderr, /dist\/shared is missing/);
    mkdirSync(join(root, "src", game), { recursive: true });
    writeFileSync(join(root, "src", game, "index.html"), game);
  }
  assert.equal(run().status, 0);
});

for (const missing of roundOne) {
  test(`deploy refuses to delete the live ${missing} when dist/ lacks it`, (t) => {
    const { run } = fakeRepo(t, roundOne.filter(dir => dir !== missing));
    const result = run({ DEPLOY_TARGET: "/var/www/fun.stephens.page/" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, new RegExp(`dist/${missing} is missing`));
    assert.equal(result.stdout, "", "rsync must not run");
  });
}
