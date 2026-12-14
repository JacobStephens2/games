import { preview } from "vite";
import { expect, expectFreshSeed, test } from "./browser.js";

let server;
test.beforeAll(async () => {
  server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
});
test.afterAll(async () => server?.close());

test("Deep Vein swaps weapons and exports the completed Run for its Seed", async ({ page, hasTouch, context }) => {
  test.skip(hasTouch, "Laptop + Mouse");
  test.setTimeout(120_000);
  const origin = server.resolvedUrls.local[0];
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(origin + "deep-vein/?seed=quartz");
  const button = name => page.getByRole("button", { name, exact: true });
  const seed = page.getByRole("status", { name: "Seed" });
  await expect(seed).toHaveText("quartz");
  await button("Mute").click();
  await button("Unmute").click();
  await expect(button("Mute")).toBeVisible();

  // Keep the key down across the asynchronous Pointer Lock handoff.
  const ammo = page.getByRole("status", { name: "Ammo" });
  await page.keyboard.down("2");
  await button("Enter cavern").click();
  await expect(ammo).toHaveText("6", { timeout: 15_000 });
  await page.keyboard.up("2");
  await expect(page.getByText("Scattergun", { exact: true })).toBeVisible();
  await page.keyboard.press("1");
  await expect(ammo).toHaveText("24");
  await expect(page.getByText("Pulse Carbine", { exact: true })).toBeVisible();
  await page.keyboard.press("2");
  await expect(ammo).toHaveText("6");
  await page.mouse.wheel(0, 100);
  await expect(ammo).toHaveText("24");

  // Leave the player idle to let the seeded wave end the Run naturally.
  const result = page.getByRole("heading", { name: "Overrun" });
  await expect(result).toBeVisible({ timeout: 80_000 });
  await expect.poll(() => page.evaluate(() => document.pointerLockElement)).toBeNull();
  await button("Copy Share Card").click();
  await expect(page.getByText("Share Card copied.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe([
    "Deep Vein", "Seed: quartz", "Result: Overrun", "Core Veins: 0 / 4",
    "Kills: 0", "Extraction time: —", origin + "deep-vein/?seed=quartz",
  ].join("\n"));
  await button("Replay").click();
  await expect(seed).toHaveText("quartz");
  await expect(result).toBeHidden();
  await expect(button("Enter cavern")).toBeVisible();
  await button("New Seed").click();
  const fresh = await expectFreshSeed(page, "quartz");
  await button("Replay").click();
  await expect(seed).toHaveText(fresh);
  await expect(button("Copy Share Card")).toHaveCount(0);
});
