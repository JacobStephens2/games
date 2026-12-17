import { expect, expectFreshSeed, test } from "./browser.js";

test("Copper Vale dispatches both trucks to East and restores their jobs paused", async ({ page, origin, activate }) => {
  // Even on a slow software renderer the save must land during the 3.8s survey.
  const time = new Date("2026-12-16T12:00:00Z");
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(+time + 60_000));
  await page.goto(origin + "copper-vale/?seed=frost");
  await page.clock.fastForward(100);
  const button = name => page.getByRole("button", { name, exact: true });
  await activate(button("Select crew 1"));
  await activate(button("Scout East Ford"));
  const pause = page.getByRole("button", { name: /Pause/ });
  const original = await pause.elementHandle();
  // East's first dispatch at 1.2s refreshes the map while the pointer is on Pause.
  for (let step = 0; step < 7; step++) await page.clock.fastForward(200);
  expect(await original.evaluate(button => button.isConnected)).toBe(true);
  await activate(pause);
  await activate(button("Select crew 2"));
  await activate(button("Scout Birch"));
  await page.reload();
  await expect(page.locator("#lineState")).toHaveText("Paused");
  await expect(page.locator("#crewSelect0")).toContainText("Scout East Ford");
  await expect(page.locator("#crewSelect1")).toContainText("Scout Birch");
  await activate(button("New Seed"));
  await expectFreshSeed(page, "frost");
  await expect(page.locator("#lineState")).toHaveText("Ready");
  await expect(button("Learn with Nell")).toBeInViewport();
});

test("Copper Vale charts each payout and keeps the final report on refresh", async ({ page, origin, activate }) => {
  await page.goto(origin + "copper-vale/?seed=remix:learn");
  await expect(page.locator("#outageTime")).toHaveText("20s");
  await activate(page.getByRole("button", { name: "Extend to High Mill" }));
  // Run the same simulation ticks without waiting 100 seconds for animations.
  const sums = await page.evaluate(() => {
    const { game } = lineMode.snapshot();
    while (game.t < LineGame.limit) LineGame.tick(game);
    return { scores: game.score, paid: [0, 1].map(p => game.income.reduce((s, row) => s + row[p], 0)) };
  });
  expect(sums.paid).toEqual(sums.scores);
  await page.reload();
  const chart = page.getByRole("slider", { name: "Income by second" });
  await expect(chart).toBeInViewport();
  await expect(chart).toHaveAttribute("aria-valuenow", "100");
  await chart.press("Home");
  await chart.press("ArrowRight");
  await expect(chart).toHaveAttribute("aria-valuenow", "2");
  await activate(page.getByRole("button", { name: "Score breakdown" }));
  await expect(page.getByRole("button", { name: "Copy Share Card" })).toBeVisible();
});
