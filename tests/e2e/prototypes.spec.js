import { expect, test as base } from "@playwright/test";
import { servePrototypes } from "./serve-prototypes.js";

const test = base.extend({
  browserErrors: [async ({ page }, use) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("requestfailed", (request) => errors.push(`${request.url()}: ${request.failure().errorText}`));
    page.on("response", (response) => {
      if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
    });
    await use();
    expect(errors).toEqual([]);
  }, { auto: true }],
});

let server;
let origin;

test.beforeAll(async () => {
  server = await servePrototypes();
  origin = `http://127.0.0.1:${server.address().port}`;
});

test.afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

test("mobile landing fits the viewport and every game link opens cleanly", async ({ page }) => {
  const landing = await page.goto(origin);
  expect(landing.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Game prototypes" })).toBeVisible();
  expect(await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
    touch: navigator.maxTouchPoints > 0,
  }))).toEqual({ viewport: 390, content: 390, touch: true });

  for (const [title, path, hook] of [
    ["Sunset Claim", "/sunset-claim/", "Explore and fortify before dark."],
    ["Supply Line", "/supply-line/", "Capture flags and storm the keep."],
    ["Ice Cut", "/ice-cut/", "Slice the frozen pond to catch fish."],
  ]) {
    const game = page.getByRole("link", { name: title, exact: true });
    await expect(game).toHaveAttribute("href", path);
    await expect(game).toHaveAccessibleDescription(hook);
    await expect(game.getByText(hook)).toBeVisible();
    await game.tap();
    await expect(page).toHaveURL(origin + path);
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await page.getByRole("link", { name: "All prototypes" }).tap();
    await expect(page).toHaveURL(origin + "/");
  }
});

test("game route without a trailing slash redirects and preserves the seed", async ({ request }) => {
  const response = await request.get(origin + "/ice-cut?seed=first+snow", { maxRedirects: 0 });
  expect(response.status()).toBe(301);
  expect(response.headers().location).toBe("/ice-cut/?seed=first+snow");
});

test("Supply Line is playable with four thumb controls and no scrolling", async ({ page }) => {
  await page.clock.install();
  await page.goto(origin + "/supply-line/?seed=advance");
  const keep = page.getByRole("group", { name: "Enemy Keep" });
  const base = page.getByRole("group", { name: "Player Base" });
  const flags = page.getByRole("group", { name: /Milepost Flag/ });
  const mill = page.getByRole("button", { name: /^Mill / });
  const skirmisher = page.getByRole("button", { name: /^Skirmisher / });
  const vanguard = page.getByRole("button", { name: /^Vanguard / });
  const fortify = page.getByRole("button", { name: /^Fortify / });

  await expect(keep).toBeInViewport({ ratio: 1 });
  await expect(base).toBeInViewport({ ratio: 1 });
  await expect(flags).toHaveCount(3);
  const flagRows = [];
  for (const flag of await flags.all()) {
    await expect(flag).toBeInViewport({ ratio: 1 });
    await expect(flag).toContainText("Neutral");
    flagRows.push((await flag.boundingBox()).y);
  }
  const keepBounds = await keep.boundingBox();
  const baseBounds = await base.boundingBox();
  expect(keepBounds.y).toBeLessThan(Math.min(...flagRows));
  expect(baseBounds.y).toBeGreaterThan(Math.max(...flagRows));
  for (const button of [mill, skirmisher, vanguard, fortify]) {
    await expect(button).toBeInViewport({ ratio: 1 });
    const bounds = await button.boundingBox();
    expect(bounds.width).toBeGreaterThanOrEqual(64);
    expect(bounds.height).toBeGreaterThanOrEqual(64);
    expect(bounds.y).toBeGreaterThan(baseBounds.y + baseBounds.height);
  }
  expect(await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.scrollHeight,
  ])).toEqual([390, 844]);

  await mill.tap();
  await expect(page.getByText("+5.5/sec")).toBeVisible();
  await expect(mill).toHaveAccessibleName("Mill 60 Supply");
  await skirmisher.tap();
  const unit = page.getByRole("img", { name: "Player Skirmisher" });
  await expect(unit).toBeVisible();
  const startY = (await unit.boundingBox()).y;
  await expect(vanguard).toBeDisabled();
  await page.clock.runFor(3_000);
  await expect.poll(async () => (await unit.boundingBox()).y).toBeLessThan(startY - 20);
  await expect(flags.filter({ hasText: "Milepost Flag 1" })).toContainText("Player held");
  await fortify.tap();
  await expect(flags.filter({ hasText: "Milepost Flag 1" }).getByText("Barricade")).toBeVisible();
  await page.clock.runFor(8_000);
  await vanguard.tap();
  await expect(page.getByRole("img", { name: "Player Vanguard" })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("Supply Line shows all four Skirmishers when they converge on a flag", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: new Date("2026-12-13T15:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-13T15:00:01Z"));
  await page.goto(origin + "/supply-line/?seed=advance");
  await page.clock.runFor(3_500);
  const button = await page.getByRole("button", { name: /^Skirmisher / }).boundingBox();
  for (let recruit = 0; recruit < 4; recruit += 1) {
    await page.touchscreen.tap(button.x + button.width / 2, button.y + button.height / 2);
    await page.clock.runFor(100);
  }
  await page.clock.runFor(1_700);

  const markers = page.getByRole("img", { name: "Player Skirmisher" });
  await expect(markers).toHaveCount(4);
  const distinctMarkers = await markers.evaluateAll((units) => units.filter((unit) => {
    const { x, y, width, height } = unit.getBoundingClientRect();
    return document.elementFromPoint(x + width / 2, y + height / 2) === unit;
  }).length);
  expect(distinctMarkers).toBe(4);
});

test("Supply Line dismisses its hint and shares the exact mobile result for a seed", async ({ page, context }) => {
  await page.clock.install({ time: new Date("2026-12-13T15:00:00Z") });
  await page.goto(origin + "/supply-line/?seed=first+snow%2B%E2%9D%84");
  const hint = page.getByText("Send Skirmishers to capture flags.");
  await expect(hint).toBeVisible();
  await page.getByRole("button", { name: "Mute", exact: true }).tap();
  await expect(hint).toBeHidden();
  await expect(page.getByRole("button", { name: "Unmute", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Unmute", exact: true }).tap();
  await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeVisible();

  await page.clock.runFor(45_000);
  await expect(page.getByRole("heading", { name: "Defeat" })).toBeFocused();
  for (const label of ["Elapsed time", "Peak Supply/sec", "Flags held", "Total score"]) {
    await expect(page.getByText(label, { exact: true })).toBeVisible();
  }

  await context.route("https://wa.me/**", (route) => route.fulfill({ body: "WhatsApp handoff" }));
  const popupPromise = page.waitForEvent("popup");
  await page.getByRole("link", { name: "Share on WhatsApp" }).tap();
  const popup = await popupPromise;
  await expect(popup.getByText("WhatsApp handoff")).toBeVisible();
  const message = new URL(popup.url()).searchParams.get("text");
  expect(message.split("\n")).toEqual([
    "Supply Line — Defeat",
    "Seed: first snow+❄",
    expect.stringMatching(/^Elapsed time: \d+\.\d s$/),
    "Peak Supply/sec: 3",
    "Flags held: 0",
    "Total score: 120",
    origin + "/supply-line/?seed=first+snow%2B%E2%9D%84",
  ]);
  await popup.close();

  await page.getByRole("button", { name: "Replay Seed", exact: true }).tap();
  await expect(page.getByRole("heading", { name: "Defeat" })).toBeHidden();
  await expect(page.locator("#seed")).toHaveText("first snow+❄");
  await page.clock.runFor(45_000);
  await expect(page.getByRole("heading", { name: "Defeat" })).toBeVisible();
  await page.getByRole("group", { name: "Run result" }).getByRole("button", { name: "New Seed" }).tap();
  const freshSeed = new URL(page.url()).searchParams.get("seed");
  expect(freshSeed).toMatch(/^[0-9a-f]{16}$/);
  await expect(page.locator("#seed")).toHaveText(freshSeed);
  await page.getByRole("button", { name: "Daily Seed" }).tap();
  const localDate = await page.evaluate(() => new Intl.DateTimeFormat("en-CA").format(new Date()));
  await expect(page.locator("#seed")).toHaveText(localDate);
  expect(new URL(page.url()).searchParams.has("seed")).toBe(false);
});

test("Supply Line shows combined health for grouped units", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-13T15:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-13T15:00:01Z"));
  await page.goto(origin + "/supply-line/?seed=forts");

  const buy = (name) => page.getByRole("button", { name }).evaluate((button) => button.click());
  await buy(/^Mill /);
  await page.clock.runFor(19_300);
  for (let recruit = 0; recruit < 4; recruit += 1) await buy(/^Skirmisher /);
  await buy(/^Vanguard /);

  const stack = page.getByRole("img", { name: "2 Player units", exact: true });
  await expect(stack).toBeVisible();
  await expect(stack).toHaveAccessibleDescription("142 of 142 combined HP");
});

test("a captured Milepost Flag completes its visible ring without rewinding", async ({ page }) => {
  await page.goto(origin + "/supply-line/?seed=advance");
  const flag = page.getByRole("group", { name: "Milepost Flag 1" });
  const progress = flag.evaluate((marker) => new Promise((resolve) => {
    const ring = marker.querySelector(".capture-ring");
    const angles = [];
    const start = performance.now();
    function sample() {
      const style = getComputedStyle(ring);
      if (marker.dataset.owner === "player" && Number(style.opacity) > 0.15) {
        angles.push(parseFloat(style.getPropertyValue("--capture-angle")));
      }
      if (performance.now() - start < 4_000) requestAnimationFrame(sample);
      else resolve(angles);
    }
    requestAnimationFrame(sample);
  }));
  await page.getByRole("button", { name: /^Skirmisher / }).tap();

  const angles = await progress;
  await expect(flag).toContainText("Player held");
  expect(angles.length).toBeGreaterThan(1);
  expect(angles).toEqual(angles.toSorted((left, right) => left - right));
  await expect(flag.locator(".capture-ring")).toHaveCSS("--capture-angle", "360deg");
});

test("dragging on a canvas completes without scrolling the mobile page", async ({ page, context }) => {
  await page.goto(origin);
  await expect(page.locator("body")).toHaveCSS("min-height", "844px");
  await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-label", "Play surface");
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    document.querySelector("main").prepend(canvas, status);
    document.body.style.paddingBottom = "100vh";
    canvas.addEventListener("pointerup", () => { status.textContent = "Drag complete"; });
  });

  const surface = page.getByLabel("Play surface");
  await expect(surface).toHaveCSS("user-select", "none");
  const bounds = await surface.boundingBox();
  const x = bounds.x + 60;
  const y = bounds.y + 115;
  const session = await context.newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (const distance of [20, 50, 80]) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove", touchPoints: [{ x, y: y - distance }],
    });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.getByRole("status")).toHaveText("Drag complete");
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("a seeded link starts a run and offers Replay Same Seed and New Seed", async ({ page }) => {
  await page.goto(origin + "/ice-cut/?mode=practice&seed=first+snow%2B%E2%9D%84#game");
  await page.evaluate(async () => {
    const { mountSeedControls } = await import("/shared/seed-controls.js");
    const container = document.createElement("div");
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    document.querySelector("main").append(container, status);
    let runs = 0;
    mountSeedControls(container, (seed) => {
      runs += 1;
      status.textContent = `Run ${runs}: ${seed}`;
    });
  });

  const status = page.getByRole("status");
  const replay = page.getByRole("button", { name: "Replay Same Seed" });
  const random = page.getByRole("button", { name: "New Seed" });
  await expect(status).toHaveText("Run 1: first snow+❄");
  await replay.tap();
  await expect(status).toHaveText("Run 2: first snow+❄");
  await random.tap();
  const url = new URL(page.url());
  const freshSeed = url.searchParams.get("seed");
  expect(freshSeed).toBeTruthy();
  expect(freshSeed).not.toBe("first snow+❄");
  expect(url.searchParams.get("mode")).toBe("practice");
  expect(url.hash).toBe("#game");
  await expect(status).toHaveText(`Run 3: ${freshSeed}`);
  await replay.tap();
  await expect(status).toHaveText(`Run 4: ${freshSeed}`);
});

test("audio plays on the first tap and remembers a muted choice", async ({ page }) => {
  const showAudioFixture = () => page.evaluate(async () => {
    const { mountAudio } = await import("/shared/audio.js");
    const audio = mountAudio();
    const play = document.createElement("button");
    play.textContent = "Play tone";
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    const empty = document.createElement("button");
    empty.textContent = "Play empty sequence";
    document.querySelector("main").append(play, empty, status);
    play.addEventListener("pointerdown", async () => {
      status.textContent = await audio.playTone(440) ? "Tone played" : "Silent";
    });
    empty.addEventListener("click", async () => {
      status.textContent = await audio.playNotes([]) ? "Tone played" : "Silent";
    });
    status.textContent = await audio.playTone(440) ? "Tone played" : "Silent";
  });

  await page.goto(origin);
  await showAudioFixture();
  await expect(page.getByRole("status")).toHaveText("Silent");
  const play = page.getByRole("button", { name: "Play tone" });
  await play.tap();
  await expect(page.getByRole("status")).toHaveText("Tone played");
  await page.getByRole("button", { name: "Play empty sequence" }).tap();
  await expect(page.getByRole("status")).toHaveText("Silent");
  await page.getByRole("button", { name: "Mute", exact: true }).tap();

  await page.reload();
  await showAudioFixture();
  const unmute = page.getByRole("button", { name: "Unmute", exact: true });
  await expect(unmute).toBeVisible();
  await play.tap();
  await expect(page.getByRole("status")).toHaveText("Silent");
  await unmute.tap();
  await play.tap();
  await expect(page.getByRole("status")).toHaveText("Tone played");
});

test("sharing shows a copy confirmation or a selectable result when clipboard access fails", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  await page.goto(origin);
  await page.evaluate(async () => {
    const { copyWhatsAppResult, formatWhatsAppResult } = await import("/shared/share.js");
    const button = document.createElement("button");
    button.textContent = "Copy result";
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    const fallback = document.createElement("textarea");
    fallback.setAttribute("aria-label", "Result text");
    fallback.hidden = true;
    document.querySelector("main").append(button, status, fallback);

    const result = formatWhatsAppResult({
      title: "Ice Cut",
      seed: "test-day",
      scores: ["Score: 42"],
      url: location.origin + "/ice-cut/",
    });
    button.addEventListener("click", () => copyWhatsAppResult(result, { status, fallback }));
  });

  const result = `Ice Cut\nSeed: test-day\nScore: 42\n${origin}/ice-cut/?seed=test-day`;
  const copy = page.getByRole("button", { name: "Copy result" });
  await copy.tap();
  await expect(page.getByRole("status")).toHaveText("Result copied for WhatsApp.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(result);

  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new DOMException("Denied", "NotAllowedError")) },
    });
  });
  await copy.tap();
  await expect(page.getByRole("status")).toHaveText("Copy the selected result to share on WhatsApp.");
  const fallback = page.getByRole("textbox", { name: "Result text" });
  await expect(fallback).toBeFocused();
  await expect(fallback).toHaveValue(result);
  expect(await fallback.evaluate((field) => [field.selectionStart, field.selectionEnd])).toEqual([0, result.length]);
});
