import { expect, expectFreshSeed, test } from "./browser.js";
import { mockRunEndVote } from "./vote-api.js";

test("Deep Vein pans the first Runner's damage alert to the right on Seed quartz", async ({ page, hasTouch, origin }) => {
  test.skip(hasTouch, "Laptop + Mouse");
  test.setTimeout(60_000);
  // Render the game's Web Audio graph into two buffers so this works without speakers.
  await page.addInitScript(() => {
    window.AudioContext = class extends OfflineAudioContext {
      constructor() {
        super(2, 44100, 44100);
        window.mix = this;
      }
      get state() { return "running"; }
      async resume() {}
    };
  });
  await page.goto(origin + "deep-vein/?seed=quartz");
  await page.getByRole("button", { name: "Enter cavern" }).click();
  const shield = page.getByRole("progressbar", { name: "Shield" });
  await expect(shield).toHaveJSProperty("value", 50, { timeout: 15_000 });
  await expect(shield).not.toHaveJSProperty("value", 50, { timeout: 35_000 });
  const [left, right] = await page.evaluate(async () => {
    const buffer = await window.mix.startRendering();
    return [0, 1].map(channel => buffer.getChannelData(channel).reduce((sum, v) => sum + v * v, 0));
  });
  expect(right).toBeGreaterThan(left);
});

test("Deep Vein swaps weapons and exports the completed Run for its Seed", async ({ page, hasTouch, context, origin, activate }) => {
  test.skip(hasTouch, "Laptop + Mouse");
  test.setTimeout(120_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const expectRunEndVote = await mockRunEndVote(page, { title: "Deep Vein", slug: "deep-vein" });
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
  await page.keyboard.press("1");
  await expect(ammo).toHaveText("24");
  await page.mouse.wheel(0, 100);
  await expect(ammo).toHaveText("6");
  await expect(page.getByText("Scattergun", { exact: true })).toBeVisible();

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
  await expectRunEndVote(activate);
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
