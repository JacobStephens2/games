import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { externalGames, playable } from "../src/games.ts";

test("the update feed covers every Play now game and uses its latest source day in New York", t => {
  const directory = mkdtempSync(join(tmpdir(), "game-updates-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(join(directory, "gh"), `#!/bin/sh
case "$*" in
  *path=public/audio/beltline*) echo 2026-12-22T05:01:00Z ;;
  *) echo 2026-12-22T04:59:00Z ;;
esac
`, { mode: 0o700 });
  const output = join(directory, "game-updates.json");
  const script = fileURLToPath(new URL("../scripts/refresh-game-updates.mjs", import.meta.url));
  execFileSync(process.execPath, [script, output], {
    env: { ...process.env, PATH: directory + delimiter + process.env.PATH },
  });
  const dates = JSON.parse(readFileSync(output, "utf8"));
  const slugs = [...playable, ...externalGames].map(game => game.slug).sort();
  assert.deepEqual(Object.keys(dates).sort(), slugs);
  assert.equal(dates.beltline, "2026-12-22");
  assert.equal(dates.codex, "2026-12-21");
});
