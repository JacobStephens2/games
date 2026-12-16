import { expect, expectFreshSeed, expectScreenToStayOpen, test } from "./browser.js";
import { mockRunEndVote } from "./vote-api.js";
import { selectStartingVanguard } from "../../scripts/playwright-game-input.js";

test("Crown & Frontier desktop smoke: marquee box-select, suppressed right-click move, Q/W/E queueing, control groups, and attack-move", async ({ page, hasTouch, origin }) => {
  test.skip(hasTouch, "Crown & Frontier targets Laptop + Mouse desktop");

  await page.goto(`${origin}crown-and-frontier/?seed=frontier-alpha`);

  await expect(page.getByRole("heading", { name: "Crown & Frontier", exact: true })).toBeVisible();
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("frontier-alpha");
  const canvas = page.getByRole("img", { name: "Crown & Frontier battlefield" });
  await expect(canvas).toBeVisible();

  // Sacred Shrine HUD indicators and victory clocks are visible without overlapping the Run HUD.
  await expect(page.getByRole("status", { name: "North Shrine" })).toHaveText("Neutral");
  await expect(page.getByRole("status", { name: "Center Shrine" })).toHaveText("Neutral");
  await expect(page.getByRole("status", { name: "South Shrine" })).toHaveText("Neutral");
  await expect(page.getByRole("status", { name: "Player Shrine clock" })).toHaveText("00:00 / 01:30");
  await expect(page.getByRole("status", { name: "Rival Shrine clock" })).toHaveText("00:00 / 01:30");

  // Single-screen desktop layout fits 1280×800 cleanly with no scrolling.
  expect(await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.scrollHeight,
  ])).toEqual([1280, 800]);

  const selection = page.getByRole("status", { name: "Selection" });
  const orderStatus = page.getByRole("status", { name: "Order status" });
  await expect(selection).toHaveText("0 selected");

  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();

  // Left-drag marquee box-select across the player's starting vanguard (ahead of the base footprints).
  await selectStartingVanguard(page, box);

  await expect(selection).toHaveText("4 selected");

  // Control group 1 assign (Shift+1) and recall (1), without Cmd+1..9 or Ctrl+W collisions.
  await page.keyboard.press("Shift+Digit1");
  await expect(page.locator('[data-group-count="0"]')).toHaveText("4");
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await expect(selection).toHaveText("0 selected");
  await page.keyboard.press("Digit1");
  await expect(selection).toHaveText("4 selected");

  // Ctrl+2 is the browser's switch-tab shortcut on Windows and Linux, so the game leaves it alone.
  const groupTwo = page.locator('[data-group-count="1"]');
  const groupTwoBefore = await groupTwo.textContent();
  await page.evaluate(() => {
    window.__ctrlDigitPrevented = null;
    window.addEventListener("keydown", event => {
      if (event.ctrlKey && event.code === "Digit2") window.__ctrlDigitPrevented = event.defaultPrevented;
    });
  });
  await page.keyboard.press("Control+Digit2");
  expect(await page.evaluate(() => window.__ctrlDigitPrevented)).toBe(false);
  await expect(groupTwo).toHaveText(groupTwoBefore);

  // Right-click move order suppresses browser contextmenu (without requiring Shift+Right-Click).
  await page.evaluate(() => {
    window.__contextMenuPrevented = null;
    document.getElementById("battlefield").addEventListener("contextmenu", event => {
      window.__contextMenuPrevented = event.defaultPrevented;
    });
  });

  const moveX = box.x + box.width * 0.38;
  const moveY = box.y + box.height * 0.50;
  await page.mouse.click(moveX, moveY, { button: "right" });

  expect(await page.evaluate(() => window.__contextMenuPrevented)).toBe(true);
  await expect(orderStatus).toHaveText("Move ordered for 4 units.");

  // Q/W/E production hotkeys (non-camera-jumping, preserving current army selection).
  await page.keyboard.press("KeyQ");
  await expect(page.locator('[data-queue-badge="villager"]')).toHaveText("1");
  await expect(selection).toHaveText("4 selected");

  // Construct Barracks [B] and Range [N] on their build footprints, then queue via W and E.
  await page.keyboard.press("KeyB");
  await page.keyboard.press("KeyN");
  await expect(page.locator('[data-build-status="barracks"]')).toHaveText("Standing", { timeout: 6000 });
  await expect(page.locator('[data-build-status="range"]')).toHaveText("Standing", { timeout: 6000 });

  await page.keyboard.press("KeyW");
  await page.keyboard.press("KeyE");
  await expect(page.locator('[data-queue-badge="spearman"]')).toHaveText("1");
  await expect(page.locator('[data-queue-badge="archer"]')).toHaveText("1");
  await expect(selection).toHaveText("4 selected");

  // A + left-click attack-move order toward rival territory.
  await page.keyboard.press("KeyA");
  await expect(page.getByRole("button", { name: /Attack-Move/ })).toHaveAttribute("aria-pressed", "true");
  await expect(canvas).toHaveAttribute("data-cursor-mode", "attackMove");

  await page.mouse.click(box.x + box.width * 0.72, box.y + box.height * 0.32, { button: "left" });
  await expect(page.getByRole("button", { name: /Attack-Move/ })).toHaveAttribute("aria-pressed", "false");
  await expect(orderStatus).toHaveText("Attack-move ordered for 4 units.");

  // Optional scroll-zoom stays contained with no page scrolling.
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.wheel(0, -120);
  await page.keyboard.press("Digit0");
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  // Mute / Unmute and Seed Replay / New Seed controls work cleanly.
  const mute = page.getByRole("button", { name: "Mute", exact: true });
  const unmute = page.getByRole("button", { name: "Unmute" });
  await mute.click();
  await expect(unmute).toBeVisible();
  await page.reload();
  await expect(unmute).toBeVisible();
  await unmute.click();
  await expect(mute).toBeVisible();

  await page.getByRole("button", { name: "Replay" }).click();
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("frontier-alpha");
  await page.getByRole("button", { name: "New Seed" }).click();
  await expectFreshSeed(page, "frontier-alpha");
});

test("marquee box-selection completes cleanly when dragged past the window edge", async ({ page, hasTouch, origin }) => {
  test.skip(hasTouch, "Crown & Frontier targets Laptop + Mouse desktop");
  await page.goto(`${origin}crown-and-frontier/?seed=frontier-alpha`);
  const canvas = page.getByRole("img", { name: "Crown & Frontier battlefield" });
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();

  // Start drag inside the canvas above-left of the starting vanguard, and release outside the 1280×800 window.
  await page.mouse.move(box.x + box.width * 0.21, box.y + box.height * 0.42);
  await page.mouse.down({ button: "left" });
  await page.mouse.move(1340, 860, { steps: 12 });
  await page.mouse.up({ button: "left" });

  await expect(page.getByRole("status", { name: "Selection" })).toHaveText("4 selected");
});

test("completed Run shows scorecard with victory type, duration, AI tendency, and valid Share Card export", async ({ page, context, hasTouch, origin, activate }) => {
  test.skip(hasTouch, "Crown & Frontier targets Laptop + Mouse desktop");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.clock.install({ time: new Date("2026-12-14T12:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-14T12:00:01Z"));

  const expectRunEndVote = await mockRunEndVote(page, { title: "Crown & Frontier", slug: "crown-and-frontier" });
  await page.goto(`${origin}crown-and-frontier/?seed=frontier-alpha`);
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("frontier-alpha");

  await expect(page.locator("#opening")).toBeVisible();
  await page.keyboard.press("KeyB");
  await expect(page.locator("#opening")).toBeHidden();

  // Advance real simulation ticks until the seeded AI opponent ends the uncontested Run.
  const dialog = page.locator("#run-result");
  let sawLiveShrineHud = false;
  // The AI Tendency is named only on the scorecard, never mid-Run (#69).
  const tendencyName = page.getByText(/\b(Rush|Boom|Tech)\b/).filter({ visible: true });
  let sawTendencyMidRun = false;
  for (let step = 0; step < 960; step++) {
    await page.clock.fastForward(250);
    const states = await page.locator("[data-shrine-state]").allTextContents();
    if (states.some(t => t !== "Neutral")) sawLiveShrineHud = true;
    if (await dialog.isVisible()) break;
    if (step % 20 === 0 && await tendencyName.count()) sawTendencyMidRun = true;
  }
  expect(sawLiveShrineHud).toBe(true);
  expect(sawTendencyMidRun).toBe(false);

  await expectScreenToStayOpen(page, dialog);
  await expect(dialog.locator("#result-victory-type")).toHaveText(/^(Sacred Shrines|Keep Raze|Mutual Keep Raze)$/);
  await expect(dialog.locator("#result-time")).toHaveText(/^\d{2}:\d{2}$/);
  await expect(dialog.locator("#result-time")).not.toHaveText("00:00");
  await expect(dialog.locator("#result-tendency")).toHaveText(/^(Rush|Boom|Tech)$/);

  const heading = await dialog.locator("#result-heading").textContent();
  const victoryType = await dialog.locator("#result-victory-type").textContent();
  const duration = await dialog.locator("#result-time").textContent();
  const tendency = await dialog.locator("#result-tendency").textContent();
  const trained = await dialog.locator("#result-trained").textContent();

  const expectedText = [
    "Crown & Frontier",
    "Seed: frontier-alpha",
    `Outcome: ${heading} (${victoryType})`,
    `Duration: ${duration}`,
    `AI Tendency: ${tendency}`,
    `Units Trained: ${trained}`,
    `${origin}crown-and-frontier/?seed=frontier-alpha`,
  ].join("\n");

  const whatsappHref = await dialog.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href");
  const waUrl = new URL(whatsappHref);
  expect(waUrl.origin).toBe("https://wa.me");
  expect(waUrl.searchParams.get("text")).toBe(expectedText);

  await dialog.getByRole("button", { name: "Copy Share Card" }).click();
  await expect(dialog.locator("#result-share").getByRole("status")).toHaveText("Share Card copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expectedText);

  // Clipboard failure reveals and keeps focus on the manual-copy Share Card textarea (including on click).
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new DOMException("Denied", "NotAllowedError")) },
      configurable: true,
    });
  });
  await dialog.getByRole("button", { name: "Copy Share Card" }).click();
  const fallback = dialog.getByRole("textbox", { name: "Share Card" });
  await expect(fallback).toBeVisible();
  await expect(fallback).toBeFocused();
  await expect(fallback).toHaveValue(expectedText);
  await fallback.click();
  await expect(fallback).toBeFocused();

  await expectRunEndVote(activate);
  await expect(dialog.getByRole("group", { name: "Vote on Crown & Frontier" })).toBeInViewport({ ratio: 1 });

  // Replay restarts cleanly under the same Seed and clears the dialog.
  await dialog.getByRole("button", { name: "Replay" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("frontier-alpha");
  await expect(page.getByRole("status", { name: "Player Shrine clock" })).toHaveText("00:00 / 01:30");
});

test("touch-only phones see a polite laptop-required notice and can return to the Catalog", async ({ page, hasTouch, origin }) => {
  test.skip(!hasTouch, "Mobile touch notice check");
  await page.goto(`${origin}crown-and-frontier/?seed=frontier-alpha`);
  await expect(page.getByRole("heading", { name: "Crown & Frontier", exact: true })).toBeVisible();
  await expect(page.getByText(/Crown & Frontier requires a laptop and mouse/i)).toBeVisible();
  await expect(page.locator("canvas")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const back = page.getByRole("link", { name: "Back to Catalog" });
  const backBox = await back.boundingBox();
  expect(backBox.height).toBeGreaterThanOrEqual(44);
  await back.tap();
  await expect(page).toHaveURL(origin);
});

test("explicit Move mode (M) on a resource node moves selected Villagers instead of gathering", async ({ page, hasTouch, origin }) => {
  test.skip(hasTouch, "Crown & Frontier targets Laptop + Mouse desktop");
  await page.goto(`${origin}crown-and-frontier/?seed=frontier-alpha`);
  const canvas = page.getByRole("img", { name: "Crown & Frontier battlefield" });
  const box = await canvas.boundingBox();
  const scale = Math.min(box.width / 1200, box.height / 720);
  const toScreen = (wx, wy) => ({
    x: box.x + (box.width - 1200 * scale) / 2 + wx * scale,
    y: box.y + (box.height - 720 * scale) / 2 + wy * scale,
  });

  const a = toScreen(90, 345);
  const b = toScreen(210, 465);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down({ button: "left" });
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up({ button: "left" });
  await expect(page.getByRole("status", { name: "Selection" })).not.toHaveText("0 selected");

  await page.keyboard.press("KeyM");
  await expect(page.locator("#btn-move")).toHaveAttribute("aria-pressed", "true");
  const nodePos = toScreen(127, 372);
  await page.mouse.click(nodePos.x, nodePos.y, { button: "left" });

  await expect(page.getByRole("status", { name: "Order status" })).toHaveText(/^Move ordered for /);
});

test("mixed selection right-clicking a node also moves its combat units", async ({ page, hasTouch, origin }) => {
  test.skip(hasTouch, "Crown & Frontier targets Laptop + Mouse desktop");
  await page.goto(`${origin}crown-and-frontier/?seed=frontier-alpha`);
  const canvas = page.getByRole("img", { name: "Crown & Frontier battlefield" });
  const box = await canvas.boundingBox();
  const scale = Math.min(box.width / 1200, box.height / 720);
  const toScreen = (wx, wy) => ({
    x: box.x + (box.width - 1200 * scale) / 2 + wx * scale,
    y: box.y + (box.height - 720 * scale) / 2 + wy * scale,
  });
  await page.keyboard.down("Shift");
  const a = toScreen(60, 300), b = toScreen(420, 620);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down({ button: "left" });
  await page.mouse.move(b.x, b.y, { steps: 10 });
  await page.mouse.up({ button: "left" });
  await page.keyboard.up("Shift");
  await expect(page.getByRole("status", { name: "Selection" })).not.toHaveText(/^[0-4] selected$/);
  const nodePos = toScreen(127, 372);
  await page.mouse.click(nodePos.x, nodePos.y, { button: "right" });
  await expect(page.getByRole("status", { name: "Order status" })).toHaveText(/Move ordered/);
});

test("a first Run fetches Take A's Adaptive Stems and every Sampled Cue after the first gesture", async ({ page, hasTouch, origin }) => {
  test.skip(hasTouch, "Crown & Frontier targets Laptop + Mouse desktop");
  const loaded = new Set();
  page.on("response", response => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith("/audio/crown-and-frontier/") && response.ok()) loaded.add(pathname);
  });
  await page.goto(`${origin}crown-and-frontier/?seed=frontier-alpha`);
  await expect(page.getByRole("img", { name: "Crown & Frontier battlefield" })).toBeVisible();
  expect(loaded.size).toBe(0);
  await page.keyboard.press("Shift");
  const cues = ["melee-hit", "arrow-hit", "unit-slain", "keep-alarm", "building-built"];
  await expect.poll(() => [...loaded].sort()).toEqual([
    ...cues.map(cue => `/audio/crown-and-frontier/cues/${cue}.mp3`),
    "/audio/crown-and-frontier/take-a/calm.mp3",
    "/audio/crown-and-frontier/take-a/intense.mp3",
  ].sort());
  await expect(page.getByRole("button", { name: "Music", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("Surrender needs a confirming second press, then ends the Run as a defeat by Surrender", async ({ page, hasTouch, origin }) => {
  test.skip(hasTouch, "Crown & Frontier targets Laptop + Mouse desktop");
  await page.clock.install({ time: new Date("2026-12-14T12:00:00Z") });
  await page.goto(`${origin}crown-and-frontier/?seed=frontier-alpha`);
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("frontier-alpha");
  await page.clock.fastForward(3000);

  const dialog = page.locator("#run-result");
  const surrender = page.getByRole("button", { name: "Surrender", exact: true });

  // A single press only arms the button; it disarms on its own and the Run carries on.
  await surrender.click();
  const confirm = page.getByRole("button", { name: "Confirm surrender?" });
  await expect(confirm).toBeVisible();
  await page.clock.fastForward(4500);
  await expect(surrender).toBeVisible();
  await expect(dialog).toBeHidden();

  // Shift+S arms too, and Escape cancels it.
  await page.keyboard.press("Shift+KeyS");
  await expect(confirm).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(surrender).toBeVisible();
  await expect(dialog).toBeHidden();

  // Two presses concede the Run.
  await surrender.click();
  await confirm.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("#result-heading")).toHaveText("Surrendered");
  await expect(dialog.locator("#result-summary")).toHaveText(/^You surrendered at \d{2}:\d{2}\. Your Keep stood at \d+ HP; the rival's at \d+ HP\.$/);
  await expect(dialog.locator("#result-victory-type")).toHaveText("Surrender");
  await expect(dialog).toHaveAttribute("data-outcome", "defeat");
  const href = await dialog.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href");
  expect(new URL(href).searchParams.get("text")).toContain("Outcome: Defeat (Surrender)");
  await expect(page.locator("#btn-surrender")).toBeDisabled();

  // Replay starts a fresh Run with Surrender available again.
  await dialog.getByRole("button", { name: "Replay" }).click();
  await expect(dialog).toBeHidden();
  await expect(surrender).toBeEnabled();
});

test("pause before or during play and plan a six-point attack-move with Shift", async ({ page, hasTouch, origin }) => {
  test.skip(hasTouch, "Desktop orders");
  await page.clock.install({ time: new Date("2026-12-14T12:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-14T12:00:01Z"));
  await page.goto(origin + "crown-and-frontier/?seed=frontier-alpha");
  const pause = page.getByRole("button", { name: "Pause", exact: true });
  const resume = page.getByRole("button", { name: "Resume", exact: true });
  const time = page.getByRole("status", { name: "Run time" });
  const orders = page.getByRole("status", { name: "Orders remaining" });
  const canvas = page.locator("#battlefield");
  const bounds = await canvas.boundingBox();
  const scale = Math.min(bounds.width / 1200, bounds.height / 720);
  const click = (x, y, button = "left") => page.mouse.click(
    bounds.x + bounds.width / 2 + (x - 600) * scale,
    bounds.y + bounds.height / 2 + (y - 360) * scale, { button });
  await pause.click();
  await expect(resume).toBeVisible();
  await expect(page.locator("#planning")).toBeVisible();
  await selectStartingVanguard(page, bounds);
  await page.keyboard.press("a");
  await page.keyboard.down("Shift");
  for (const [x, y] of [[430, 570], [287, 540], [225, 350], [290, 210], [440, 160], [580, 174]]) {
    await click(x, y);
    await expect(canvas).toHaveAttribute("data-cursor-mode", "attackMove");
  }
  await page.keyboard.up("Shift");
  await expect(canvas).toHaveAttribute("data-cursor-mode", "normal");
  await expect(orders).toHaveText("6 orders");
  await expect(page.locator("#order-status")).toHaveText("Attack-move queued for 4 units.");
  await page.keyboard.press("b");
  await page.clock.runFor(3500);
  await expect(time).toHaveText("00:00");
  await expect(page.locator('[data-build-status="barracks"]')).toHaveText("0%");
  await expect(orders).toHaveText("6 orders");
  await page.keyboard.press("Space");
  await page.clock.runFor(3500);
  await expect(time).toHaveText("00:03");
  await expect(orders).toHaveText(/[45] orders/);

  await page.keyboard.press("p");
  await page.clock.runFor(2500);
  await expect(time).toHaveText("00:03");
  await expect(resume).toBeVisible();
  // A normal command replaces the path. Subsequent Shift clicks can extend it again.
  await page.keyboard.press("a");
  await click(420, 380);
  await expect(orders).toHaveText("1 order");
  await page.keyboard.down("Shift");
  await click(350, 150);
  await expect(page.locator("#order-status")).toHaveText(/Attack-move queued/);
  await click(540, 340, "right");
  await page.keyboard.up("Shift");
  await expect(orders).toHaveText("3 orders");
  await expect(page.locator("#order-status")).toHaveText(/Move queued/);
  await click(520, 400, "right");
  await expect(orders).toHaveText("1 order");
  await resume.click();
  await page.clock.runFor(1250);
  await expect(time).toHaveText("00:04");
  await page.keyboard.press("p");
  await page.getByRole("button", { name: "Replay" }).click();
  await expect(pause).toBeVisible();
  await expect(time).toHaveText("00:00");
  await expect(orders).toBeHidden();
  await expect(page.locator("#opening")).toBeVisible();
});

test("select production buildings, change flags during training and send a recruit to the new point", async ({ page, hasTouch, origin }) => {
  test.skip(hasTouch, "Desktop orders");
  await page.clock.install({ time: new Date("2026-12-14T12:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-14T12:00:01Z"));
  await page.goto(origin + "crown-and-frontier/?seed=frontier-alpha");
  await page.evaluate(() => document.fonts.ready);
  const field = page.locator("#battlefield");
  const click = async (x, y, button = "left") => {
    const box = await field.boundingBox();
    const scale = Math.min(box.width / 1200, box.height / 720);
    await page.mouse.click(box.x + box.width / 2 + (x - 600) * scale, box.y + box.height / 2 + (y - 360) * scale, { button });
  };
  const selection = page.getByRole("status", { name: "Selection" });
  const order = page.getByRole("status", { name: "Order status" });
  const reset = page.getByRole("button", { name: "Reset rally" });
  await click(157, 478);
  await expect(selection).toHaveText("Keep");
  await click(254, 569, "right");
  await expect(order).toHaveText("New Villagers will gather gold.");
  await click(350, 250, "right");
  await expect(order).toHaveText("New units will move to the flag.");
  await reset.click();
  await expect(order).toContainText("Rally reset");
  await page.keyboard.press("Escape");
  await expect(reset).toBeHidden();
  await expect(page.locator("#opening")).toBeVisible();
  await page.keyboard.press("p");
  await click(275, 442);
  await expect(selection).toHaveText("Barracks");
  await click(380, 460, "right");
  await page.keyboard.press("Space");
  for (let i = 0; i < 12; i++) await page.clock.fastForward(200);
  await page.keyboard.press("w");
  await expect(page.locator('[data-queue-badge="spearman"]')).toHaveText("1");
  await click(275, 442);
  await click(324, 236, "right");
  await expect(order).toHaveText("New units will move to the flag.");
  await page.keyboard.press("Escape");
  for (let i = 0; i < 36; i++) await page.clock.fastForward(200);
  await click(324, 236);
  await expect(selection).toHaveText("1 selected");
  await page.keyboard.press("b");
  await expect(selection).toHaveText("Barracks");
  await page.getByRole("button", { name: "Replay" }).click();
  await expect(reset).toBeHidden();
  await expect(selection).toHaveText("0 selected");
});

test("Range and Stable unlock separately and can train an Archer and Rider together", async ({ page, hasTouch, origin }) => {
  test.skip(hasTouch, "Desktop orders");
  await page.clock.install({ time: new Date("2026-12-14T12:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-14T12:00:01Z"));
  await page.goto(origin + "crown-and-frontier/?seed=frontier-alpha");
  const advance = async ticks => {
    for (let i = 0; i < ticks; i++) await page.clock.fastForward(200);
  };
  const archer = page.locator('[data-queue="archer"]');
  const rider = page.locator('[data-queue="rider"]');
  const selection = page.getByRole("status", { name: "Selection" });
  await page.keyboard.press("n");
  await advance(15);
  await expect(archer).toBeEnabled();
  await expect(rider).toBeDisabled();
  await page.keyboard.press("r");
  await expect(page.locator("#order-status")).toContainText("Build Stable [V]");
  await page.keyboard.press("v");
  await page.keyboard.press("v");
  await expect(selection).toHaveText("Stable");
  await advance(15);
  await expect(rider).toBeEnabled();
  await page.keyboard.press("n");
  await expect(selection).toHaveText("Range");
  await page.keyboard.press("e");
  await page.keyboard.press("r");
  const archerCount = page.locator('[data-queue-badge="archer"]');
  const riderCount = page.locator('[data-queue-badge="rider"]');
  await expect(archerCount).toHaveText("1");
  await expect(riderCount).toHaveText("1");
  await advance(20);
  await expect(archerCount).toBeEmpty();
  await expect(riderCount).toHaveText("1");
  await advance(5);
  await expect(riderCount).toBeEmpty();
});
