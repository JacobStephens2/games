import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build, createServer } from "vite";

const config = { configFile: fileURLToPath(new URL("../vite.config.ts", import.meta.url)), logLevel: "error" };
const check = fileURLToPath(new URL("../scripts/check-round-one.sh", import.meta.url));
const games = ["sunset-claim", "supply-line", "ice-cut", "order-ledger"];

function write(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

// Node runs this file in its own process. Exercise the real config against a disposable site.
function site(t) {
  const previous = process.cwd();
  const root = mkdtempSync(join(tmpdir(), "graduation-"));
  process.chdir(root);
  t.after(() => {
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  });
  write("src/index.html", "Catalog");
  write("src/beltline/index.html", "Wave 2");
}

test("a graduated Round 1 page takes precedence in dev and dist alongside both generations", async t => {
  site(t);
  for (const slug of games) write(`prototypes/${slug}/index.html`, "Legacy");
  write("prototypes/shared/seed.js", "shared");
  write("prototypes/ice-cut/old.js", "old");
  write("src/ice-cut/index.html", "Graduated");

  await build(config);
  execFileSync("sh", [check, "--compare"]);
  assert.equal(existsSync("dist/ice-cut/old.js"), false);
  const dev = await createServer({ ...config, server: { host: "127.0.0.1", port: 0, hmr: false } });
  try {
    await dev.listen();
    for (const [path, text] of [
      ["ice-cut/index.html", "Graduated"], ["beltline/index.html", "Wave 2"],
      ["order-ledger/index.html", "Legacy"], ["shared/seed.js", "shared"],
    ]) {
      assert.match(readFileSync(`dist/${path}`, "utf8"), new RegExp(text));
      const response = await fetch(dev.resolvedUrls.local[0] + path.replace("index.html", "") + "?seed=snow");
      assert.match(await response.text(), new RegExp(text));
    }
  } finally {
    await dev.close();
  }
});

test("all four games build without the retired shared harness", async t => {
  site(t);
  for (const slug of games) write(`src/${slug}/index.html`, slug);
  await build(config);
  execFileSync("sh", [check, "--compare"]);
  for (const slug of games) assert.ok(existsSync(`dist/${slug}/index.html`));
  assert.equal(existsSync("dist/shared"), false);
});
