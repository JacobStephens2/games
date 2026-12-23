import { setTimeout as delay } from "node:timers/promises";
import { deepVeinScene, loadSeededRoute, watchfiresScene } from "../../scripts/preview-scenes.js";
import { expect, test } from "./browser.js";

test("Deep Vein Preview waits for the game to handle Pointer Lock", async ({ page, hasTouch, origin }) => {
  test.skip(hasTouch, "Laptop + Mouse");
  // Acquire real Pointer Lock, but delay delivery to the game while its clock is paused.
  await page.exposeFunction("delayPreviewPointerLock", () => delay(2000));
  await page.addInitScript(() => {
    document.addEventListener("pointerlockchange", async event => {
      if (!document.pointerLockElement) return;
      event.stopImmediatePropagation();
      await window.delayPreviewPointerLock();
      document.dispatchEvent(new Event("pointerlockchange"));
    }, { capture: true, once: true });
  });

  await loadSeededRoute(page, origin, "deep-vein", deepVeinScene.seed);
  await deepVeinScene.play(page);
  await expect(page.locator("#flare")).toHaveText(/^Flare · \d+s/);
});

test("Watchfires Preview rejects a scene stuck at First Spark", async ({ page, origin }) => {
  await page.addInitScript(() => {
    document.addEventListener("click", event => {
      if (event.target instanceof Element && event.target.closest("#light-camp")) {
        event.stopImmediatePropagation();
      }
    }, { capture: true });
  });

  await loadSeededRoute(page, origin, "watchfires", watchfiresScene.seed);
  await expect(watchfiresScene.play(page)).rejects.toThrow(/Watch 1 of 4/);
  await expect(page.getByRole("region", { name: "First Spark" })).toBeVisible();
});
