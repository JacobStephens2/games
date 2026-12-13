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

function pondTouchY({ y, height }, percent) {
  const snowBankHeight = 42;
  const thumbOffset = 40;
  return y + snowBankHeight + (height - 2 * snowBankHeight) * percent / 100 + thumbOffset;
}

async function horizontalPondCut(page, context) {
  const bounds = await page.getByRole("img", { name: "Frozen pond" }).boundingBox();
  const touch = await context.newCDPSession(page);
  return async (percent) => {
    const y = pondTouchY(bounds, percent);
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: bounds.x + 8, y }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: bounds.x + bounds.width - 8, y }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
}

async function recordPondFrames(page, selector, label, crop, duration) {
  const canvas = page.getByRole("img", { name: "Frozen pond" });
  await canvas.evaluate((element, { selector, label, crop, duration }) => {
    const context = element.getContext("2d");
    const { width, height } = element.getBoundingClientRect();
    const [left, top, right, bottom] = crop;
    const x = Math.round((24 + (width - 48) * left) * devicePixelRatio);
    const y = Math.round((42 + (height - 84) * top) * devicePixelRatio);
    const sampleWidth = Math.round((width - 48) * (right - left) * devicePixelRatio);
    const sampleHeight = Math.round((height - 84) * (bottom - top) * devicePixelRatio);
    const signatures = new Set();
    let started;
    window.pondFrameCount = new Promise((resolve) => {
      function sample(now) {
        if (document.querySelector(selector).textContent === label) {
          started ??= now;
          const { data } = context.getImageData(x, y, sampleWidth, sampleHeight);
          let signature = 5381;
          for (const channel of data) signature = Math.imul(33, signature) ^ channel;
          signatures.add(signature);
          if (now - started >= duration) {
            resolve(signatures.size);
            return;
          }
        }
        requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    });
  }, { selector, label, crop, duration });
  return () => page.evaluate(() => window.pondFrameCount);
}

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

test("Ice Cut mobile drags cancel safely, capture ice and Golden Fish, and replay", async ({ page, context }) => {
  await page.goto(origin + "/ice-cut/?seed=first+snow");
  const pond = page.getByLabel("Frozen pond");
  await expect(pond).toBeVisible();
  const bounds = await pond.boundingBox();
  const left = bounds.x + 8;
  const middle = bounds.x + bounds.width / 2;
  const right = bounds.x + bounds.width - 8;
  const y = pondTouchY(bounds, 20);
  const touch = await context.newCDPSession(page);
  const start = (x) => touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  const move = (x) => touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
  const end = () => touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

  const hint = page.getByText("Drag from snow to snow.", { exact: true });
  await expect(hint).toBeVisible();
  await start(left);
  await expect(hint).toBeHidden();
  await move(middle);
  await expect(page.getByRole("status")).toHaveText("Keep dragging to snow.");
  await end();
  await expect(page.getByRole("status")).toHaveText("Cut canceled. Drag from snow to snow.");
  await expect(page.getByText("0%", { exact: true })).toBeVisible();
  await expect(page.getByText("3", { exact: true })).toBeVisible();

  await start(left);
  await move(middle);
  await move(right);
  await expect(page.getByRole("status")).toHaveText("Ice captured. Start another cut on snow.");
  await end();
  await expect(page.locator("#cleared")).toHaveText(/^[1-9]\d*%$/);
  await expect(page.locator("#score")).toHaveText(/^[1-9]\d*$/);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  await page.getByRole("button", { name: "Replay Seed", exact: true }).tap();
  await expect(page.getByRole("status")).toHaveText("Clear 80% to advance.");
  await expect(page.getByText("0%", { exact: true })).toBeVisible();
  await expect(page.getByText("3", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/seed=first\+snow/);
});

test("Ice Cut commits when the first sample on snow is the pointerup", async ({ page, context }) => {
  await page.goto(origin + "/ice-cut/?seed=first+snow");
  const { x, y: top, width, height } = await page.locator("canvas").boundingBox();
  const y = top + height * 0.28;
  const session = await context.newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x + width / 2, y: top + 16 }] });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.send("Input.dispatchMouseEvent", { type: "mousePressed", x: x + 8, y, button: "left", buttons: 1, clickCount: 1 });
  await session.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + width / 2, y, button: "none", buttons: 1 });
  await expect(page.locator("#notice")).toHaveText("Keep dragging to snow.");
  await session.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x + width - 8, y, button: "left", buttons: 0, clickCount: 1 });
  await expect(page.locator("#cleared")).toHaveText(/^[1-9]\d*%$/);
  await expect(page.locator("#lives")).toHaveText("3");
});

test("Ice Cut keeps the touch cursor visible on the top snow bank", async ({ page, context }) => {
  await page.addInitScript(() => {
    const arc = CanvasRenderingContext2D.prototype.arc;
    CanvasRenderingContext2D.prototype.arc = function (x, y, radius, ...args) {
      if (radius === 6) window.cursorY = y;
      return arc.call(this, x, y, radius, ...args);
    };
  });
  await page.goto(origin + "/ice-cut/?seed=first+snow");
  const { x, y, width } = await page.locator("canvas").boundingBox();
  const touch = await context.newCDPSession(page);
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart", touchPoints: [{ x: x + width / 2, y: y + 16 }],
  });
  await page.waitForFunction(() => typeof window.cursorY === "number");
  expect(await page.evaluate(() => window.cursorY)).toBeGreaterThanOrEqual(0);
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
});

test("Ice Cut keeps the pond, status and replay in view on a short landscape phone", async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto(origin + "/ice-cut/?seed=first+snow");

  await expect(page.getByRole("img", { name: "Frozen pond" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("status")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Replay Seed", exact: true })).toBeInViewport({ ratio: 1 });
});

test("Ice Cut mobile result shares the exact seed and lets players replay or switch it", async ({ page, context }) => {
  const seedUrl = origin + "/ice-cut/?seed=first+snow%2B%E2%9D%84";
  await context.route("https://api.whatsapp.com/**", (route) => route.fulfill({ body: "WhatsApp test destination" }));
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", {
    value: { async writeText(text) {
      if (window.rejectCopy) throw new DOMException("Denied", "NotAllowedError");
      window.copiedResult = text;
    } },
  }));
  await page.goto(seedUrl);
  const pond = page.getByRole("img", { name: "Frozen pond" });
  const hint = page.getByText("Drag from snow to snow.", { exact: true });
  const mute = page.getByRole("button", { name: "Mute", exact: true });
  await expect(hint).toBeVisible();
  await expect(mute).toBeVisible();
  await mute.tap();
  await expect(hint).toBeHidden();
  await page.getByRole("button", { name: "Unmute", exact: true }).tap();
  await expect(mute).toBeVisible();

  const cut = await horizontalPondCut(page, context);
  await cut(23);
  await expect(page.getByText("1 Golden Fish × 23%", { exact: false })).toBeVisible();
  for (const remaining of [2, 1, 0]) {
    await cut(34);
    await expect(page.locator("#lives")).toHaveText(String(remaining));
    if (remaining) await expect(pond).not.toHaveClass(/hit-stop/);
  }
  await expect(page.getByRole("heading", { name: "Game Over" })).toBeFocused();
  const result = page.getByRole("region", { name: "Game Over" });
  await expect(result.getByRole("status")).toHaveCount(1);
  await expect(result).toContainText("Total score");
  await expect(result).toContainText("Biggest single slice");
  const [destination] = await Promise.all([
    context.waitForEvent("page"),
    result.getByRole("link", { name: "Share on WhatsApp" }).tap(),
  ]);
  await expect(destination.getByText("WhatsApp test destination")).toBeVisible();
  const share = new URL(destination.url());
  expect(share.origin + share.pathname).toBe("https://api.whatsapp.com/send");
  const card = [
    "Ice Cut", "Seed: first snow+❄", "Score: 23", "Ponds cleared: 0/3",
    "Biggest slice: 23%", "Golden Fish caught: 1", "Pike trapped: 0", seedUrl,
  ].join("\n");
  expect(share.searchParams.get("text")).toBe(card);
  await destination.close();

  const copy = result.getByRole("button", { name: "Copy result" });
  const fallback = result.getByRole("textbox", { name: "Result text" });
  await expect(fallback).toBeHidden();
  await copy.tap();
  await expect(result.getByRole("status")).toHaveText("Result copied for WhatsApp.");
  expect(await page.evaluate(() => window.copiedResult)).toBe(card);
  await page.evaluate(() => { window.rejectCopy = true; });
  await copy.tap();
  await expect(fallback).toBeFocused();
  await expect(fallback).toHaveValue(card);
  expect(await fallback.evaluate((field) => [field.selectionStart, field.selectionEnd])).toEqual([0, card.length]);

  await page.getByRole("button", { name: "Replay Seed", exact: true }).tap();
  await expect(result).toBeHidden();
  await expect(page.locator("#lives")).toHaveText("3");
  await expect(page).toHaveURL(seedUrl);
  await page.getByRole("button", { name: "New Seed", exact: true }).tap();
  await expect(page).toHaveURL(/\?seed=[0-9a-f]{16}$/);
});

test("Ice Cut lets a Golden Fish reward finish floating after an empty cut", async ({ page, context }) => {
  await page.goto(origin + "/ice-cut/?seed=first+snow");
  const cut = await horizontalPondCut(page, context);
  await cut(20);
  const popup = page.getByText("4 Golden Fish × 20%", { exact: false });
  await expect(popup).toBeVisible();
  await popup.evaluate((node) => {
    const animation = node.getAnimations()[0];
    animation.pause();
    animation.currentTime = 300;
  });
  await cut(25);
  await expect(page.locator("#cleared")).toHaveText("25%");
  await expect(popup).toBeVisible();
});

test("Ice Cut draws a shatter when a Pike is trapped", async ({ page, context }) => {
  await page.goto(origin + "/ice-cut/?seed=first+snow");
  const cut = await horizontalPondCut(page, context);
  await cut(20);
  await cut(40);
  const frames = await recordPondFrames(page, "#cleared", "61%", [0, 0.4, 1, 0.605], 350);
  await cut(61);
  await expect(page.getByText("1 Pike trapped", { exact: false })).toBeVisible();
  expect(await frames()).toBeGreaterThan(1);
});

test("Ice Cut draws a shatter while advancing to the next pond", async ({ page, context }) => {
  await page.goto(origin + "/ice-cut/?seed=first+snow");
  const cut = await horizontalPondCut(page, context);
  for (const percent of [20, 40, 61]) await cut(percent);
  // Sample the departing ice away from both the Pike splash and Pond 2's fish.
  const frames = await recordPondFrames(page, "#pond-number", "2 / 3", [0, 0.79, 0.3, 0.81], 350);
  await cut(80.4);
  await expect(page.locator("#pond-number")).toHaveText("2 / 3");
  expect(await frames()).toBeGreaterThan(1);
});

test("Ice Cut shimmers the first pond's Golden Fish", async ({ page }) => {
  await page.goto(origin + "/ice-cut/?seed=first+snow");
  const frames = await recordPondFrames(page, "#pond-number", "1 / 3", [0.12, 0.116, 0.25, 0.19], 1200);
  expect(await frames()).toBeGreaterThan(1);
});

test("Ice Cut scrapes during an activated drag and drops a scrape when the first touch cancels", async ({ page, context }) => {
  await page.addInitScript(() => {
    window.oscillatorStarts = [];
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      window.oscillatorStarts.push(this.type);
      return start.apply(this, args);
    };
  });
  await page.goto(origin + "/ice-cut/?seed=first+snow");
  const touch = await context.newCDPSession(page);
  // Reading through CDP keeps Playwright from granting activation while inspecting the page.
  const read = async (expression) => (await touch.send("Runtime.evaluate", {
    expression, returnByValue: true, userGesture: false, awaitPromise: true,
  })).result.value;
  const bounds = await read("document.querySelector('canvas').getBoundingClientRect().toJSON()");
  const { x, width } = bounds;
  const y = pondTouchY(bounds, 20);
  const startCut = async () => {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x + 8, y }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + width / 2, y }] });
  };
  const release = () => touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

  expect(await read("navigator.userActivation.isActive")).toBe(false);
  await startCut();
  expect(await read("[document.querySelector('#notice').textContent, navigator.userActivation.isActive, window.oscillatorStarts]")).toEqual([
    "Keep dragging to snow.", false, [],
  ]);
  await release();
  expect(await read("new Promise(resolve => setTimeout(() => resolve([document.querySelector('#notice').textContent, window.oscillatorStarts]), 100))")).toEqual([
    "Cut canceled. Drag from snow to snow.", [],
  ]);

  await startCut();
  expect(await read("window.oscillatorStarts")).toEqual(["sawtooth"]);
  await release();
});

test("Ice Cut advances through three ponds on mobile and opens the Victory result", async ({ page, context }) => {
  await page.goto(origin + "/ice-cut/?seed=first+snow");
  const cut = await horizontalPondCut(page, context);
  for (const [number, cuts] of [[1, [20, 40, 61, 80.4]], [2, [20, 40, 61, 80.4]], [3, [20, 41, 63, 80.4]]]) {
    await expect(page.locator("#pond-number")).toHaveText(`${number} / 3`);
    await expect(page.locator("#cleared")).toHaveText("0%");
    for (const percent of cuts) await cut(percent);
    await expect(page.locator("#lives")).toHaveText("3");
  }
  const result = page.getByRole("region", { name: "Victory" });
  await expect(result).toBeInViewport({ ratio: 1 });
  await expect(result.getByText("3/3", { exact: true })).toBeVisible();
  await expect(result.getByText("8", { exact: true })).toBeVisible();
  await expect(result.getByRole("link", { name: "Share on WhatsApp" })).toBeInViewport({ ratio: 1 });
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
  await page.goto(origin + "/?mode=practice&seed=first+snow%2B%E2%9D%84#game");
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
