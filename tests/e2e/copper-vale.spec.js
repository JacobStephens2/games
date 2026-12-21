import { expect, expectFreshSeed, test } from "./browser.js";

test("Nell narrates the tutorial while Enter follows her instructions", async ({ page, origin, activate }) => {
  await page.addInitScript(() => {
    const AudioElement = window.Audio;
    window.nellClips = [];
    window.Audio = function (src) {
      const clip = new AudioElement(src);
      window.nellClips.push(clip);
      return clip;
    };
  });
  await page.goto(origin + "copper-vale/?seed=frost");
  const button = name => page.getByRole("button", { name, exact: true });
  const activeClip = () => page.evaluate(() => {
    const clip = window.nellClips.at(-1);
    return clip && !clip.paused && clip.currentTime > 0 ? new URL(clip.src).pathname : null;
  });

  await activate(button("Learn with Nell"));
  const opening = "/audio/copper-vale/nell-line/reach-the-mill.mp3";
  await expect.poll(activeClip).toBe(opening);

  await activate(button("Mute"));
  expect(await page.evaluate(() => window.nellClips.at(-1).paused)).toBe(true);
  await expect(button("Nell’s voice")).toHaveAttribute("aria-pressed", "true");
  await activate(button("Unmute"));
  await expect.poll(activeClip).toBe(opening);

  await page.locator("#lineInfo").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#lineTip")).toContainText("Watch both crews");
  await expect(button("Next lesson →")).toBeVisible({ timeout: 15_000 });
  const review = "/audio/copper-vale/nell-line/reach-the-mill-review.mp3";
  await expect.poll(activeClip).toBe(review);
  await page.keyboard.press("Enter");
  await expect(page.locator("#lineInfo h3")).toHaveText("Read the rival");
  await expect.poll(activeClip).toBe("/audio/copper-vale/nell-line/line-02-instruction.mp3");

  const voice = button("Nell’s voice");
  await activate(voice);
  await expect(voice).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => window.nellClips.at(-1).paused)).toBe(true);
  await expect(page.locator("#lineTip")).toContainText("Send Crew 2 to scout Ash");
});

test("A saved Field trial opens a fresh Line crews match", async ({ page, origin, activate }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("copper-vale.v1:/copper-vale/:retired-mode", JSON.stringify({
      style: 1, seed: 42, audio: { music: false, effects: true }, field: {},
    }));
  });
  await page.goto(origin + "copper-vale/?seed=retired-mode");
  await expect(page.locator("#lineState")).toHaveText("Ready");
  await expect(page.locator("#music")).toHaveAttribute("aria-pressed", "false");

  const button = name => page.getByRole("button", { name, exact: true });
  await activate(button("New match"));
  const modes = page.getByLabel("Game mode");
  await expect(modes.getByRole("option")).toHaveText([
    "Line crews · 3D network", "Grid duel · Fog of war", "Simultaneous rounds · Open map",
  ]);
  await modes.selectOption("live");
  await activate(button("Start a new duel"));
  await activate(button("Tutorial"));
  await expect(page.locator("#panel h3")).toHaveText("Light High Mill");
  await page.keyboard.press("Enter");
  await expect(page.locator("#panel .speech")).toContainText("Watch the map");
});

test("Enter reveals the selected order and advances simultaneous rounds", async ({ page, origin, activate }) => {
  await page.goto(origin + "copper-vale/?seed=frost");
  const button = name => page.getByRole("button", { name, exact: true });
  await activate(button("New match"));
  await page.getByLabel("Game mode").selectOption("classic");
  await activate(button("Start a new duel"));

  const commit = button("Lock in & reveal →");
  await expect(commit).toBeDisabled();
  await page.keyboard.press("Enter");
  await expect(commit).toBeDisabled();
  await expect(page.locator("#score .mid")).toContainText("Round 1 / 12");

  await page.locator("#order").selectOption({ index: 1 });
  await expect(commit).toBeEnabled();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Orders revealed" })).toBeVisible();
  await expect(button("Next round →")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.locator("#score .mid")).toContainText("Round 2 / 12");
  await expect(commit).toBeVisible();
});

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
