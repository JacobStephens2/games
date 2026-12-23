import { expect } from "@playwright/test";

export async function loadSeededRoute(page, origin, slug, seed) {
  const url = new URL(`/${slug}/`, origin);
  url.searchParams.set("seed", seed);
  const time = new Date("2026-12-14T12:00:00Z");
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(+time + 60_000));
  let releaseScripts;
  const clockReady = new Promise(resolve => { releaseScripts = resolve; });
  await page.route("**/*", async route => {
    if (route.request().resourceType() === "script") await clockReady;
    await route.continue();
  });
  try {
    const response = await page.goto(url.href, { waitUntil: "commit" });
    if (!response?.ok()) throw new Error(`could not load ${url.pathname}`);
    // Clock installation and pause are separate calls. Align the animation clock
    // before game code runs so their real-time gap cannot shift the simulated frames.
    const elapsed = await page.evaluate(() => performance.now());
    await page.clock.runFor(120_000 - elapsed);
    await page.clock.setSystemTime(time);
  } finally {
    releaseScripts();
  }
  await page.waitForLoadState("load");
  await page.clock.runFor(100);
  await page.evaluate(() => document.fonts.ready);
}

// Each jump renders one frame. Stay within the Slice Kit's 250 ms frame clamp so the
// fixed-step simulation still advances through the full scene on software renderers.
export async function stepScene(page, milliseconds) {
  for (let remaining = milliseconds; remaining > 0; remaining -= 200) {
    await page.clock.fastForward(Math.min(remaining, 200));
  }
}

export const deepVeinScene = { seed: "quartz", async play(page) {
  await page.getByRole("button", { name: "Enter cavern", exact: true }).click();
  // The game shows its instruments when it handles Pointer Lock and schedules the first frame.
  await page.getByRole("complementary", { name: "Cavern instruments" }).waitFor();
  await page.keyboard.press("f");
  await page.keyboard.down("w");
  await stepScene(page, 1500);
  await page.keyboard.up("w");
  await expect(page.getByRole("status", { name: "Ammo" })).toHaveText("24");
} };

export const watchfiresScene = { seed: "gold", async play(page) {
  await page.getByRole("button", { name: "Light the Camp", exact: true }).click();
  await stepScene(page, 20000);
  await expect(page.locator("#watch")).toHaveText("Watch 1 of 4");
} };
