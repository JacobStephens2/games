import { setTimeout as delay } from "node:timers/promises";
import { playDeepVeinPreview } from "../../scripts/preview-scenes.js";
import { expect, test } from "./browser.js";

test("Deep Vein Preview waits for the game to handle Pointer Lock", async ({ page, hasTouch, origin }) => {
  test.skip(hasTouch, "Laptop + Mouse");
  const time = new Date("2026-12-14T12:00:00Z");
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(+time + 60_000));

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

  await page.goto(origin + "deep-vein/?seed=quartz");
  await playDeepVeinPreview(page);
  await expect(page.locator("#flare")).toHaveText(/^Flare · \d+s/);
});
