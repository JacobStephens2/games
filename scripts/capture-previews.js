import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { chromium, expect } from "@playwright/test";
import { build, preview } from "vite";
import { playable, previewPath } from "../src/games.ts";

const viewport = { width: 1280, height: 800 };
const button = (page, name) => page.getByRole("button", { name, exact: typeof name === "string" });

// Each jump renders one frame. Stay within the Slice Kit's 250 ms frame clamp so the
// fixed-step simulation still advances through the full scene on software renderers.
async function stepScene(page, milliseconds) {
  for (let remaining = milliseconds; remaining > 0; remaining -= 200) {
    await page.clock.fastForward(Math.min(remaining, 200));
  }
}

// Drive the public routes. The Round 1 controls below cover the markup on both sides of graduation.
const scenes = {
  "sunset-claim": { seed: "ember", async play(page) {
    await button(page, "End Day").click();
    await page.clock.runFor(1400);
    await expect(page.getByText(/^Night(?:fall)? 1 (?:of|\/) 5$/)).toBeVisible();
  } },
  "supply-line": { seed: "advance", async play(page) {
    await button(page, /^Mill /).click();
    await button(page, /^Skirmisher /).click();
    await page.clock.runFor(4500);
  } },
  "ice-cut": { seed: "first snow", async play(page) {
    const pond = page.getByRole("img", { name: "Frozen pond" });
    await pond.waitFor();
    const { x, y, width, height } = await pond.boundingBox();
    const cut = y + height * 26 / 112;
    await page.mouse.move(x + 8, cut);
    await page.mouse.down();
    await page.mouse.move(x + width - 8, cut, { steps: 8 });
    await page.mouse.up();
    await page.clock.runFor(280);
    await expect(page.locator("#cleared")).not.toHaveText("0%");
  } },
  "order-ledger": { seed: "ledger-demo", async play(page) {
    await button(page, "Quarry").click();
    await button(page, "Plot B2, Hill").click();
    await button(page, /Quarry, Tier 1/).click();
    await button(page, "Tend").click();
    await expect(button(page, /Quarry, Tier 2/)).toBeVisible();
  } },
  "rift-blade": { seed: "starfall", async play(page) {
    await page.getByRole("img", { name: "Rift Blade arena" }).click({ position: { x: 410, y: 145 } });
    await page.clock.runFor(550);
    await expect(page.getByRole("status", { name: "Blade" })).toHaveText(/Flying|Stuck/);
  } },
  "crown-and-frontier": { seed: "frontier-alpha", async play(page) {
    const battlefield = page.getByRole("img", { name: "Crown & Frontier battlefield" });
    await battlefield.waitFor();
    const { x, y, width, height } = await battlefield.boundingBox();
    await page.mouse.move(x + width * 0.22, y + height * 0.44);
    await page.mouse.down();
    await page.mouse.move(x + width * 0.40, y + height * 0.78);
    await page.mouse.up();
    await expect(page.getByRole("status", { name: "Selection" })).toHaveText("4 selected");
    await page.keyboard.press("a");
    await page.mouse.click(x + width * 0.70, y + height * 0.34);
    await stepScene(page, 1200);
  } },
  "deep-vein": { seed: "quartz", async play(page) {
    await button(page, "Enter cavern").click();
    await expect.poll(() => page.evaluate(() => Boolean(document.pointerLockElement))).toBe(true);
    await page.keyboard.press("f");
    await page.keyboard.down("w");
    await stepScene(page, 1500);
    await page.keyboard.up("w");
    await expect(page.getByRole("status", { name: "Ammo" })).toHaveText("24");
  } },
  beltline: { seed: "first snow", async play(page) {
    // Seeded Iron Ore Vein at (14, 5). Feed an Extractor south into Belts and a west-facing Processor.
    const center = (x, y) => [180 + x * 40, 100 + y * 40];
    await page.keyboard.press("1");
    await page.keyboard.press("r");
    await page.mouse.click(...center(14, 5));
    await page.keyboard.press("4");
    await page.mouse.move(...center(8, 11));
    await page.keyboard.press("r");
    await page.mouse.click(...center(13, 7));
    await page.keyboard.press("2");
    await page.mouse.move(...center(14, 6));
    await page.mouse.down();
    await page.mouse.move(...center(14, 7), { steps: 3 });
    await page.mouse.move(...center(13, 7), { steps: 3 });
    await page.mouse.up();
    await stepScene(page, 6500);
    await expect(page.getByRole("status", { name: "Contract progress" })).toHaveText(/^[1-9]\d* \/ 72 Iron Plates$/);
  } },
  "breach-line": { seed: "first-snow", async play(page) {
    await button(page, "End Turn").click();
    await page.clock.runFor(800);
  } },
};

async function capture(browser, origin, { slug }) {
  const { seed, play } = scenes[slug];
  const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
  page.setDefaultTimeout(20_000);
  try {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    const time = new Date("2026-12-14T12:00:00Z");
    await page.clock.install({ time });
    await page.clock.pauseAt(new Date(+time + 60_000));
    const url = new URL(`/${slug}/`, origin);
    url.searchParams.set("seed", seed);
    const response = await page.goto(url.href);
    if (!response?.ok()) throw new Error(`could not load ${url.pathname}`);
    await page.clock.runFor(100);
    await page.evaluate(() => document.fonts.ready);
    await play(page);
    await page.evaluate(() => document.fonts.ready);
    const png = await page.screenshot({ animations: "disabled", timeout: 30_000 });
    if (errors.length) throw new Error(errors.join("\n"));
    // Playwright returns PNG; Chromium encodes it to WebP without another system dependency.
    const webp = await page.evaluate(async data => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext("2d").drawImage(image, 0, 0);
      for (const quality of [0.84, 0.74, 0.64, 0.54, 0.44, 0.34]) {
        const url = canvas.toDataURL("image/webp", quality);
        const encoded = url.slice("data:image/webp;base64,".length);
        // 60,000 bytes is at most 80,000 Base64 characters.
        if (url.startsWith("data:image/webp;base64,") && encoded.length <= 80_000) return encoded;
      }
      throw new Error("screenshot exceeds the 60 KB Preview budget");
    }, png.toString("base64"));
    return Buffer.from(webp, "base64");
  } finally {
    await page.context().close();
  }
}

const scratch = await mkdtemp(join(tmpdir(), "catalog-capture-"));
const bundle = { outDir: join(scratch, "dist") };
let server;
let browser;
try {
  await build({ build: bundle, logLevel: "warn" });
  server = await preview({ build: bundle, preview: { host: "127.0.0.1", port: 0 } });
  browser = await chromium.launch();
  for (const game of playable) {
    try {
      console.log(`Capturing ${game.title}`);
      const screenshot = await capture(browser, server.resolvedUrls.local[0], game);
      await writeFile(join(scratch, `${game.slug}.webp`), screenshot);
      console.log(`${game.slug}.webp (${screenshot.length} bytes)`);
    } catch (error) {
      throw new Error(`Could not capture ${game.title}`, { cause: error });
    }
  }
  // Publish only after every route has rendered successfully.
  for (const game of playable) {
    const destination = `public${previewPath(game)}`;
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(join(scratch, `${game.slug}.webp`), destination);
  }
} finally {
  try {
    await browser?.close();
  } finally {
    try {
      await server?.close();
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }
}
