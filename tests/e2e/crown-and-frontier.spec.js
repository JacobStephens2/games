import { preview } from "vite";
import { expect, test } from "./browser.js";

let server;
let origin;

test.beforeAll(async () => {
  server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  origin = server.resolvedUrls.local[0];
});

test.afterAll(async () => server?.close());

test("Crown & Frontier desktop smoke: marquee box-select, suppressed right-click move, Q/W/E queueing, control groups, and attack-move", async ({ page, hasTouch }) => {
  test.skip(hasTouch, "Crown & Frontier targets Laptop + Mouse desktop");

  await page.goto(`${origin}crown-and-frontier/?seed=frontier-alpha`);

  await expect(page.getByRole("heading", { name: "Crown & Frontier", exact: true })).toBeVisible();
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("frontier-alpha");
  const canvas = page.getByRole("img", { name: "Crown & Frontier battlefield" });
  await expect(canvas).toBeVisible();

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
  const dragStartX = box.x + box.width * 0.22;
  const dragStartY = box.y + box.height * 0.44;
  const dragEndX = box.x + box.width * 0.40;
  const dragEndY = box.y + box.height * 0.78;
  await page.mouse.move(dragStartX, dragStartY);
  await page.mouse.down({ button: "left" });
  await page.mouse.move(dragEndX, dragEndY, { steps: 10 });
  await page.mouse.up({ button: "left" });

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

  const moveX = box.x + box.width * 0.48;
  const moveY = box.y + box.height * 0.50;
  await page.mouse.click(moveX, moveY, { button: "right" });

  expect(await page.evaluate(() => window.__contextMenuPrevented)).toBe(true);
  await expect(orderStatus).toHaveText("Move ordered for 4 units.");

  // Q/W/E production hotkeys (non-camera-jumping, preserving current army selection).
  await page.keyboard.press("KeyQ");
  await expect(page.locator('[data-queue-badge="villager"]')).toHaveText("1");
  await expect(selection).toHaveText("4 selected");

  // Construct Barracks [B] and Range-Stable [N] on their build footprints, then queue via W and E.
  await page.keyboard.press("KeyB");
  await page.keyboard.press("KeyN");
  await expect(page.locator('[data-build-status="barracks"]')).toHaveText("Standing", { timeout: 6000 });
  await expect(page.locator('[data-build-status="rangeStable"]')).toHaveText("Standing", { timeout: 6000 });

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
});

test("explicit Move mode (M) on a resource node moves selected Villagers instead of gathering", async ({ page, hasTouch }) => {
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

test("mixed selection right-clicking a node also moves its combat units", async ({ page, hasTouch }) => {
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
