import { expect } from "@playwright/test";

// Each jump renders one frame. Stay within the Slice Kit's 250 ms frame clamp so the
// fixed-step simulation still advances through the full scene on software renderers.
export async function stepScene(page, milliseconds) {
  for (let remaining = milliseconds; remaining > 0; remaining -= 200) {
    await page.clock.fastForward(Math.min(remaining, 200));
  }
}

export async function playDeepVeinPreview(page) {
  await page.getByRole("button", { name: "Enter cavern", exact: true }).click();
  // The game shows its instruments when it handles Pointer Lock and schedules the first frame.
  await page.getByRole("complementary", { name: "Cavern instruments" }).waitFor();
  await page.keyboard.press("f");
  await page.keyboard.down("w");
  await stepScene(page, 1500);
  await page.keyboard.up("w");
  await expect(page.getByRole("status", { name: "Ammo" })).toHaveText("24");
}
