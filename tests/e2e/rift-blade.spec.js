import { preview } from "vite";
import { expect, test } from "./browser.js";

let server;
test.beforeAll(async () => {
  server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
});
test.afterAll(async () => server?.close());

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-01-01T00:00:01Z"));
  await page.goto(server.resolvedUrls.local[0] + "rift-blade/?seed=starfall");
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
  await expect(page.getByText("One hit is lethal.")).toBeVisible();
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
  if (hasTouch) await page.getByRole("button", { name: "Recall" }).tap();
  else await throwBlade();
  await page.clock.runFor(50);
  await expect(blade).toHaveText("Returning");
  await page.clock.runFor(400);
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
  await page.clock.runFor(4000);
  const result = page.getByRole("dialog", { name: "Defeat" });
  await expect(result).toBeVisible();
  const back = await result.getByRole("link", { name: "Back to Catalog" }).boundingBox();
  expect(back.height).toBeGreaterThanOrEqual(44);
  await activate(result.getByRole("button", { name: "Replay" }));
  await expect(result).toBeHidden();
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("starfall");
  await expect(page.getByRole("status", { name: "Rivals" })).toHaveText("3");
  await expect(page.getByText("Move or throw to start.")).toBeVisible();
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
    await expect(page.getByText("One hit is lethal.")).toBeVisible();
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
