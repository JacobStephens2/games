import { hexCenter, layoutFor } from "../../src/watchfires/layout.ts";
import { createRidge } from "../../src/watchfires/ridge.ts";
import { expect, test } from "./browser.js";
import { mockVoteApi } from "./vote-api.js";

test("First Spark offers a Tutorial once and keeps the Tutorial button", async ({ page, origin, activate }) => {
  await page.goto(`${origin}watchfires/?seed=gold`);
  const spark = page.getByRole("region", { name: "First Spark" });
  const tutorial = spark.getByRole("button", { name: "Tutorial", exact: true });
  const decline = spark.getByRole("button", { name: "Not now" });
  await expect(decline).toBeVisible({ timeout: 2000 });
  await expect(tutorial).toBeVisible();
  await activate(decline);
  await expect(decline).toBeHidden();
  await expect(tutorial).toBeVisible();
  await page.reload();
  await expect(decline).toBeHidden();
  await expect(tutorial).toBeVisible();
});

test("a Tutorial Night ticks every step and returns to the player's Seed", async ({ page, origin, hasTouch, activate }) => {
  test.setTimeout(60_000);
  await mockVoteApi(page);
  await page.clock.install({ time: new Date("2026-12-15T12:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-15T12:00:01Z"));
  await page.goto(`${origin}watchfires/?seed=gold`);
  const spark = page.getByRole("region", { name: "First Spark" });
  const start = spark.getByRole("button", { name: "Tutorial", exact: true });
  await expect(start).toBeVisible({ timeout: 2000 });
  await activate(start);
  const checklist = page.getByRole("list", { name: "Tutorial Checklist" });
  await expect(checklist.getByText("Pending", { exact: true })).toHaveCount(7, { timeout: 2000 });

  const canvas = page.getByRole("img", { name: /^Watchfires ridge/ });
  const { hexes } = createRidge("watchfires-tutorial");
  const give = async (name, key, target) => {
    const button = page.getByRole("group", { name: "Orders" }).getByRole("button", { name: new RegExp(`^${name}`) });
    if (hasTouch) await button.tap();
    else await page.keyboard.press(key);
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    const [x, y] = hexCenter(layoutFor(box.width, box.height), hexes[target]);
    if (hasTouch) await page.touchscreen.tap(box.x + x, box.y + y);
    else {
      await page.mouse.move(box.x + x, box.y + y);
      await page.keyboard.press("Enter");
    }
  };
  const run = async seconds => {
    for (let frame = 0; frame < seconds * 4; frame++) await page.clock.fastForward(250);
  };
  const tick = async label => {
    const step = checklist.getByRole("listitem").filter({ hasText: label });
    await expect(step.getByText("Done", { exact: true })).toBeVisible();
  };

  await give("Light", "1", 6);
  await run(4.25);
  await tick("Light a Watchfire");
  const hint = page.getByRole("status", { name: "Tutorial hint" });
  await expect(hint).toHaveText(/^When Hearth is ready, choose Stoke \(2\)/);
  await run(8);
  await expect(hint).toHaveText(/^Choose Stoke \(2\)/);
  await give("Stoke", "2", 6);
  await run(8);
  await tick("Stoke a Bonfire");
  await give("Douse", "3", 23);
  await run(8);
  await tick("Douse rival ground");
  await give("Light", "1", 12);
  await run(4);
  await run(1);
  await give("Flare", "4", 12);
  // Guard can tick before Flare or Forge even though the checklist suggests it later.
  await give("Guard", "6", 12);
  await tick("Post a Guard");
  await run(3.25);
  await tick("Flare a Watchfire");
  await run(15);
  await give("Forge", "5", 12);
  await run(20.25);
  await tick("Forge a Craft");
  await expect(checklist.getByText("Done", { exact: true })).toHaveCount(6);
  const speed = page.getByRole("button", { name: "4× practice speed" });
  await activate(speed);
  await expect(speed).toHaveAttribute("aria-pressed", "true");
  await run(4.75);
  await expect(speed).toBeHidden();
  await expect(hint).toContainText("two Beacon Hills");
  await tick("Hold a Beacon Hill at the Horn");
  await expect(checklist.getByText("Done", { exact: true })).toHaveCount(7);

  const playReal = page.getByRole("button", { name: "Play a real Night" });
  await expect(playReal).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("button", { name: /copy/i })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Vote on Watchfires" })).toBeHidden();
  await activate(playReal);
  await expect(spark).toBeVisible();
  await expect(start).toBeVisible();
  await expect(spark.getByRole("button", { name: "Not now" })).toBeHidden();
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("gold");
  await expect(page).toHaveURL(/seed=gold$/);
  const temperament = spark.getByRole("combobox", { name: "Rival Temperament" });
  await expect(temperament).toHaveValue("");
  await expect(temperament.locator("option:checked")).toHaveText("Seed-random, hidden");
  await expect(temperament.getByRole("option", { name: /tutorial/i })).toHaveCount(0);
});
