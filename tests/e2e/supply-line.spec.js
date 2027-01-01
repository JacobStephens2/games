import { expect, expectFreshSeed, expectScreenToStayOpen, test } from "./browser.js";
import { mockRunEndVote } from "./vote-api.js";
import { computeLayout, posToY } from "../../src/supply-line/scenery.ts";

async function canvasSignature(canvas) {
  return canvas.evaluate(element => {
    const ctx = element.getContext("2d");
    const { data } = ctx.getImageData(0, 0, element.width, element.height);
    let hash = 5381;
    for (let i = 0; i < data.length; i += 16) {
      hash = (Math.imul(hash, 33) ^ data[i] ^ data[i + 1] ^ data[i + 2]) >>> 0;
    }
    return hash;
  });
}

test("Supply Line renders a HiDPI 60Hz Canvas lane with >=44px controls and zero overflow", async ({
  page, viewport, deviceScaleFactor, origin, activate,
}) => {
  await page.clock.install({ time: new Date("2026-12-14T15:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-14T15:00:01Z"));
  await page.goto(`${origin}supply-line/?seed=advance`);

  await expect(page.getByRole("heading", { name: "Supply Line", exact: true })).toBeVisible();
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("advance");

  const canvas = page.getByRole("img", { name: "Supply Line battlefield" });
  await expect(canvas).toBeVisible();
  await expect(canvas).toBeInViewport({ ratio: 1 });

  // Zero horizontal or vertical overflow across both mobile (390×844) and desktop (1280×800)
  expect(await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.scrollHeight,
  ])).toEqual([viewport.width, viewport.height]);

  // Verify HiDPI backing pixel size matches CSS pixels * devicePixelRatio
  const canvasDims = await canvas.evaluate(el => ({
    clientW: el.clientWidth,
    clientH: el.clientHeight,
    pixelW: el.width,
    pixelH: el.height,
  }));
  expect(canvasDims.clientW).toBeGreaterThan(240);
  expect(canvasDims.clientH).toBeGreaterThan(240);
  expect(canvasDims.pixelW).toBe(Math.round(canvasDims.clientW * deviceScaleFactor));
  expect(canvasDims.pixelH).toBe(Math.round(canvasDims.clientH * deviceScaleFactor));

  // Verify all HUD controls stay inside the Run HUD container border (no horizontal overflow) and >=44px
  const hud = page.getByRole("group", { name: "Run controls" });
  const hudTargets = hud.locator("a, button");
  // Replay, New Seed, Music, Mute and Back to Catalog: the soundtrack adds the Music toggle.
  await expect(hudTargets).toHaveCount(5);
  const hudBounds = await hud.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const rights = [...el.querySelectorAll("a, button")].map(item => item.getBoundingClientRect().right);
    return {
      right: rect.right,
      clientWidth: el.clientWidth,
      scrollWidth: el.scrollWidth,
      maxControlRight: Math.max(...rights),
    };
  });
  expect(hudBounds.maxControlRight).toBeLessThanOrEqual(hudBounds.right);
  expect(hudBounds.scrollWidth).toBeLessThanOrEqual(hudBounds.clientWidth);
  for (const target of await hudTargets.all()) {
    await expect(target).toBeInViewport({ ratio: 1 });
    const box = await target.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }

  for (const name of [/^Mill /, /^Skirmisher /, /^Vanguard /, /^Fortify /]) {
    const button = page.getByRole("button", { name });
    await expect(button).toBeInViewport({ ratio: 1 });
    const box = await button.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }

  // Opening hint dismisses on order and Canvas animates as units march
  const hint = page.getByText(/Your first order starts the battle/);
  await expect(hint).toBeVisible();
  for (let i = 0; i < 100; i++) await page.clock.fastForward(250);
  await expect(page.locator("#supply")).toHaveText("90");
  await expect(page.locator("#run-result")).toBeHidden();
  const beforeSig = await canvasSignature(canvas);
  await activate(page.getByRole("button", { name: /^Skirmisher / }));
  await expect(hint).toBeHidden();
  await page.clock.runFor(600);
  const afterSig = await canvasSignature(canvas);
  expect(afterSig).not.toBe(beforeSig);
});

test("tap buttons dispatch Mill, Skirmisher, Fortify, and Vanguard accurately without double-triggers", async ({
  page, origin, activate,
}) => {
  await page.clock.install({ time: new Date("2026-12-14T15:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-14T15:00:01Z"));
  await page.goto(`${origin}supply-line/?seed=advance`);

  const mill = page.getByRole("button", { name: /^Mill / });
  const skirmisher = page.getByRole("button", { name: /^Skirmisher / });
  const vanguard = page.getByRole("button", { name: /^Vanguard / });
  const fortify = page.getByRole("button", { name: /^Fortify / });
  const supply = page.getByRole("status", { name: "Supply", exact: true });
  const income = page.getByRole("status", { name: "Supply income" });
  const mills = page.getByRole("status", { name: "Mills" });
  const flag1 = page.getByRole("status", { name: "Milepost Flag 1" });

  await expect(supply).toHaveText("90");
  await activate(mill);
  await expect(supply).toHaveText("50");
  await expect(mills).toHaveText("1/3 Mills");
  await expect(income).toHaveText("+5.5/sec");
  const purchase = page.locator('#income-change [data-source="Mill"]');
  await expect(purchase).toHaveText("Mill +2.5/sec");
  const badge = await purchase.boundingBox();
  const button = await mill.boundingBox();
  expect(badge.y + badge.height).toBeLessThan(button.y);
  expect(button.y - badge.y - badge.height).toBeLessThan(32);
  expect(Math.abs(badge.x + badge.width / 2 - button.x - button.width / 2)).toBeLessThan(24);
  await expect(page.locator("#income-sources")).toHaveText("Base 3 · Mills 2.5 · Flags 0");
  await expect(mill).toContainText("60 Supply");

  // Pointer click/tap releases focus so Space never double-triggers an order button
  await expect(mill).not.toBeFocused();
  await page.keyboard.press("Space");
  await expect(supply).toHaveText("50");

  await activate(skirmisher);
  await expect(supply).toHaveText("25");
  await expect(vanguard).toBeDisabled();
  await expect(vanguard).toHaveAttribute("data-wait", "6s");

  for (let i = 0; i < 12; i += 1) await page.clock.fastForward(250);
  await expect(flag1).toHaveText("Player");
  await expect(fortify).toContainText("Guard flag 1");
  await expect(income).toHaveText("+7.5/sec");
  const capture = page.locator('#income-change [data-source="Flag 1"]');
  await expect(capture).toHaveText("Flag 1 +2/sec");
  const lane = await page.locator("#lane").boundingBox();
  const gain = await capture.boundingBox();
  // Flag 1 is a quarter of the way from the player's base to the enemy keep.
  expect(gain.x).toBeGreaterThan(lane.x + lane.width / 2);
  expect(gain.x + gain.width).toBeLessThanOrEqual(lane.x + lane.width);
  const flagY = lane.y + posToY(computeLayout(lane.width, lane.height), 0.25);
  expect(Math.abs(gain.y + gain.height / 2 - flagY)).toBeLessThan(2);
  await expect(page.locator("#income-sources")).toHaveText("Base 3 · Mills 2.5 · Flags 2");

  await activate(fortify);
  await expect(flag1).toHaveText("Player · Fort");
  await expect(income).toHaveText("+7.5/sec");

  for (let i = 0; i < 32; i += 1) await page.clock.fastForward(250);
  const supplyBeforeVanguard = Number(await supply.textContent());
  expect(supplyBeforeVanguard).toBeGreaterThanOrEqual(55);
  await activate(vanguard);
  const supplyAfterVanguard = Number(await supply.textContent());
  expect(supplyBeforeVanguard - supplyAfterVanguard).toBe(55);
});

test("the rate readout names the flag when a capture is reversed", async ({ page, origin, activate }) => {
  await page.clock.install({ time: new Date("2026-12-14T15:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-14T15:00:01Z"));
  await page.goto(`${origin}supply-line/?seed=guard`);
  await activate(page.locator('[data-order="Skirmisher"]'));
  const change = page.locator("#income-change");
  for (let i = 0; i < 120; i++) {
    await page.clock.fastForward(250);
    if (await change.locator('[data-direction="down"]').count()) break;
  }
  const loss = change.locator('[data-direction="down"]');
  await expect(loss).toHaveText("Flag 2 −2/sec");
  const lane = await page.locator("#lane").boundingBox();
  const badge = await loss.boundingBox();
  expect(badge.x).toBeGreaterThan(lane.x + lane.width / 2);
  expect(Math.abs(badge.y + badge.height / 2 - lane.y - lane.height / 2)).toBeLessThan(2);
  await expect(page.locator("#income")).toHaveText("+5/sec");
  await expect(page.locator("#income-sources")).toHaveText("Base 3 · Mills 0 · Flags 2");
});

test("pause freezes both sides and blocks orders until resume, and Replay clears the pause", async ({
  page, origin, activate,
}) => {
  await page.clock.install({ time: new Date("2026-12-14T15:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-14T15:00:01Z"));
  await page.goto(`${origin}supply-line/?seed=advance`);
  await activate(page.locator('[data-order="Skirmisher"]'));
  await page.clock.runFor(300);
  await activate(page.getByRole("button", { name: "Pause", exact: true }));
  const resume = page.getByRole("button", { name: "Resume", exact: true });
  await expect(resume).toBeVisible();
  await expect(page.locator("#paused")).toBeVisible();
  const supply = page.locator("#supply");
  const amount = await supply.textContent();
  const lane = page.locator("#lane");
  const frozen = await canvasSignature(lane);
  await expect(page.locator("[data-order]:enabled")).toHaveCount(0);
  await page.keyboard.press("Digit1");
  for (let i = 0; i < 18; i++) await page.clock.fastForward(250);
  await expect(supply).toHaveText(amount);
  expect(await canvasSignature(lane)).toEqual(frozen);
  await expect(page.locator("#mills")).toHaveText("0/3 Mills");
  await activate(resume);
  await page.clock.runFor(650);
  expect(Number(await supply.textContent())).toBeGreaterThan(Number(amount));
  await page.keyboard.press("p");
  await expect(resume).toBeVisible();
  await activate(page.getByRole("group", { name: "Run controls" }).getByRole("button", { name: "Replay" }));
  await expect(page.locator("#paused")).toBeHidden();
  await expect(supply).toHaveText("90");
  await expect(page.locator("#income-change")).toBeEmpty();
});

test("desktop 1–4 hotkeys dispatch orders accurately without double-triggers or modifier hijack", async ({
  page, hasTouch, origin,
}) => {
  test.skip(hasTouch, "Desktop keyboard hotkeys");
  await page.clock.install({ time: new Date("2026-12-14T15:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-14T15:00:01Z"));
  await page.goto(`${origin}supply-line/?seed=advance`);

  const supply = page.getByRole("status", { name: "Supply", exact: true });
  const income = page.getByRole("status", { name: "Supply income" });
  const mills = page.getByRole("status", { name: "Mills" });
  const flag1 = page.getByRole("status", { name: "Milepost Flag 1" });

  // Hotkey 1 builds one Mill (90 -> 50 Supply)
  await page.keyboard.press("Digit1");
  await expect(supply).toHaveText("50");
  await expect(mills).toHaveText("1/3 Mills");
  await expect(income).toHaveText("+5.5/sec");

  // Auto-repeat keydown does NOT trigger an order
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "2", code: "Digit2", repeat: true, bubbles: true }));
  });
  await expect(supply).toHaveText("50");

  // Ctrl+2 leaves browser tab shortcuts alone and does NOT dispatch an order
  await page.evaluate(() => {
    window.__ctrl2Prevented = null;
    window.addEventListener("keydown", e => {
      if (e.ctrlKey && e.code === "Digit2") window.__ctrl2Prevented = e.defaultPrevented;
    });
  });
  await page.keyboard.press("Control+Digit2");
  expect(await page.evaluate(() => window.__ctrl2Prevented)).toBe(false);
  await expect(supply).toHaveText("50");

  // Hotkey 2 spawns exactly one Skirmisher (50 -> 25 Supply)
  await page.keyboard.press("Digit2");
  await expect(supply).toHaveText("25");

  // Let Skirmisher capture Milepost Flag 1, then press 4 to Fortify it
  for (let i = 0; i < 12; i += 1) await page.clock.fastForward(250);
  await expect(flag1).toHaveText("Player");
  await page.keyboard.press("Digit4");
  await expect(flag1).toHaveText("Player · Fort");

  // Accumulate Supply and press 3 to deploy exactly one Vanguard (-55 Supply)
  for (let i = 0; i < 32; i += 1) await page.clock.fastForward(250);
  const before = Number(await supply.textContent());
  await page.keyboard.press("Digit3");
  expect(before - Number(await supply.textContent())).toBe(55);
});

test("unified Run HUD supports mid-run Replay, New Seed, Mute persistence, long Seeds, and Back to Catalog", async ({
  page, viewport, origin, activate,
}) => {
  await page.goto(`${origin}supply-line/?seed=first+snow%2B%E2%9D%84`);

  const hud = page.getByRole("group", { name: "Run controls" });
  const seedOut = hud.getByRole("status", { name: "Seed" });
  await expect(seedOut).toHaveText("first snow+❄");

  // Spend Supply mid-run, then hit mid-run Replay to reset cleanly on the same Seed
  await activate(page.getByRole("button", { name: /^Mill / }));
  await expect(page.getByRole("status", { name: "Mills" })).toHaveText("1/3 Mills");
  await activate(hud.getByRole("button", { name: "Replay" }));
  await expect(page.getByRole("status", { name: "Mills" })).toHaveText("0/3 Mills");
  await expect(page.getByRole("status", { name: "Supply income" })).toHaveText("+3/sec");
  await expect(seedOut).toHaveText("first snow+❄");

  // New Seed updates the active Seed and URL; Replay preserves the new Seed
  await activate(hud.getByRole("button", { name: "New Seed" }));
  const nextSeed = await expectFreshSeed(page, "first snow+❄");
  await activate(hud.getByRole("button", { name: "Replay" }));
  await expect(seedOut).toHaveText(nextSeed);

  // Mute persists across reload
  const mute = hud.getByRole("button", { name: "Mute", exact: true });
  const unmute = hud.getByRole("button", { name: "Unmute" });
  await activate(mute);
  await expect(unmute).toBeVisible();
  await page.reload();
  await expect(unmute).toBeVisible();
  await activate(unmute);
  await expect(mute).toBeVisible();

  // Long Seed keeps zero horizontal overflow and all HUD targets >=44px inside viewport and Run HUD border
  const longSeed = "supplyline".repeat(25);
  await page.goto(`${origin}supply-line/?seed=${encodeURIComponent(longSeed)}`);
  await expect(seedOut).toHaveText(longSeed);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
  const longHudBounds = await hud.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const rights = [...el.querySelectorAll("a, button")].map(item => item.getBoundingClientRect().right);
    return {
      right: rect.right,
      clientWidth: el.clientWidth,
      scrollWidth: el.scrollWidth,
      maxControlRight: Math.max(...rights),
    };
  });
  expect(longHudBounds.maxControlRight).toBeLessThanOrEqual(longHudBounds.right);
  expect(longHudBounds.scrollWidth).toBeLessThanOrEqual(longHudBounds.clientWidth);
  for (const target of await hud.locator("a, button").all()) {
    await expect(target).toBeInViewport({ ratio: 1 });
    const box = await target.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }

  // Intermediate desktop width (640×800) stacks masthead without clipping Run HUD controls
  if (viewport.width > 640) {
    await page.setViewportSize({ width: 640, height: 800 });
    const midBounds = await hud.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const rights = [...el.querySelectorAll("a, button")].map(item => item.getBoundingClientRect().right);
      return {
        right: rect.right,
        clientWidth: el.clientWidth,
        scrollWidth: el.scrollWidth,
        maxControlRight: Math.max(...rights),
      };
    });
    expect(midBounds.maxControlRight).toBeLessThanOrEqual(midBounds.right);
    expect(midBounds.scrollWidth).toBeLessThanOrEqual(midBounds.clientWidth);
    for (const target of await hud.locator("a, button").all()) {
      await expect(target).toBeInViewport({ ratio: 1 });
    }
    await page.setViewportSize(viewport);
  }

  // Back to Catalog navigates cleanly to /
  await activate(hud.getByRole("link", { name: "Back to Catalog" }));
  await expect(page).toHaveURL(origin);
  await expect(page.getByRole("heading", { name: "Game Catalog" })).toBeVisible();
});

// Defend the base once, then let the Commander end the Run.
async function runToScorecard(page) {
  await page.getByRole("button", { name: /^Fortify / }).click();
  const dialog = page.locator("#run-result");
  for (let step = 0; step < 300; step += 1) {
    await page.clock.fastForward(250);
    if (await dialog.isVisible()) break;
  }
  return dialog;
}

test("completed Run shows scorecard with dual Copy and WhatsApp Share Card and Replay", async ({
  page, context, origin, activate,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.clock.install({ time: new Date("2026-12-14T15:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-14T15:00:01Z"));

  const seedParam = "first+snow%2B%E2%9D%84";
  await page.goto(`${origin}supply-line/?seed=${seedParam}`);

  const dialog = await runToScorecard(page);

  await expectScreenToStayOpen(page, dialog);
  await expect(dialog.locator("#result-heading")).toHaveText("Defeat");
  await expect(dialog.locator("#result-detail")).toHaveText("The Player Base fell.");
  const timeText = await dialog.locator("#run-time").textContent();
  const commanderText = await dialog.locator("#run-commander").textContent();
  expect(timeText).toMatch(/^\d+\.\d s$/);
  expect(commanderText).toMatch(/^(Rush|Boom|Turtle)$/);

  const expectedCard = [
    "Supply Line",
    "Seed: first snow+❄",
    "Defeat",
    `Elapsed time: ${timeText}`,
    "Peak Supply/sec: 3",
    "Flags held: 0",
    `Commander: ${commanderText}`,
    "Total score: 120",
    `${origin}supply-line/?seed=${seedParam}`,
  ].join("\n");

  // WhatsApp Share Card link matches exact formatted card
  const waHref = await dialog.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href");
  const waUrl = new URL(waHref);
  expect(waUrl.origin).toBe("https://wa.me");
  expect(waUrl.searchParams.get("text")).toBe(expectedCard);

  // Copy Share Card copies exact text to clipboard
  const copyBtn = dialog.getByRole("button", { name: "Copy Share Card" });
  await activate(copyBtn);
  await expect(dialog.getByRole("status", { name: "Share Card status" })).toHaveText("Share Card copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expectedCard);

  // Clipboard denial reveals manual copy textarea fallback with exact text
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new DOMException("Denied", "NotAllowedError")) },
      configurable: true,
    });
  });
  await activate(copyBtn);
  const fallback = dialog.getByRole("textbox", { name: "Share Card" });
  await expect(fallback).toBeVisible();
  await expect(fallback).toBeFocused();
  await expect(fallback).toHaveValue(expectedCard);

  // Replay from the scorecard dialog closes dialog and restarts cleanly on the same Seed
  await activate(dialog.getByRole("button", { name: "Replay" }));
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("img", { name: "Supply Line battlefield" })).toBeFocused();
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("first snow+❄");
  await expect(page.getByRole("status", { name: "Player Base health" })).toHaveText("240 HP");
});

test("the Supply Line leaderboard posts the scorecard total after defeat", async ({ page, origin, activate }) => {
  await page.clock.install({ time: new Date("2026-12-14T15:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-14T15:00:01Z"));
  await page.route("**/api/leaderboards", route => route.fulfill({ json: { games: ["supply-line"] } }));
  let submitted;
  await page.route("**/api/leaderboards/supply-line?mode=original", route => {
    submitted = route.request().postDataJSON();
    return route.fulfill({ json: { top: [submitted], rank: 1 } });
  });
  await page.goto(origin + "supply-line/?seed=first+snow%2B%E2%9D%84");
  const dialog = await runToScorecard(page);
  await expect(dialog.locator("#run-score")).toHaveText("120");
  await dialog.getByRole("textbox", { name: "Public display name" }).fill("Piper");
  await activate(dialog.getByRole("button", { name: "Post score" }));
  await expect(dialog.locator(".leaderboard li.my-run")).toContainText("Piper");
  expect(submitted).toMatchObject({ name: "Piper", score: 120, won: false });
  await activate(dialog.getByRole("button", { name: "Replay" }));
  await expect(dialog).toBeHidden();
});

test("the Run scorecard takes a Vote on Supply Line", async ({ page, origin, activate }) => {
  const expectRunEndVote = await mockRunEndVote(page, { title: "Supply Line", slug: "supply-line" });
  await page.clock.install({ time: new Date("2026-12-14T15:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-14T15:00:01Z"));
  await page.goto(`${origin}supply-line/?seed=advance`);
  const dialog = await runToScorecard(page);
  await expect(dialog.getByRole("button", { name: "Copy Share Card" })).toBeVisible();
  await expectRunEndVote(activate);
  await expect(dialog.getByRole("group", { name: "Vote on Supply Line" })).toBeInViewport({ ratio: 1 });
});

test("a first Run fetches Take A's Adaptive Stems and every Sampled Cue after the first gesture", async ({ page, origin }) => {
  const loaded = new Set();
  page.on("response", response => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith("/audio/supply-line/") && response.ok()) loaded.add(pathname);
  });
  await page.goto(`${origin}supply-line/?seed=advance`);
  await expect(page.getByRole("heading", { name: "Supply Line", exact: true })).toBeVisible();
  expect(loaded.size).toBe(0);
  await page.keyboard.press("Shift");
  const cues = ["clash-1", "clash-2", "stronghold-hit", "barricade-break", "fortify", "mill"];
  await expect.poll(() => [...loaded].sort()).toEqual([
    ...cues.map(cue => `/audio/supply-line/cues/${cue}.mp3`),
    "/audio/supply-line/take-a/calm.mp3",
    "/audio/supply-line/take-a/intense.mp3",
  ].sort());
  await expect(page.getByRole("button", { name: "Music", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("Supply Line rotates four synchronized pairs across replays and visits", async ({ page, origin, activate }) => {
  const tracks = [];
  page.on("response", response => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith("/audio/supply-line/take-") && response.ok()) tracks.push(pathname);
  });
  const replay = page.getByRole("group", { name: "Run controls" }).getByRole("button", { name: "Replay" });
  for (const [index, take] of ["a", "b", "c", "d", "a"].entries()) {
    tracks.length = 0;
    if (index === 0 || index === 3) {
      await page.goto(origin + "supply-line/?seed=advance");
      await expect(replay).toBeVisible();
      await page.keyboard.press("Shift");
    } else {
      await activate(replay);
    }
    await expect.poll(() => [...tracks].sort()).toEqual([
      `/audio/supply-line/take-${take}/calm.mp3`,
      `/audio/supply-line/take-${take}/intense.mp3`,
    ]);
  }
});
