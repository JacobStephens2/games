import { expect, expectFreshSeed, expectScreenToStayOpen, test } from "./browser.js";

test.beforeEach(async ({ page, origin }) => {
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-01-01T00:00:01Z"));
  await page.goto(origin + "rift-blade/?seed=starfall");
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("starfall");
});

async function playerCentre(arena) {
  return arena.evaluate(canvas => {
    const ctx = canvas.getContext("2d");
    const { data, width } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let x = 0;
    let y = 0;
    let found = 0;
    for (let pixel = 0; pixel < data.length; pixel += 4) {
      // The player's opaque cyan (#4ef9ff) has no rival or pillar counterpart.
      if (data[pixel] === 78 && data[pixel + 1] === 249 && data[pixel + 2] === 255 && data[pixel + 3] === 255) {
        const index = pixel / 4;
        x += index % width;
        y += Math.floor(index / width);
        found++;
      }
    }
    return { x: x / found, y: y / found, found };
  });
}

async function throwWithStick(page) {
  const pad = page.getByRole("group", { name: "Floating thumbstick" });
  const action = page.getByRole("button", { name: "Throw" });
  await expect(pad).toHaveCSS("touch-action", "none");
  await expect(pad).toHaveCSS("user-select", "none");
  for (const button of [action, page.getByRole("button", { name: "Dash" })]) {
    await expect(button).toBeInViewport({ ratio: 1 });
    const box = await button.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(48);
    expect(box.height).toBeGreaterThanOrEqual(48);
  }
  const box = await pad.boundingBox();
  const target = await action.boundingBox();
  const touch = await page.context().newCDPSession(page);
  const send = (type, ...touchPoints) => touch.send("Input.dispatchTouchEvent", { type, touchPoints });
  const start = { x: box.x + 45, y: box.y + 50, id: 1 };
  await send("touchStart", start);
  const base = await pad.locator("#stick").boundingBox();
  expect(base.x + base.width / 2).toBeCloseTo(start.x, 0);
  expect(base.y + base.height / 2).toBeCloseTo(start.y, 0);
  const moving = { ...start, x: start.x + 60 };
  await send("touchMove", moving);
  await page.clock.runFor(150);
  await expect(page.getByText("Shield blocks one shot.")).toBeVisible();
  await send("touchStart", moving, { x: target.x + 30, y: target.y + 30, id: 2 });
  await send("touchEnd");
  await touch.detach();
}

test("move and aim, throw, recall and recharge Dash", async ({ page, hasTouch }) => {
  const arena = page.getByRole("img", { name: "Rift Blade arena" });
  const blade = page.getByRole("status", { name: "Blade" });
  const dash = page.getByRole("status", { name: "Dash" });
  await expect(arena).toBeInViewport({ ratio: 1 });
  await expect(blade).toHaveText("Ready");
  const { x, y, width, height } = await arena.boundingBox();
  const throwBlade = () => page.mouse.click(x + width * 0.55, y + height * 0.60);

  if (hasTouch) {
    await throwWithStick(page);
    await page.clock.runFor(250);
  } else {
    // Step right, then aim diagonally back toward the top rival. Neither
    // standing still nor throwing straight ahead from here lands the hit.
    await page.keyboard.down("d");
    await page.clock.runFor(350);
    await page.keyboard.up("d");
    await throwBlade();
    await page.clock.runFor(500);
    await expect(page.getByRole("status", { name: "Rivals" })).toHaveText("2");
  }
  await expect(blade).toHaveText("Flying");
  // Recall waits until the blade comes to rest.
  const recall = page.getByRole("button", { name: "Recall" });
  if (hasTouch) {
    await expect(recall).toHaveAttribute("aria-disabled");
    await recall.dispatchEvent("pointerdown", { button: 0 });
  } else await throwBlade();
  await page.clock.runFor(50);
  await expect(blade).toHaveText("Flying");
  for (let wait = 0; wait < 20 && await blade.textContent() !== "Stuck"; wait++) await page.clock.runFor(100);
  await expect(blade).toHaveText("Stuck");
  if (hasTouch) {
    await expect(recall).not.toHaveAttribute("aria-disabled");
    await recall.tap();
  } else await throwBlade();
  await page.clock.runFor(50);
  await expect(blade).toHaveText("Returning");
  await page.clock.runFor(1000);
  await expect(blade).toHaveText("Ready");

  if (hasTouch) await page.getByRole("button", { name: "Dash" }).tap();
  else await page.keyboard.press("Space");
  await page.clock.runFor(50);
  await expect(dash).toHaveText("Parry");
  await page.clock.runFor(200);
  await expect(dash).toHaveText(/0\.\ds/);
  await page.clock.runFor(900);
  await expect(dash).toHaveText("Ready");
});

test("a lethal hit ends play until Replay starts the same Seed", async ({ page, activate, hasTouch }) => {
  if (hasTouch) await page.getByRole("button", { name: "Dash" }).tap();
  else await page.keyboard.press("Space");
  await page.clock.runFor(6500);
  const result = page.getByRole("dialog", { name: "Defeat" });
  await expectScreenToStayOpen(page, result);
  await expect(result.getByText("Rounds cleared")).toBeVisible();
  await expect(result.getByText("0 / 7")).toBeVisible();
  await expect(result.getByText("No Relics")).toBeVisible();
  const back = await result.getByRole("link", { name: "Back to Catalog" }).boundingBox();
  expect(back.height).toBeGreaterThanOrEqual(44);
  await activate(result.getByRole("button", { name: "Replay" }));
  await expect(result).toBeHidden();
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("starfall");
  await expect(page.getByRole("status", { name: "Rivals" })).toHaveText("3");
  await expect(page.getByText("Move or throw to start.")).toBeVisible();
});

test("mute and fresh Seed controls reset the arena and preserve the new Seed on Replay", async ({ page, activate }) => {
  const hud = page.getByRole("group", { name: "Run controls" });
  const toggle = name => activate(hud.getByRole("button", { name, exact: true }));
  await toggle("Mute");
  await toggle("Unmute");
  await expect(hud.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
  await activate(page.getByRole("img", { name: "Rift Blade arena" }));
  await page.clock.runFor(200);
  await toggle("New Seed");
  const seed = await expectFreshSeed(page, "starfall");
  await expect(page.getByRole("status", { name: "Round", exact: true })).toHaveText("1 / 7");
  await expect(page.getByRole("status", { name: "Blade" })).toHaveText("Ready");
  await toggle("Replay");
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText(seed);
});

// Aim at the opening trio and each reinforcement on starfall, recalling once the
// blade has come to rest. The clock advances in quarter seconds so each frame
// stays within the Slice Kit's time clamp.
const firstRound = [
  [0, 210, 150, 4], [6, 318, 178, 4], [13, 510, 150, 6], [27, 690, 390, 8],
  [43, 570, 150, 5], [57, 30, 30, 4], [64, 30, 90, 5], [77, 210, 450, 4],
];
const secondRoundWithGiantBlade = [
  [0, 630, 30, 4], [6, 317, 159, 6], [19, 570, 150, 5], [33, 570, 150, 5],
  [41, 450, 150, 7], [56, 90, 90, 5], [70, 90, 90, 5], [78, 30, 270, 3], [88, 630, 330, 5],
];

async function clearStarfall(page, activate, throws) {
  const arena = page.getByRole("img", { name: "Rift Blade arena" });
  const { width, height } = await arena.boundingBox();
  let frame = 0;
  async function advanceTo(target) {
    while (frame < target) {
      await page.clock.fastForward(250);
      frame++;
    }
  }
  for (const [at, x, y, flight = 2] of throws) {
    await advanceTo(at);
    const position = { x: (x + 32) * width / 784, y: (y + 32) * height / 544 };
    await activate(arena, { position });
    await advanceTo(at + flight);
    await activate(arena, { position });
  }
  await advanceTo(103);
}

async function expectRelicBadge(container, name, stacks) {
  const badge = container.getByRole("listitem");
  await expect(badge).toHaveText(`${name} ×${stacks}`);
  await expect(badge).toBeInViewport({ ratio: 1 });
  expect((await badge.boundingBox()).height).toBeGreaterThanOrEqual(44);
}

test("draft one Relic and export the finished Run as a seeded Share Card", async ({ page, activate, hasTouch }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await clearStarfall(page, activate, firstRound);
  const draft = page.getByRole("dialog", { name: "Choose a Relic" });
  await expectScreenToStayOpen(page, draft);
  await expect(draft.getByRole("button")).toHaveCount(3);
  // Starfall's first draft offers Explosive Recall, Giant Blade and Frost Trail.
  const name = "Giant Blade";
  const choice = draft.getByRole("button", { name: /Giant Blade/ });
  await expect(choice).toBeInViewport({ ratio: 1 });
  expect((await choice.boundingBox()).height).toBeGreaterThanOrEqual(44);
  if (hasTouch) await choice.tap();
  else await choice.press("Enter");
  await expect(draft).toBeHidden();
  await expect(page.getByRole("status", { name: "Round", exact: true })).toHaveText("2 / 7");
  await expectRelicBadge(page.getByRole("group", { name: "Relics" }), name, 1);
  await expect(page.getByText("Move or throw to start.")).toBeVisible();

  if (hasTouch) await activate(page.getByRole("button", { name: "Dash" }));
  else await page.keyboard.press("Space");
  await page.clock.runFor(4000);
  const result = page.getByRole("dialog", { name: "Defeat" });
  await expect(result.getByText("1 / 7")).toBeVisible();
  await expectRelicBadge(result, name, 1);
  await activate(result.getByRole("button", { name: "Copy Share Card" }));
  await expect(result.getByText("Share Card copied.")).toBeVisible();
  const card = await page.evaluate(() => navigator.clipboard.readText());
  expect(card.split("\n")).toEqual([
    "Rift Blade", "Seed: starfall", "Defeat", "Rounds cleared: 1 / 7",
    "Kills: 7", "Deflections: 0", `Relics: ${name}`, page.url(),
  ]);
  const link = await result.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href");
  expect(new URL(link).searchParams.get("text")).toBe(card);
  await activate(result.getByRole("button", { name: "New Seed" }));
  await expectFreshSeed(page, "starfall");
  await expect(page.getByRole("group", { name: "Relics" })).toBeEmpty();
});

// Use Vite's modules to fix the pool in this page only. New Relics can change
// the seeded offers without taking Giant Blade out of the repeat-pick test.
// Starfall's seeded drafts offer Giant Blade after round 1 and again after round 2.
test("drafting the same Relic twice shows one stacked badge on the HUD and scorecard", async ({ page, activate }) => {
  test.slow();
  const draft = page.getByRole("dialog", { name: "Choose a Relic" });
  for (const throws of [firstRound, secondRoundWithGiantBlade]) {
    await clearStarfall(page, activate, throws);
    await activate(draft.getByRole("button", { name: /Giant Blade/ }));
  }
  await expectRelicBadge(page.getByRole("group", { name: "Relics" }), "Giant Blade", 2);
  await activate(page.getByRole("img", { name: "Rift Blade arena" }));
  await page.clock.runFor(4000);
  await expectRelicBadge(page.getByRole("dialog", { name: "Defeat" }), "Giant Blade", 2);
});

test("WASD resumes control after keyboard Replay", async ({ page, hasTouch }) => {
  test.skip(hasTouch, "Laptop controls");
  const arena = page.getByRole("img", { name: "Rift Blade arena" });
  const replay = page.getByRole("button", { name: "Replay" });
  const directions = [["w", 0, -1], ["a", -1, 0], ["s", 0, 1], ["d", 1, 0]];
  for (const [key, dx, dy] of directions) {
    await replay.press("Enter");
    await expect(page.getByText("Move or throw to start.")).toBeVisible();
    await page.clock.runFor(50);
    const before = await playerCentre(arena);
    expect(before.found).toBeGreaterThan(50);
    await page.keyboard.down(key);
    await page.clock.runFor(250);
    await page.keyboard.up(key);
    await expect(page.getByText("Shield blocks one shot.")).toBeVisible();
    const after = await playerCentre(arena);
    if (dx) {
      expect(Math.sign(after.x - before.x)).toBe(dx);
      expect(Math.abs(after.x - before.x)).toBeGreaterThan(20);
      expect(Math.abs(after.y - before.y)).toBeLessThan(10);
    } else {
      expect(Math.sign(after.y - before.y)).toBe(dy);
      expect(Math.abs(after.y - before.y)).toBeGreaterThan(20);
      expect(Math.abs(after.x - before.x)).toBeLessThan(10);
    }
  }
});

test("mouse aim alone sets the Dash direction", async ({ page, hasTouch }) => {
  test.skip(hasTouch, "Laptop controls");
  const arena = page.getByRole("img", { name: "Rift Blade arena" });
  await page.clock.runFor(50);
  const before = await playerCentre(arena);
  expect(before.found).toBeGreaterThan(50);
  const { x, y, width, height } = await arena.boundingBox();
  // Aim left on the player's row by pointer move only, never clicking to re-aim.
  await page.mouse.move(x + width * 0.2, y + height * (437 / 544));
  await page.keyboard.press("Space");
  await page.clock.runFor(300);
  const after = await playerCentre(arena);
  expect(after.x).toBeLessThan(before.x - 40);
  expect(Math.abs(after.y - before.y)).toBeLessThan(20);
});

test("a first Run fetches Take A's Adaptive Stems and every Sampled Cue after the first gesture", async ({ page, origin, activate }) => {
  const loaded = new Set();
  page.on("response", response => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith("/audio/rift-blade/") && response.ok()) loaded.add(pathname);
  });
  // beforeEach already counted one Run; a player's first Run plays Take A.
  await page.evaluate(() => localStorage.removeItem("games:rift-blade-runs"));
  await page.goto(origin + "rift-blade/?seed=starfall");
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("starfall");
  expect(loaded.size).toBe(0);
  await activate(page.getByRole("img", { name: "Rift Blade arena" }));
  const cues = ["throw", "recall", "dash", "parry", "kill", "blocked"];
  await expect.poll(() => [...loaded].sort()).toEqual([
    ...cues.map(cue => `/audio/rift-blade/cues/${cue}.mp3`),
    "/audio/rift-blade/take-a/calm.mp3",
    "/audio/rift-blade/take-a/intense.mp3",
  ].sort());
  await expect(page.getByRole("group", { name: "Run controls" }).getByRole("button", { name: "Music", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
});
