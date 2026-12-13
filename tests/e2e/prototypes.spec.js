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
