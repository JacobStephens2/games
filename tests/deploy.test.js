import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

test("deploy mirrors the prototype tree and removes stale files on the destination", (t) => {
  const bin = mkdtempSync(join(tmpdir(), "prototype-deploy-"));
  const rsync = join(bin, "rsync");
  t.after(() => {
    unlinkSync(rsync);
    rmdirSync(bin);
  });
  writeFileSync(rsync, '#!/bin/sh\nprintf "%s\\n" "$@"\n', { mode: 0o700 });

  const script = fileURLToPath(new URL("../scripts/deploy.sh", import.meta.url));
  const prototypes = fileURLToPath(new URL("../prototypes/", import.meta.url));
  const args = execFileSync(script, {
    cwd: bin,
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
    encoding: "utf8",
  }).trimEnd().split("\n");

  assert.ok(args.includes("--delete"), "rsync must receive --delete");
  assert.deepEqual(args.slice(-2), [prototypes, "jacob@stephens.page:/var/www/fun.stephens.page/"]);
});
