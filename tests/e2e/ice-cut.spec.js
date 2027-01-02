import { expect, expectFreshSeed, expectScreenToStayOpen, test } from "./browser.js";
import { mockRunEndVote } from "./vote-api.js";
import { pondCutLine } from "../../scripts/playwright-game-input.js";

const route = "ice-cut/?seed=first+snow";

test("Ice Cut centers a square HiDPI Pond with the Seed and Run controls in view", async ({ page, origin, viewport, activate, hasTouch }) => {
  await page.goto(origin + route);
  const pond = page.getByRole("img", { name: "Frozen pond" });
  await expect(pond).toBeInViewport({ ratio: 1 });
  const { x, width, height } = await pond.boundingBox();
  expect(width).toBeCloseTo(height);
  expect(x + width / 2).toBeCloseTo(viewport.width / 2, 0);
  expect(width).toBeGreaterThan(hasTouch ? 350 : 560);
  expect(await pond.evaluate(canvas => canvas.width)).toBe(Math.round(width * await page.evaluate(() => devicePixelRatio)));
  const controls = page.getByRole("group", { name: "Run controls" });
  await expect(controls).toBeInViewport({ ratio: 1 });
  await expect(controls.getByRole("status", { name: "Seed" })).toHaveText("first snow");
  await activate(controls.getByRole("button", { name: "Mute" }));
  await expect(controls.getByRole("button", { name: "Unmute" })).toBeVisible();
  await activate(controls.getByRole("button", { name: "New Seed" }));
  await expectFreshSeed(page, "first snow");
  await activate(controls.getByRole("link", { name: "Back to Catalog" }));
  await expect(page).toHaveURL(origin);
});

async function horizontalCut(page, hasTouch) {
  const touch = hasTouch ? await page.context().newCDPSession(page) : null;
  return async (percent, cancel = false) => {
    const line = pondCutLine(await page.getByLabel("Frozen pond").boundingBox(), percent);
    const { left, halfway, right } = line;
    const y = line.y + (hasTouch ? 40 : 0);
    if (touch) {
      const send = (type, x) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: x ? [{ x, y }] : [] });
      await send("touchStart", left);
      await send("touchMove", halfway);
      if (!cancel) await send("touchMove", right);
      await send(cancel ? "touchCancel" : "touchEnd");
    } else {
      await page.mouse.move(left, y);
      await page.mouse.down();
      await page.mouse.move(cancel ? halfway : right, y, { steps: 3 });
      await page.mouse.up();
    }
  };
}

test("a canceled drag leaves the Pond intact, then mouse or thumb cuts exactly 20% and Replay resets it", async ({ page, origin, hasTouch }) => {
  await page.goto(origin + route);
  const cut = await horizontalCut(page, hasTouch);
  await cut(20, true);
  await expect(page.locator("#notice")).toContainText("canceled");
  await expect(page.locator("#cleared")).toHaveText("0%");
  await cut(20);
  await expect(page.locator("#cleared")).toHaveText("20%");
  await expect(page.locator("#notice")).toContainText("Watch its wake");
  await expect(page.locator("#score")).toHaveText(/^(79|80|81)$/);
  await expect(page.locator("#rewards .reward")).toHaveText(/^\d Golden Fish × [\d.]+%\s+\+(79|80|81)$/);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  // Chromium can drop the click from a tap after a swipe. Use Enter for Replay.
  await page.getByRole("button", { name: "Replay" }).press("Enter");
  await expect(page.locator("#rewards .reward")).toHaveCount(0);
  await expect(page.locator("#score")).toHaveText("0");
  await expect(page.locator("#cleared")).toHaveText("0%");
  await expect(page).toHaveURL(origin + route);
});

test("clear three Ponds, draft twice, share the Victory with its exact Seed and Vote on Ice Cut", async ({ page, context, origin, activate, hasTouch }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const expectRunEndVote = await mockRunEndVote(page, { title: "Ice Cut", slug: "ice-cut" });
  // Take the same opening between patrols on the mouse and touch runs.
  await page.clock.install({ time: new Date("2026-12-14T12:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-14T12:00:01Z"));
  await page.goto(origin + route);
  const cut = await horizontalCut(page, hasTouch);
  for (const number of [1, 2, 3]) {
    await expect(page.locator("#pond-number")).toHaveText(`${number} / 3`);
    await expect(page.locator("#cleared")).toHaveText("0%");
    for (const y of number === 3 ? [20, 42, 64, 80.4] : [20, 40, 61, 80.4]) {
      await cut(y);
      await page.clock.runFor(160);
    }
    await expect(page.locator("#lives")).toHaveText("3");
    if (number === 3) break;
    const draft = page.getByRole("dialog", { name: "Choose a Pond Perk" });
    await expectScreenToStayOpen(page, draft);
    await expect(draft).toBeInViewport({ ratio: 1 });
    await expect(draft.getByRole("button")).toHaveCount(3);
    const perk = number === 1 ? "Golden Lure" : "Cold Snap";
    await activate(draft.getByRole("button", { name: new RegExp(perk) }));
    await page.clock.runFor(160);
    await expect(draft).toBeHidden();
    await expect(page.locator("#active")).toContainText(perk);
    await expect(page.getByText("Muskie", { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Field guide" })).toBeInViewport({ ratio: 1 });
  }
  const result = page.getByRole("dialog", { name: "Victory" });
  await expectScreenToStayOpen(page, result);
  await expect(result).toBeInViewport({ ratio: 1 });
  const link = new URL(await result.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href"));
  expect(link.host).toBe("wa.me");
  const card = link.searchParams.get("text");
  expect(card).toContain("Ice Cut\nSeed: first snow\nVictory");
  expect(card).toContain("Ponds cleared: 3/3");
  expect(card).toContain("Muskie trapped: 1");
  expect(card).toContain(origin + route);
  await activate(result.getByRole("button", { name: "Copy Share Card" }));
  await expect(result.locator("#share").getByRole("status")).toHaveText("Share Card copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(card);
  await expectRunEndVote(activate);
  await expect(result.getByRole("group", { name: "Vote on Ice Cut" })).toBeInViewport({ ratio: 1 });
  await activate(result.getByRole("button", { name: "Replay" }));
  await expect(result).toBeHidden();
  await expect(page.locator("#active")).toBeHidden();
  await expect(page.locator("#pond-number")).toHaveText("1 / 3");
});

test("the Pond and notice stay on screen after a resize, including short landscape phones", async ({ page, origin, hasTouch }) => {
  await page.goto(origin + route);
  await page.setViewportSize(hasTouch ? { width: 568, height: 320 } : { width: 1440, height: 900 });
  async function expectPlayable() {
    const pond = page.getByLabel("Frozen pond");
    await expect(pond).toBeVisible();
    await expect(pond).toBeInViewport({ ratio: 1 });
    await expect(page.locator("#notice")).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Replay" })).toBeInViewport({ ratio: 1 });
  }
  await expectPlayable();
  await page.reload();
  await expectPlayable();
});

test("Golden Fish and broken Cracks sound after activation, then Game Over offers a new Run", async ({ page, origin, hasTouch, activate }) => {
  await page.addInitScript(() => {
    window.tones = [];
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      window.tones.push(Math.round(this.frequency.value));
      return start.apply(this, args);
    };
  });
  // This test counts synthesized Cues, so it plays the pre-ADR 0005 audio. The Sampled Cue path has its own test.
  await page.goto(`${origin}${route}&audio=classic`);
  await activate(page.getByRole("button", { name: "Replay" }));
  const cut = await horizontalCut(page, hasTouch);
  await cut(20);
  await expect.poll(() => page.evaluate(() => window.tones)).toEqual(expect.arrayContaining([1160, 988, 1319]));
  for (const lives of [2, 1, 0]) {
    await cut(43);
    await expect(page.locator("#lives")).toHaveText(String(lives));
    await expect(page.locator("canvas")).not.toHaveClass(/hit-stop/);
  }
  await expect.poll(() => page.evaluate(() => window.tones)).toContain(220);
  const result = page.getByRole("dialog", { name: "Game Over" });
  await expect(result).toBeVisible();
  await activate(result.getByRole("button", { name: "New Seed" }));
  await expectFreshSeed(page, "first snow");
  await expect(page.locator("#lives")).toHaveText("3");
});

test("the field guide explains the goal per Pond", async ({ page, origin }) => {
  await page.goto(origin + route);
  await expect(page.locator("#rules")).toContainText(/80%.*(?:each|every|per|all three).*Pond/i);
});

test("a first Run fetches Take A's Adaptive Stems and every Sampled Cue after the first gesture", async ({ page, origin }) => {
  const loaded = new Set();
  page.on("response", response => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith("/audio/ice-cut/") && response.ok()) loaded.add(pathname);
  });
  await page.goto(origin + route);
  await expect(page.getByLabel("Frozen pond")).toBeVisible();
  expect(loaded.size).toBe(0);
  await page.keyboard.press("Shift");
  await expect.poll(() => [...loaded].sort()).toEqual([
    ...["ice-scrape", "ice-shatter", "ice-snap", "pond-ambience"].map(cue => `/audio/ice-cut/cues/${cue}.mp3`),
    "/audio/ice-cut/take-a/calm.mp3",
    "/audio/ice-cut/take-a/intense.mp3",
  ].sort());
  await expect(page.getByRole("button", { name: "Music", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("the Ice Cut card launches a Remix that keeps rules across rolls and awards a star for clearing all three ponds", async ({ page, origin, activate, hasTouch }) => {
  await page.goto(origin);
  await activate(page.getByRole("link", { name: "Play remix of Ice Cut" }));
  await expect(page.locator("#lives")).toHaveText("2");
  await activate(page.getByRole("button", { name: "Remix rules" }));
  await expect(page.locator(".remix-rules")).toBeVisible();
  await expect(page.locator(".remix-rules")).toContainText("Feeding Frenzy");
  await activate(page.getByRole("button", { name: "Remix rules" }));
  await activate(page.getByRole("button", { name: "New Seed" }));
  await expect(page).toHaveURL(/seed=remix%3A[0-9a-f]{16}/);
  await expect(page.locator("#lives")).toHaveText("2");
  // Leave a full pond unit of clearance on either side of the winning threshold.
  // These lines stay clear of crossing patrols for 7–11 ticks between swipes.
  // Use Enter for controls after swipes. Chromium can deliver a tap's touch events without a click.
  await page.clock.install({ time: new Date("2026-12-14T12:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-14T12:00:01Z"));
  await page.goto(origin + "ice-cut/?seed=remix:ice538");
  await page.evaluate(() => document.fonts.ready);
  const cut = await horizontalCut(page, hasTouch);
  for (const number of [1, 2, 3]) {
    await expect(page.locator("#pond-number")).toHaveText(`${number} / 3`);
    for (const y of [20, 42, 65, 81.5]) {
      await cut(y);
      await page.clock.runFor(150);
      if (y < 80) await expect(page.locator("#cleared")).toHaveText(`${y}%`);
    }
    if (number !== 3) {
      const draft = page.getByRole("dialog", { name: "Choose a Pond Perk" });
      await draft.getByRole("button", { name: /Golden Lure/ }).press("Enter");
      await page.clock.runFor(150);
    }
  }
  const result = page.getByRole("dialog", { name: "Victory" });
  await expect(result).toContainText("Star earned");
  const share = new URL(await result.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href"));
  expect(share.searchParams.get("text")).toContain("Ice Cut · Remix · Feeding Frenzy");
  await result.getByRole("button", { name: "Replay" }).press("Enter");
  await expect(result).toBeHidden();
  await page.getByRole("link", { name: "Back to Catalog" }).press("Enter");
  await expect(page.getByRole("link", { name: "Play remix of Ice Cut" })).toContainText("★");
});
