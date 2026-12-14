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
    ["Order Ledger", "/order-ledger/", "Build your Valley before the Harvest."],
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

test("Order Ledger plays four shared Orders and an early Harvest at 390×844", async ({ page }) => {
  await page.goto(origin + "/order-ledger/?seed=ledger-demo");
  const valley = page.getByRole("group", { name: "Valley" });
  const hand = page.getByRole("group", { name: "Draft Hand" });
  const orders = page.getByTestId("orders");

  await expect(valley.getByRole("button")).toHaveCount(25);
  await expect(hand.getByRole("button")).toHaveCount(3);
  await expect(hand).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect(orders).toHaveText("4 / 4");

  const hill = valley.getByRole("button", { name: /, Hill$/ }).first();
  const river = valley.getByRole("button", { name: /, River$/ }).first();
  await hand.getByRole("button", { name: "Quarry" }).tap();
  await river.tap();
  await expect(orders).toHaveText("4 / 4");
  await hand.getByRole("button", { name: "Quarry" }).tap();
  await hill.tap();
  await expect(orders).toHaveText("3 / 4");
  await valley.getByRole("button", { name: /Quarry, Tier 1/ }).tap();
  await page.getByRole("button", { name: "Tend" }).tap();
  await expect(valley.getByRole("button", { name: /Quarry, Tier 2/ })).toBeVisible();
  await expect(orders).toHaveText("2 / 4");

  await valley.getByRole("button", { name: /, Brambles$/ }).first().tap();
  await page.getByRole("button", { name: "Clear" }).tap();
  await expect(orders).toHaveText("1 / 4");
  await page.getByRole("button", { name: "Redraw" }).tap();
  await expect(orders).toHaveText("0 / 4");
  await expect(page.getByRole("heading", { name: "Quota met" })).toBeVisible();
  await expect(page.getByText("36 / 30 Harvest")).toBeVisible();

  const charterDraft = page.getByRole("group", { name: "Choose a Charter" });
  await expect(charterDraft.getByRole("button")).toHaveCount(3);
  await charterDraft.getByRole("button").filter({ hasNotText: /Stonemasons|Deep Roots/ }).first().tap();
  await expect(orders).toHaveText("4 / 4");
  await page.getByRole("button", { name: "Harvest now" }).tap();
  await expect(page.getByRole("heading", { name: "Quota missed" })).toBeFocused();
  await expect(page.getByText("26 / 40 Harvest")).toBeVisible();

  await page.getByRole("button", { name: "Replay Same Seed" }).tap();
  await expect(orders).toHaveText("4 / 4");
  await expect(hand.getByRole("button", { name: "Quarry" })).toBeVisible();
  await expect(valley.getByRole("button", { name: /Tier/ })).toHaveCount(0);
});

test("Order Ledger dismisses its hint, mutes, and shares the exact active seed on mobile", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const seededUrl = origin + "/order-ledger/?seed=first%20snow%2B%E2%9D%84";
  await page.goto(seededUrl);
  const hint = page.getByText("Tap a Holding, then a Meadow or Hill to build.");
  await expect(hint).toBeVisible();
  await expect(page.getByText("Next Summer")).toBeVisible();
  await page.getByRole("button", { name: "Mute", exact: true }).tap();
  await expect(hint).toBeHidden();
  await expect(page.getByRole("button", { name: "Unmute" })).toBeVisible();

  const harvest = page.getByRole("button", { name: "Harvest now" });
  const share = page.getByRole("button", { name: "Share on WhatsApp" });
  await harvest.tap();
  await expect(page.getByRole("heading", { name: "Quota missed" })).toBeFocused();
  await expect(page.getByText("Cumulative Harvest", { exact: true })).toBeVisible();
  await expect(page.locator('#share-status[role="status"]')).not.toHaveCSS("display", "none");
  await share.tap();
  await expect(page.getByText("Result copied for WhatsApp.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `Order Ledger\nSeed: first snow+❄\nCumulative Harvest: 0\nSeason reached: 1 (Year 1 Spring)\n${seededUrl}`,
  );

  await page.getByRole("button", { name: "Replay Same Seed" }).tap();
  await expect(page).toHaveURL(seededUrl);
  await expect(page.getByRole("button", { name: "Unmute" })).toBeVisible();
  await page.getByRole("button", { name: "New Seed" }).tap();
  const newSeed = new URL(page.url()).searchParams.get("seed");
  expect(newSeed).toMatch(/^[a-f0-9]{16}$/);
  await page.getByRole("button", { name: "Unmute" }).tap();
  await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
  await harvest.tap();
  await share.tap();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`\n${page.url()}`);
});

async function recordHarvestNotes(page) {
  await page.addInitScript(() => {
    window.harvestNotes = [];
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      window.harvestNotes.push({ pitch: this.frequency.value, voice: this.type });
      return start.apply(this, args);
    };
  });
}

test("Order Ledger's Harvest Cascade plays rising plucks and respects Mute", async ({ page }) => {
  await recordHarvestNotes(page);
  await page.goto(origin + "/order-ledger/?seed=mill-tier-0");
  const harvestPair = async () => {
    await page.getByRole("button", { name: "Farm", exact: true }).tap();
    await page.getByRole("button", { name: /^Plot C1, Meadow/ }).tap();
    await page.getByRole("button", { name: "Mill", exact: true }).tap();
    await page.getByRole("button", { name: /^Plot D1, Hill/ }).tap();
    await page.getByRole("button", { name: "Harvest now" }).tap();
    await expect(page.getByRole("heading", { name: "Harvest Cascade" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Quota missed" })).toBeFocused();
  };
  await harvestPair();
  await page.getByText("Harvest breakdown", { exact: true }).tap();
  await expect(page.getByText("Mill · Plot D1 · Tier 1")).toHaveText(/×1\.5/);
  const notes = await page.evaluate(() => window.harvestNotes);
  expect(notes.map(({ voice }) => voice)).toEqual(["triangle", "triangle"]);
  expect(notes[1].pitch).toBeGreaterThan(notes[0].pitch);

  await page.getByRole("button", { name: "Replay Same Seed" }).tap();
  await page.getByRole("button", { name: "Mute", exact: true }).tap();
  await harvestPair();
  expect(await page.evaluate(() => window.harvestNotes)).toEqual(notes);
});

test("Cleared Brambles play a rising pluck and pop on each Plot during the Harvest Cascade", async ({ page }) => {
  await recordHarvestNotes(page);
  await page.addInitScript(() => {
    window.harvestPops = [];
    const observePops = (changes) => {
      for (const change of changes) {
        for (const node of change.addedNodes) {
          if (node instanceof HTMLElement && node.matches(".harvest-pop")) {
            window.harvestPops.push({ plot: change.target.getAttribute("aria-label"), value: node.textContent });
          }
        }
      }
    };
    new MutationObserver(observePops).observe(document, { childList: true, subtree: true });
  });
  await page.goto(origin + "/order-ledger/?seed=ledger-demo");
  for (let order = 0; order < 3; order += 1) {
    await page.getByRole("button", { name: /, Brambles$/ }).first().tap();
    await page.getByRole("button", { name: "Clear", exact: true }).tap();
  }
  await page.getByRole("button", { name: "Harvest now" }).tap();
  await expect(page.getByRole("heading", { name: "Quota met", exact: true })).toBeFocused();
  expect(await page.evaluate(() => window.harvestPops)).toEqual([
    { plot: "Plot B1, Meadow", value: "+10 Clear" },
    { plot: "Plot C2, Meadow", value: "+10 Clear" },
    { plot: "Plot B5, Meadow", value: "+10 Clear" },
  ]);
  const notes = await page.evaluate(() => window.harvestNotes);
  expect(notes).toHaveLength(3);
  expect(notes[1].pitch).toBeGreaterThan(notes[0].pitch);
  expect(notes[2].pitch).toBeGreaterThan(notes[1].pitch);
});

test("Order Ledger previews Winter warmth and shows the effective Spring rule after Early Rains", async ({ page }) => {
  await page.goto(origin + "/order-ledger/?seed=ledger-demo");
  await page.getByRole("button", { name: "Quarry", exact: true }).tap();
  await page.getByRole("button", { name: "Plot B2, Hill", exact: true }).tap();
  for (const tier of [1, 2]) {
    await page.getByRole("button", { name: new RegExp(`Quarry, Tier ${tier}`) }).tap();
    await page.getByRole("button", { name: "Tend", exact: true }).tap();
  }
  const harvest = page.getByRole("button", { name: "Harvest now" });
  const charterDraft = page.getByRole("group", { name: "Choose a Charter" });
  await harvest.tap();
  await charterDraft.getByRole("button", { name: /^Land Grant/ }).tap();
  await page.getByRole("button", { name: /, Brambles$/ }).first().tap();
  await page.getByRole("button", { name: "Clear", exact: true }).tap();
  await harvest.tap();
  await charterDraft.getByRole("button", { name: /^Early Rains/ }).tap();
  await expect(page.getByText("Next Winter", { exact: true })).toBeVisible();
  await expect(page.locator("#next-rule")).toHaveText(/dormant.*adjacent Hearth.*Mill for Farms/i);

  await harvest.tap();
  await charterDraft.getByRole("button").first().tap();
  await expect(page.getByText("Next Spring", { exact: true })).toBeVisible();
  await expect(page.locator("#next-rule")).toHaveText("Farms & Orchards +100%.");
  expect(await page.locator("#season-rule").evaluate((rule) => rule.getClientRects().length)).toBe(1);

  for (let order = 0; order < 2; order += 1) {
    await page.getByRole("button", { name: /, Brambles$/ }).first().tap();
    await page.getByRole("button", { name: "Clear", exact: true }).tap();
  }
  await harvest.tap();
  await charterDraft.getByRole("button").first().tap();
  await expect(page.locator("#season")).toHaveText("Spring");
  await expect(page.locator("#season-rule")).toHaveText("Farms & Orchards +100%.");
});

test("Order Ledger awards Victory before offering a Charter for the Endless Season", async ({ page }) => {
  await page.goto(origin + "/order-ledger/?seed=ledger-demo");
  const button = (name) => page.getByRole("button", { name, exact: typeof name === "string" });
  const build = async (holding, plot) => {
    await button(holding).tap();
    await button(plot).tap();
  };
  const tend = async (plot) => {
    await button(new RegExp(`^Plot ${plot},`)).tap();
    await button("Tend").tap();
  };
  const chooseFirstCharter = async (slotsFull) => {
    const offers = page.getByRole("group", { name: "Choose a Charter" }).getByRole("button");
    await expect(offers).toHaveCount(3);
    await offers.first().tap();
    if (slotsFull) await button(/^Replace /).first().tap();
  };

  await build("Quarry", "Plot D1, Meadow");
  await tend("D1");
  await tend("D1");
  await build("Market", "Plot E1, Meadow");
  await chooseFirstCharter(false);
  await build("Market", "Plot D2, Hill");
  await tend("E1");
  await tend("D2");
  await tend("E1");
  await chooseFirstCharter(false);

  for (let season = 3; season <= 8; season += 1) {
    await button("Harvest now").tap();
    if (season < 8) await chooseFirstCharter(season >= 5);
  }

  await expect(page.getByRole("heading", { name: "Victory", exact: true })).toBeFocused();
  await expect(page.getByText("8 (Year 2 Winter)", { exact: true })).toBeVisible();
  await expect(button("Share on WhatsApp")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Choose a Charter" })).toBeHidden();
  await button("Continue Endless").tap();
  await expect(page.getByRole("heading", { name: "Choose a Charter" })).toBeFocused();
  await chooseFirstCharter(true);
  await expect(page.getByText("Endless · Year 3", { exact: true })).toBeVisible();
  await expect(page.getByTestId("orders")).toHaveText("4 / 4");
});

test("a Hearth shows how much it boosts the adjacent Mill in the Harvest Cascade", async ({ page }) => {
  await page.goto(origin + "/order-ledger/?seed=hearth-chain-52");
  for (const [holding, plot] of [["Farm", "Plot A1, Meadow"], ["Mill", "Plot B1, Hill"], ["Hearth", "Plot C1, Meadow"]]) {
    await page.getByRole("button", { name: holding, exact: true }).tap();
    await page.getByRole("button", { name: plot, exact: true }).tap();
  }
  await page.getByRole("button", { name: "Harvest now" }).tap();
  const hearth = page.getByRole("button", { name: /Plot C1, Meadow, Hearth/ });
  await expect(hearth.locator(".harvest-pop")).toHaveText("×1.25 Multiplier bonus");
  await page.getByText("Harvest breakdown", { exact: true }).tap();
  await expect(page.getByText("Hearth · Plot C1 · Tier 1")).toHaveText(/×1\.25 Multiplier bonus/);
});

test("occupied Plots keep their terrain visible in the Valley", async ({ page }) => {
  await page.goto(origin + "/order-ledger/?seed=ledger-demo");
  const hand = page.getByRole("group", { name: "Draft Hand" });
  const quarry = hand.getByRole("button", { name: "Quarry" });
  const hill = page.getByRole("button", { name: /^Plot B2, Hill/ });
  const meadow = page.getByRole("button", { name: /^Plot A1, Meadow/ });

  await quarry.tap();
  await hill.tap();
  await page.getByRole("button", { name: "Redraw" }).tap();
  await quarry.tap();
  await meadow.tap();

  await expect(hill.getByText("Quarry", { exact: true })).toBeVisible();
  await expect(hill.getByText("Hill", { exact: true })).toBeVisible();
  await expect(meadow.getByText("Quarry", { exact: true })).toBeVisible();
  await expect(meadow.getByText("Meadow", { exact: true })).toBeVisible();
});

test("inspecting tended Multipliers shows their current Tier effects", async ({ page }) => {
  await page.goto(origin + "/order-ledger/?seed=ledger-demo");
  const valley = page.getByRole("group", { name: "Valley" });
  const status = page.getByRole("status");
  const tend = page.getByRole("button", { name: "Tend" });
  await page.getByRole("button", { name: "Hearth", exact: true }).tap();
  await valley.getByRole("button", { name: /^Plot A1, Meadow/ }).tap();
  await valley.getByRole("button", { name: /Hearth, Tier 1/ }).tap();
  await tend.tap();
  await valley.getByRole("button", { name: /Hearth, Tier 2/ }).tap();
  await expect(status).toContainText("Hearth, Tier 2. ×1.5 & Winter warmth.");

  await page.goto(origin + "/order-ledger/?seed=mill-tier-0");
  await page.getByRole("button", { name: "Farm", exact: true }).tap();
  await valley.getByRole("button", { name: /^Plot C1, Meadow/ }).tap();
  const harvest = page.locator("#projected-harvest");
  const unboostedHarvest = Number(await harvest.innerText());
  await page.getByRole("button", { name: "Mill", exact: true }).tap();
  await valley.getByRole("button", { name: /^Plot D1, Hill/ }).tap();
  await valley.getByRole("button", { name: /Mill, Tier 1/ }).tap();
  await tend.tap();
  await valley.getByRole("button", { name: /Mill, Tier 2/ }).tap();
  await expect(status).toContainText("Mill, Tier 2. ×2 Farm & Orchard.");
  await expect(harvest).toHaveText(String(unboostedHarvest * 2));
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

  const shareLink = result.getByRole("link", { name: "Share on WhatsApp" });
  await expect(shareLink).toBeInViewport({ ratio: 1 });
  const { x, y, width, height } = await shareLink.boundingBox();
  const touch = await context.newCDPSession(page);
  const card = [
    "Ice Cut", "Seed: first snow+❄", "Score: 23", "Ponds cleared: 0/3",
    "Biggest slice: 23%", "Golden Fish caught: 1", "Pike trapped: 0", seedUrl,
  ].join("\n");
  const taps = [
    // Headless Chromium can deliver this touch gesture without generating a click.
    () => touch.send("Input.synthesizeTapGesture", {
      x: x + width / 2, y: y + height / 2, gestureSourceType: "touch",
    }),
    () => shareLink.tap(),
  ];
  for (const tap of taps) {
    const [destination] = await Promise.all([context.waitForEvent("page"), tap()]);
    await expect(destination.getByText("WhatsApp test destination")).toBeVisible();
    const share = new URL(destination.url());
    expect(share.origin + share.pathname).toBe("https://api.whatsapp.com/send");
    expect(share.searchParams.get("text")).toBe(card);
    expect(context.pages()).toEqual([page, destination]);
    await destination.close();
  }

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
  expect(context.pages()).toEqual([page]);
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

test("Sunset Claim plays a seeded Day and Night with mobile taps", async ({ page }) => {
  await page.goto(origin + "/sunset-claim/?seed=ember");
  const island = page.getByRole("group", { name: "Island", exact: true });
  const status = page.getByRole("status", { name: "Field report" });
  const daylight = page.getByText("6 / 6", { exact: true });
  const campfire = page.getByText("3 / 3", { exact: true });
  const replay = page.getByRole("button", { name: "Replay Seed", exact: true });
  const hint = page.getByText("Tap outlined tiles to explore or gather.");

  await expect(island.getByRole("button")).toHaveCount(49);
  await expect(page.getByText("Raid from the East")).toBeVisible();
  await expect(daylight).toBeVisible();
  await expect(hint).toBeVisible();

  await island.getByRole("button", { name: /^Explore fog at row 2, column 4$/ }).tap();
  await expect(hint).toBeHidden();
  await expect(page.getByText("5 / 6", { exact: true })).toBeVisible();
  for (const [resource, row, column] of [["Forest", 3, 4], ["Quarry", 5, 4], ["Relic Shrine", 4, 3]]) {
    await island.getByRole("button", { name: `Harvest ${resource} at row ${row}, column ${column}` }).tap();
  }
  await expect(page.getByText("2 / 6", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: /^Wall 1 Wood/ }).tap();
  await island.getByRole("button", { name: "Build Wall at row 4, column 5" }).tap();
  await page.getByRole("button", { name: /^Watchtower 2 Wood/ }).tap();
  await island.getByRole("button", { name: "Build Watchtower at row 3, column 4" }).tap();
  await expect(page.getByRole("heading", { name: "Night 1 / 5", exact: true })).toBeVisible();
  await expect(island.getByRole("button", { name: /3 raiders/ })).toBeVisible();
  await expect(status).toContainText("Raiders strike the Wall.");
  await expect(status).toContainText("The Campfire held.", { timeout: 7000 });
  await expect(page.getByRole("heading", { name: "Day 2 / 5" })).toBeVisible();
  await expect(page.getByText("Raid from the East ·")).toBeVisible();
  await expect(campfire).toBeVisible();

  await replay.tap();
  await expect(daylight).toBeVisible();
  await expect(page.getByText("Raid from the East")).toBeVisible();
  await page.getByRole("button", { name: "End Day" }).tap();
  await expect(status).toContainText("The Campfire went out.", { timeout: 7000 });
  await expect(page.getByRole("heading", { name: "Defeat", exact: true })).toBeVisible();
});

test("Sunset Claim keeps 44px tile targets at 360px and 320px", async ({ page }) => {
  for (const width of [360, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(origin + "/sunset-claim/?seed=ember");
    const tiles = page.getByRole("group", { name: "Island", exact: true })
      .getByRole("button", { disabled: false });
    await expect(tiles.first()).toBeVisible();
    const smallestSide = await tiles.evaluateAll((buttons) => Math.min(...buttons.map((button) => {
      const { width, height } = button.getBoundingClientRect();
      return Math.min(width, height);
    })));
    expect(smallestSide).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test("Sunset Claim keeps Gather available when defenses are unaffordable", async ({ page }) => {
  await page.goto(origin + "/sunset-claim/?seed=ember");
  const wall = page.getByRole("button", { name: /^Wall 1 Wood/ });
  const watchtower = page.getByRole("button", { name: /^Watchtower 2 Wood/ });
  const gather = page.getByRole("button", { name: "Explore / Gather" });
  await expect(wall).toBeDisabled();
  await expect(watchtower).toBeDisabled();
  await expect(gather).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status")).toHaveText("Tap outlined tiles to explore or gather.");
  await page.getByRole("button", { name: "Harvest Forest at row 3, column 4" }).tap();
  await expect(wall).toBeDisabled();
  await page.getByRole("button", { name: "Harvest Quarry at row 5, column 4" }).tap();
  await expect(wall).toBeEnabled();
  await expect(watchtower).toBeEnabled();
});

test("Sunset Claim shares an exact seeded result and switches between daily and random runs", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  const gameUrl = origin + "/sunset-claim/";
  const seededUrl = gameUrl + "?seed=first+snow%2B%E2%9D%84";
  await page.goto(seededUrl);
  const hint = page.getByText("Tap outlined tiles to explore or gather.");
  const mute = page.getByRole("button", { name: "Mute", exact: true });
  await expect(hint).toBeVisible();
  await expect(mute).toBeVisible();
  const wall = page.getByRole("button", { name: /^Wall 1 Wood/ });
  await expect(wall).toBeDisabled();
  const bounds = await wall.boundingBox();
  await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await expect(hint).toBeHidden();
  await mute.tap();
  await page.getByRole("button", { name: "Unmute", exact: true }).tap();
  await expect(mute).toBeVisible();

  await page.getByRole("button", { name: /^Harvest Relic Shrine/ }).tap();
  await page.getByRole("button", { name: "End Day" }).tap();
  await expect(page.getByRole("heading", { name: "Defeat", exact: true })).toBeVisible({ timeout: 7000 });
  const summary = page.getByRole("region", { name: "Run summary" });
  await expect(summary).toContainText("Days survived");
  await expect(summary).toContainText("Total score");
  await expect(summary.getByRole("status")).toBeAttached();
  await summary.getByRole("button", { name: "Share on WhatsApp" }).tap();
  await expect(summary.getByRole("status")).toHaveText("Result copied for WhatsApp.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe([
    "Sunset Claim — Defeat",
    "Seed: first snow+❄",
    "Days survived: 0/5 · Relics: 1",
    "Days 1–5 (Night, total Relics): Lost/1 · — · — · — · —",
    "Score: 100",
    seededUrl,
  ].join("\n"));

  await page.getByRole("button", { name: "Replay Seed", exact: true }).tap();
  await expect(page.getByRole("heading", { name: "Day 1 / 5" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Harvest Relic Shrine/ })).toBeVisible();
  await expect(page).toHaveURL(seededUrl);
  await expect(summary).toBeHidden();

  const newSeed = page.getByRole("button", { name: "New Seed" });
  await newSeed.tap();
  const randomUrl = page.url();
  expect(new URL(randomUrl).searchParams.get("seed")).toMatch(/^[0-9a-f]{16}$/);
  await page.getByRole("button", { name: "Daily Seed" }).tap();
  await expect(page).toHaveURL(gameUrl);
  await expect(page.getByRole("button", { name: "Replay Seed", exact: true })).toBeVisible();
  await expect(page.getByText(/^Seed: \d{4}-\d{2}-\d{2}$/)).toBeVisible();
  await newSeed.tap();
  expect(page.url()).not.toBe(randomUrl);
});

test("Sunset Claim shares when Relics were claimed", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (result) => { window.sharedResult = result; } },
    });
  });
  await page.clock.install();
  const seededUrl = origin + "/sunset-claim/?seed=ember";
  async function play(claimDay) {
    await page.goto(seededUrl);
    for (const name of [
      "Harvest Forest at row 3, column 4",
      "Harvest Quarry at row 5, column 4",
      /^Wall 1 Wood/,
      "Build Wall at row 4, column 5",
      /^Watchtower 2 Wood/,
      "Build Watchtower at row 3, column 4",
    ]) {
      await page.getByRole("button", { name }).tap();
    }
    for (let day = 1; day <= 3; day += 1) {
      if (day === claimDay) {
        await page.getByRole("button", { name: "Harvest Relic Shrine at row 4, column 3" }).tap();
      }
      await page.getByRole("button", { name: "End Day" }).tap();
      await page.clock.runFor(5100);
    }
    await expect(page.getByRole("heading", { name: "Defeat" })).toBeVisible();
    await page.getByRole("button", { name: "Share on WhatsApp" }).tap();
    await page.waitForFunction(() => typeof window.sharedResult === "string");
    const result = await page.evaluate(() => window.sharedResult);
    expect(result).toContain("Score: 210");
    expect(result.split("\n").at(-1)).toBe(seededUrl);
    return result;
  }
  const dayOne = await play(1);
  const dayTwo = await play(2);
  expect(dayOne).not.toBe(dayTwo);
  expect(dayOne).toContain("Days 1–5 (Night, total Relics): Held/1 · Held/1 · Lost/1 · — · —");
  expect(dayTwo).toContain("Days 1–5 (Night, total Relics): Held/0 · Held/1 · Lost/1 · — · —");
});

test("Sunset Claim animates both directions when two raids breach the Campfire together", async ({ page }) => {
  await page.addInitScript(() => {
    window.breachApproaches = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      if (Array.isArray(frames) && document.querySelector("#campfire")?.textContent === "0 / 3") {
        const start = new DOMMatrix(frames[0].transform ?? "");
        const end = new DOMMatrix(frames.at(-1).transform ?? "");
        const x = start.m41 - end.m41;
        const y = start.m42 - end.m42;
        if (x > 20 && Math.abs(y) < 4) window.breachApproaches.push("East");
        if (y > 20 && Math.abs(x) < 4) window.breachApproaches.push("South");
      }
      return animate.call(this, frames, options);
    };
  });
  await page.clock.install();
  await page.goto(origin + "/sunset-claim/?seed=ember");
  for (const name of [
    "Harvest Forest at row 3, column 4",
    "Harvest Quarry at row 5, column 4",
    "Harvest Relic Shrine at row 4, column 3",
    /^Wall 1 Wood/,
    "Build Wall at row 4, column 5",
    /^Watchtower 2 Wood/,
    "Build Watchtower at row 3, column 4",
  ]) {
    await page.getByRole("button", { name }).tap();
  }
  for (let night = 1; night <= 3; night += 1) {
    await page.getByRole("button", { name: "End Day" }).tap();
    await page.clock.runFor(5100);
  }
  await expect(page.getByRole("heading", { name: "Defeat", exact: true })).toBeVisible();
  expect(await page.evaluate(() => [...new Set(window.breachApproaches)].sort())).toEqual(["East", "South"]);
});

test("Sunset Claim keeps both Campfire raid counts readable on mobile", async ({ page }) => {
  await page.clock.install();
  await page.goto(origin + "/sunset-claim/?seed=32");
  for (const name of [
    /^Harvest Forest/,
    /^Harvest Quarry/,
    /^Harvest Relic Shrine/,
    /^Wall 1 Wood/,
    "Build Wall at row 3, column 4",
    /^Watchtower 2 Wood/,
    "Build Watchtower at row 5, column 4",
  ]) {
    await page.getByRole("button", { name }).tap();
  }
  for (let night = 1; night <= 3; night += 1) {
    await page.getByRole("button", { name: "End Day" }).tap();
    await page.clock.runFor(night < 3 ? 5100 : 4300);
  }
  const paintedEdge = await page.locator(".tile.campfire").evaluate((tile) => {
    const north = tile.querySelector('.raiders[data-edge="North"]');
    const east = tile.querySelector('.raiders[data-edge="East"]');
    for (const badge of [north, east]) {
      for (const animation of badge.getAnimations()) animation.finish();
    }
    const digit = document.createRange();
    digit.setStart(north.firstChild, 1);
    digit.setEnd(north.firstChild, 2);
    const bounds = digit.getBoundingClientRect();
    return document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)?.dataset.edge;
  });
  expect(paintedEdge).toBe("North");
});

test("Sunset Claim discards a pending share when the player starts a new seed", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => new Promise((_, reject) => {
        window.denyCopy = () => reject(new DOMException("Denied", "NotAllowedError"));
      }) },
    });
  });
  await page.clock.install();
  await page.goto(origin + "/sunset-claim/?seed=ember");
  const loseNight = async () => {
    await page.getByRole("button", { name: "End Day" }).tap();
    await page.clock.runFor(5100);
    await expect(page.getByRole("heading", { name: "Defeat", exact: true })).toBeVisible();
  };
  const summary = page.getByRole("region", { name: "Run summary" });
  const share = summary.getByRole("button", { name: "Share on WhatsApp" });
  const fallback = summary.getByRole("textbox", { name: "WhatsApp result text" });

  await loseNight();
  await share.tap();
  await page.getByRole("button", { name: "New Seed" }).tap();
  await page.evaluate(() => window.denyCopy());
  await loseNight();
  await expect(fallback).toBeHidden();
  await expect(summary.getByRole("status")).toBeEmpty();

  await share.tap();
  await page.evaluate(() => window.denyCopy());
  await expect(fallback).toBeFocused();
  expect((await fallback.inputValue()).split("\n").at(-1)).toBe(page.url());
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
