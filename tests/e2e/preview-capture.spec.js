import { setTimeout as delay } from "node:timers/promises";
import { deepVeinScene, loadSeededRoute } from "../../scripts/preview-scenes.js";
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

  const url = new URL("deep-vein/", origin);
  url.searchParams.set("seed", deepVeinScene.seed);
  await loadSeededRoute(page, url);
  await deepVeinScene.play(page);
  await expect(page.locator("#flare")).toHaveText(/^Flare · \d+s/);
});
