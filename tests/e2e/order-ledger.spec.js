import { expect, expectFreshSeed, expectScreenToStayOpen, test } from "./browser.js";
import { mockRunEndVote } from "./vote-api.js";

const demo = "order-ledger/?seed=ledger-demo";

/** Records every tone the page starts, so a test can tell Cascade plucks (triangle) from cues (sine). */
async function recordNotes(page) {
  await page.addInitScript(() => {
    window.notes = [];
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      window.notes.push({ pitch: this.frequency.value, voice: this.type });
      return start.apply(this, args);
    };
  });
  return async voice => (await page.evaluate(() => window.notes)).filter(note => note.voice === voice);
}

/** The play steps these tests share. A string names a button exactly and a pattern matches its label. */
function playOn(page, activate) {
  const button = name => page.getByRole("button", { name, exact: typeof name === "string" });
  return {
    button,
    /** Picks a Holding from the Draft Hand, then a Plot to build it on. */
    async build(holding, plot) {
      await activate(button(holding));
      await activate(button(plot));
    },
    /** Inspects a Plot and tends its Holding. */
    async tend(plot) {
      await activate(button(plot));
      await activate(button("Tend"));
    },
    /** Clears the first Brambles left in the Valley. */
    async clearBrambles() {
      await activate(button(/, Brambles$/).first());
      await activate(button("Clear"));
    },
  };
}

/** A Charter that boosts no Quarry, so the next Season's pinned Harvest holds whatever the Seed offers. */
function neutralCharter(page) {
  return page.getByRole("group", { name: "Choose a Charter" }).getByRole("button")
    .filter({ hasNotText: /Stonemasons|Deep Roots/ }).first();
}

test("Order Ledger plays four shared Orders and an early Harvest under the Run HUD", async ({
  page, viewport, hasTouch, origin, activate,
}) => {
  await page.goto(origin + demo);
  const valley = page.getByRole("group", { name: "Valley" });
  const hand = page.getByRole("group", { name: "Draft Hand" });
  const orders = page.getByTestId("orders");
  const hud = page.getByRole("group", { name: "Run controls" });
  const { build, tend, clearBrambles } = playOn(page, activate);

  await expect(page.getByRole("heading", { name: "Order Ledger", exact: true })).toBeVisible();
  await expect(hud.getByRole("status", { name: "Seed" })).toHaveText("ledger-demo");
  await expect(hud.getByRole("link", { name: "Back to Catalog" })).toHaveAttribute("href", "/");
  for (const name of ["Mute", "Replay", "New Seed"]) await expect(hud.getByRole("button", { name, exact: true })).toBeVisible();
  for (const target of await hud.locator("a, button").all()) {
    await expect(target).toBeInViewport({ ratio: 1 });
    const box = await target.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }

  await expect(valley.getByRole("button")).toHaveCount(25);
  await expect(hand.getByRole("button")).toHaveCount(3);
  await expect(hand).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
  await expect(orders).toHaveText("4 / 4");

  // The parchment layout: a 3fr 2fr split on a laptop, one stacked column on a phone.
  const valleyPanel = await page.locator(".valley-panel").boundingBox();
  const side = await page.locator(".orders-panel").boundingBox();
  if (hasTouch) {
    expect(side.y).toBeGreaterThanOrEqual(valleyPanel.y + valleyPanel.height);
    expect(side.width).toBe(valleyPanel.width);
  } else {
    expect(side.x).toBeGreaterThanOrEqual(valleyPanel.x + valleyPanel.width);
    expect(side.y).toBe(valleyPanel.y);
    expect(valleyPanel.width / side.width).toBeCloseTo(1.5, 2);
  }
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe("rgb(238, 233, 217)");

  // A River takes no Holding, so the first Build spends nothing.
  await build("Quarry", "Plot C1, River");
  await expect(orders).toHaveText("4 / 4");
  await activate(hand.getByRole("button", { name: "Quarry" }));
  const hill = valley.getByRole("button", { name: "Plot B2, Hill" });
  await expect(hill.locator(".gain")).toHaveText("+13");
  await activate(hill);
  await expect(page.getByRole("button", { name: "Harvest now" })).toHaveAccessibleDescription("Short by 17");
  await expect(orders).toHaveText("3 / 4");
  await tend(/Quarry, Tier 1/);
  await expect(valley.getByRole("button", { name: /Quarry, Tier 2/ })).toBeVisible();
  await expect(orders).toHaveText("2 / 4");

  await clearBrambles();
  await expect(orders).toHaveText("1 / 4");
  await activate(page.getByRole("button", { name: "Redraw" }));
  await expect(orders).toHaveText("0 / 4");
  await expect(page.getByRole("heading", { name: "Quota met" })).toBeVisible();
  await expect(page.getByText("36 / 30 Harvest")).toBeVisible();

  const charterDraft = page.getByRole("group", { name: "Choose a Charter" });
  await expect(charterDraft.getByRole("button")).toHaveCount(3);
  await activate(neutralCharter(page));
  await expect(valley.locator(".season-change")).toHaveCount(0);
  await expect(orders).toHaveText("4 / 4");
  await activate(page.getByRole("button", { name: "Harvest now" }));
  await expect(page.getByRole("heading", { name: "Quota missed" })).toBeFocused();
  await expect(page.getByText("26 / 50 Harvest")).toBeVisible();

  await activate(page.locator("#result-actions").getByRole("button", { name: "Replay" }));
  await expect(orders).toHaveText("4 / 4");
  await expect(hand.getByRole("button", { name: "Quarry" })).toBeVisible();
  await expect(valley.getByRole("button", { name: /Tier/ })).toHaveCount(0);
  await expect(hud.getByRole("status", { name: "Seed" })).toHaveText("ledger-demo");
});

test("a finished Run offers both Copy Share Card and Share on WhatsApp for the exact active Seed", async ({
  page, context, origin, activate,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const seededUrl = `${origin}order-ledger/?seed=first+snow%2B%E2%9D%84`;
  await page.goto(seededUrl);
  const hud = page.getByRole("group", { name: "Run controls" });
  const hint = page.getByText("Tap a Holding, then a Meadow or Hill to build.");
  await expect(hud.getByRole("status", { name: "Seed" })).toHaveText("first snow+❄");
  await expect(hint).toBeVisible();
  await expect(page.getByText("Next Summer")).toBeVisible();
  await expect(page.locator("#next-quota")).toHaveText("Quota 50.");
  await activate(hud.getByRole("button", { name: "Mute", exact: true }));
  await expect(hint).toBeHidden();
  await expect(hud.getByRole("button", { name: "Unmute" })).toBeVisible();

  const harvest = page.getByRole("button", { name: "Harvest now" });
  const share = page.locator("#result-share");
  const copy = share.getByRole("button", { name: "Copy Share Card" });
  const result = page.getByRole("region", { name: "Quota missed" });
  const card = `Order Ledger\nSeed: first snow+❄\nCumulative Harvest: 0\nSeason reached: 1 (Year 1 Spring)\n${seededUrl}`;
  await activate(harvest);
  await expectScreenToStayOpen(page, result);
  await expect(page.getByText("Cumulative Harvest", { exact: true })).toBeVisible();

  const whatsapp = new URL(await share.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href"));
  expect(whatsapp.origin).toBe("https://wa.me");
  expect(whatsapp.searchParams.get("text")).toBe(card);
  await activate(copy);
  await expect(share.getByRole("status")).toHaveText("Share Card copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(card);

  // A refused clipboard leaves the same card selected for a manual copy.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new DOMException("Denied", "NotAllowedError")) },
      configurable: true,
    });
  });
  await activate(copy);
  await expect(share.getByRole("textbox", { name: "Share Card" })).toBeFocused();
  await expect(share.getByRole("textbox", { name: "Share Card" })).toHaveValue(card);

  await activate(page.locator("#result-actions").getByRole("button", { name: "Replay" }));
  await expect(result).toBeHidden();
  await expect(page.getByRole("region", { name: "Draft Hand" }).getByRole("button").first()).toBeFocused();
  await expect(page).toHaveURL(seededUrl);
  await expect(page.getByTestId("orders")).toHaveText("4 / 4");
  await expect(hud.getByRole("button", { name: "Unmute" })).toBeVisible();
  await activate(hud.getByRole("button", { name: "New Seed" }));
  const newSeed = await expectFreshSeed(page, "first snow+❄");
  await activate(hud.getByRole("button", { name: "Unmute" }));
  await expect(hud.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
  await activate(harvest);
  await expect(page.getByRole("heading", { name: "Quota missed" })).toBeFocused();
  const fresh = new URL(await share.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href"));
  expect(fresh.searchParams.get("text")).toContain(`Seed: ${newSeed}\n`);
  expect(fresh.searchParams.get("text")).toContain(`\n${page.url()}`);
});

test("Replay from the result focuses the first offer of the restarted Draft Hand", async ({ page, origin, activate }) => {
  await page.goto(origin + demo);
  const offer = page.locator("#draft-hand button").first();
  const startingHolding = await offer.getAttribute("aria-label");
  await activate(page.getByRole("button", { name: "Redraw" }));
  await expect(offer).not.toHaveAttribute("aria-label", startingHolding);
  await activate(page.getByRole("button", { name: "Harvest now" }));
  const result = page.getByRole("region", { name: "Quota missed" });
  await expect(result).toBeVisible();
  await offer.evaluate(button => {
    button.addEventListener("focus", () => {
      window.holdingAtFocus = button.getAttribute("aria-label");
    }, { once: true });
  });

  await result.getByRole("button", { name: "Replay" }).press("Enter");
  await expect(offer).toBeFocused();
  await expect(offer).toHaveAttribute("aria-label", startingHolding);
  expect(await page.evaluate(() => window.holdingAtFocus)).toBe(startingHolding);
});

test("keyboard Replay brings the Draft Hand into view in a short window", async ({ page, origin }) => {
  await page.setViewportSize({ width: 1280, height: 320 });
  await page.goto(origin + demo);
  await page.getByRole("button", { name: "Harvest now" }).click();
  const result = page.getByRole("region", { name: "Quota missed" });
  await result.getByText("Harvest breakdown", { exact: true }).click();
  const replay = result.getByRole("button", { name: "Replay" });
  await replay.focus();
  await replay.press("Enter");

  const offer = page.getByRole("group", { name: "Draft Hand" }).getByRole("button").first();
  await expect(offer).toBeFocused();
  await expect(offer).toBeInViewport({ ratio: 1 });
});

test("a static Order Ledger Run result shows the Share Card without Vote controls or errors", async ({
  page, origin, activate,
}) => {
  const voteAnswer = page.waitForResponse(/\/api\/votes$/);
  await page.goto(origin + demo);
  expect(await (await voteAnswer).json()).toEqual({});
  await activate(page.getByRole("button", { name: "Harvest now", exact: true }));

  const result = page.getByRole("region", { name: "Quota missed", exact: true });
  await expect(result.getByRole("button", { name: "Copy Share Card" })).toBeVisible();
  await expect(result.getByRole("group", { name: "Vote on Order Ledger", exact: true })).toHaveCount(0);
});

test("the Run HUD replays mid-Run, fits a long Seed and returns to the Catalog", async ({
  page, viewport, origin, activate,
}) => {
  const longSeed = "orderledger".repeat(24);
  await page.goto(`${origin}order-ledger/?seed=${longSeed}`);
  const hud = page.getByRole("group", { name: "Run controls" });
  const orders = page.getByTestId("orders");
  await expect(hud.getByRole("status", { name: "Seed" })).toHaveText(longSeed);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
  for (const target of await hud.locator("a, button").all()) await expect(target).toBeInViewport({ ratio: 1 });

  await activate(page.getByRole("button", { name: "Redraw" }));
  await expect(orders).toHaveText("3 / 4");
  const replay = hud.getByRole("button", { name: "Replay" });
  await activate(replay);
  await expect(orders).toHaveText("4 / 4");
  // A pointer leaves no focus on the HUD, so the next Enter or Space cannot restart the Run again.
  await expect(replay).not.toBeFocused();

  await activate(hud.getByRole("link", { name: "Back to Catalog" }));
  await expect(page).toHaveURL(origin);
  await expect(page.getByRole("heading", { name: "Game Catalog" })).toBeVisible();
});

test("the Harvest Cascade plays rising semitone plucks beside the Order cues and respects Mute", async ({
  page, origin, activate,
}) => {
  const notes = await recordNotes(page);
  // Counting synthesized tones needs the pre-ADR 0005 audio; the Sampled Cue path has its own test.
  await page.goto(`${origin}order-ledger/?seed=mill-tier-0&audio=classic`);
  const { build } = playOn(page, activate);
  const harvestPair = async () => {
    await build("Farm", /^Plot C1, Meadow/);
    await build("Mill", /^Plot D1, Hill/);
    await activate(page.getByRole("button", { name: "Harvest now" }));
    await expect(page.getByRole("heading", { name: "Harvest Cascade" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Quota missed" })).toBeFocused();
  };
  await harvestPair();
  await activate(page.getByText("Harvest breakdown", { exact: true }));
  await expect(page.getByText("Mill · Plot D1 · Tier 1")).toHaveText(/×1\.5/);
  const plucks = await notes("triangle");
  expect(plucks).toHaveLength(2);
  expect(plucks[0].pitch).toBe(220);
  expect(plucks[1].pitch / plucks[0].pitch).toBeCloseTo(2 ** (1 / 12), 6);
  // Two Draft Hand picks sound one tone each and two Builds two tones each.
  const cues = await notes("sine");
  expect(cues).toHaveLength(6);

  await activate(page.locator("#result-actions").getByRole("button", { name: "Replay" }));
  await activate(page.getByRole("button", { name: "Mute", exact: true }));
  await harvestPair();
  expect(await notes("triangle")).toEqual(plucks);
  expect(await notes("sine")).toEqual(cues);
});

test("Cleared Brambles play a rising pluck and pop on each Plot during the Harvest Cascade", async ({
  page, origin, activate,
}) => {
  const notes = await recordNotes(page);
  await page.addInitScript(() => {
    window.harvestPops = [];
    const observePops = changes => {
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
  await page.goto(`${origin}${demo}&audio=classic`);
  const { clearBrambles } = playOn(page, activate);
  for (let order = 0; order < 3; order += 1) await clearBrambles();
  await activate(page.getByRole("button", { name: "Harvest now" }));
  await expect(page.getByRole("heading", { name: "Quota met", exact: true })).toBeFocused();
  expect(await page.evaluate(() => window.harvestPops)).toEqual([
    { plot: "Plot B1, Meadow", value: "+10 Clear" },
    { plot: "Plot C2, Meadow", value: "+10 Clear" },
    { plot: "Plot B5, Meadow", value: "+10 Clear" },
  ]);
  const plucks = await notes("triangle");
  expect(plucks).toHaveLength(3);
  expect(plucks[1].pitch).toBeGreaterThan(plucks[0].pitch);
  expect(plucks[2].pitch).toBeGreaterThan(plucks[1].pitch);
});

test("Replay during the Harvest Cascade starts a clean Run that the old Cascade leaves alone", async ({
  page, origin, activate,
}) => {
  await page.clock.install();
  await page.goto(origin + demo);
  const { clearBrambles } = playOn(page, activate);
  for (let order = 0; order < 2; order += 1) await clearBrambles();
  await activate(page.getByRole("button", { name: "Harvest now" }));
  await expect(page.getByRole("heading", { name: "Harvest Cascade" })).toBeVisible();
  await activate(page.getByRole("group", { name: "Run controls" }).getByRole("button", { name: "Replay" }));
  await expect(page.getByTestId("orders")).toHaveText("4 / 4");
  await page.clock.runFor(5000);
  await expect(page.getByRole("group", { name: "Draft Hand" })).toBeVisible();
  await expect(page.locator("#harvest-result")).toBeHidden();
  await expect(page.locator(".harvest-pop, .harvesting")).toHaveCount(0);
  await expect(page.locator("#projected-harvest")).toHaveText("0");
});

test("Order Ledger previews Winter warmth and shows the effective Spring rule after Early Rains", async ({
  page, origin, activate,
}) => {
  await page.goto(origin + demo);
  const { build, tend } = playOn(page, activate);
  const harvest = page.getByRole("button", { name: "Harvest now" });
  const charterDraft = page.getByRole("group", { name: "Choose a Charter" });
  // Two Markets and a Hearth around the Producers carry the Quotas through Winter.
  await build("Quarry", "Plot B4, Meadow");
  await tend(/^Plot B4,/);
  await build("Market", "Plot C4, Meadow");
  await build("Farm", "Plot D4, Meadow");
  await activate(charterDraft.getByRole("button", { name: /^Land Grant/ }));
  const valley = page.getByRole("group", { name: "Valley" });
  const market = valley.getByRole("button", { name: /^Plot C4,/ }).locator(".season-change");
  const farm = valley.getByRole("button", { name: /^Plot D4,/ }).locator(".season-change");
  await expect(market).toHaveText("×2 → ×2.5");
  await expect(market).toHaveAttribute("data-direction", "up");
  await expect(farm).toHaveText("42 → 45");
  await expect(farm).toHaveAttribute("data-direction", "up");
  await expect(farm).toBeInViewport();
  await build("Hearth", "Plot C3, Meadow");
  await expect(valley.locator(".season-change")).toHaveCount(0);
  await build("Market", "Plot B3, Hill");
  await tend(/^Plot C4,/);
  await activate(harvest);
  await activate(charterDraft.getByRole("button", { name: /^Early Rains/ }));
  await expect(page.getByText("Next Winter", { exact: true })).toBeVisible();
  await expect(page.locator("#next-rule")).toHaveText(/dormant.*adjacent Hearth.*Mill for Farms/i);

  await activate(harvest);
  await activate(charterDraft.getByRole("button").first());
  await expect(page.getByText("Next Spring", { exact: true })).toBeVisible();
  await expect(page.locator("#next-rule")).toHaveText("Farms & Orchards +100%.");
  expect(await page.locator("#season-rule").evaluate(rule => rule.getClientRects().length)).toBe(1);

  await activate(harvest);
  await activate(charterDraft.getByRole("button").first());
  await expect(page.locator("#season")).toHaveText("Spring");
  await expect(page.locator("#season-rule")).toHaveText("Farms & Orchards +100%.");
});

test("Order Ledger awards Victory with a Share Card and Vote controls before the Endless Season", async ({
  page, origin, activate,
}) => {
  const expectRunEndVote = await mockRunEndVote(page, { title: "Order Ledger", slug: "order-ledger" });
  await page.goto(origin + demo);
  const { button, build, tend } = playOn(page, activate);
  const chooseFirstCharter = async slotsFull => {
    const offers = page.getByRole("group", { name: "Choose a Charter" }).getByRole("button");
    await expect(offers).toHaveCount(3);
    await activate(offers.first());
    if (slotsFull) await activate(button(/^Replace /).first());
  };

  // Eleven Orders of mixed Holdings around Plot B4 out-harvest all eight Quotas.
  await build("Quarry", "Plot B4, Meadow");
  await tend(/^Plot B4,/);
  await build("Market", "Plot B3, Hill");
  await build("Farm", "Plot C3, Meadow");
  await chooseFirstCharter(false);
  await build("Hearth", "Plot A3, Hill");
  await build("Market", "Plot A4, Meadow");
  await tend(/^Plot B3,/);
  await tend(/^Plot A4,/);
  await chooseFirstCharter(false);
  await tend(/^Plot A3,/);
  await build("Orchard", "Plot A5, Meadow");
  await activate(button("Harvest now"));
  await chooseFirstCharter(false);
  await build("Market", "Plot C4, Meadow");

  for (let season = 4; season <= 8; season += 1) {
    await activate(button("Harvest now"));
    if (season < 8) await chooseFirstCharter(season >= 5);
  }

  await expect(page.getByRole("heading", { name: "Victory", exact: true })).toBeFocused();
  await expect(page.getByText("8 (Year 2 Winter)", { exact: true })).toBeVisible();
  const result = page.getByRole("region", { name: "Victory", exact: true });
  const share = result.locator("#result-share");
  await expect(share.getByRole("button", { name: "Copy Share Card" })).toBeVisible();
  const whatsapp = new URL(await share.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href"));
  expect(whatsapp.searchParams.get("text")).toContain("\nSeason reached: 8 (Year 2 Winter)\n");
  await expect(result.getByRole("group", { name: "Vote on Order Ledger", exact: true })).toBeVisible();
  await expectRunEndVote(activate);
  await expect(page.getByRole("heading", { name: "Choose a Charter" })).toBeHidden();
  await activate(button("Continue Endless"));
  await expect(page.getByRole("heading", { name: "Choose a Charter" })).toBeFocused();
  await chooseFirstCharter(true);
  await expect(page.getByText("Endless · Year 3", { exact: true })).toBeVisible();
  await expect(page.getByTestId("orders")).toHaveText("4 / 4");
});

test("a Hearth shows how much it boosts the adjacent Mill in the Harvest Cascade", async ({ page, origin, activate }) => {
  await page.goto(`${origin}order-ledger/?seed=hearth-chain-52`);
  const { build } = playOn(page, activate);
  await build("Farm", "Plot A1, Meadow");
  await build("Mill", "Plot B1, Hill");
  await build("Hearth", "Plot C1, Meadow");
  await activate(page.getByRole("button", { name: "Harvest now" }));
  const hearth = page.getByRole("button", { name: /Plot C1, Meadow, Hearth/ });
  await expect(hearth.locator(".harvest-pop")).toHaveText("×1.25 Multiplier bonus");
  await activate(page.getByText("Harvest breakdown", { exact: true }));
  await expect(page.getByText("Hearth · Plot C1 · Tier 1")).toHaveText(/×1\.25 Multiplier bonus/);
});

test("occupied Plots keep their terrain visible in the Valley", async ({ page, origin, activate }) => {
  await page.goto(origin + demo);
  const { button, build } = playOn(page, activate);
  const hill = button(/^Plot B2, Hill/);
  const meadow = button(/^Plot A1, Meadow/);

  await build("Quarry", "Plot B2, Hill");
  await activate(button("Redraw"));
  await build("Quarry", "Plot A1, Meadow");

  await expect(hill.getByText("Quarry", { exact: true })).toBeVisible();
  await expect(hill.getByText("Hill", { exact: true })).toBeVisible();
  await expect(meadow.getByText("Quarry", { exact: true })).toBeVisible();
  await expect(meadow.getByText("Meadow", { exact: true })).toBeVisible();
});

test("inspecting tended Multipliers shows their current Tier effects", async ({ page, origin, activate }) => {
  await page.goto(origin + demo);
  const valley = page.getByRole("group", { name: "Valley" });
  const status = page.locator("#order-status");
  const { build, tend } = playOn(page, activate);
  await build("Hearth", /^Plot A1, Meadow/);
  await tend(/Hearth, Tier 1/);
  await activate(valley.getByRole("button", { name: /Hearth, Tier 2/ }));
  await expect(status).toHaveText("Hearth, Tier 2. ×1.5 & Winter warmth.");

  await page.goto(`${origin}order-ledger/?seed=mill-tier-0`);
  await build("Farm", /^Plot C1, Meadow/);
  const harvest = page.locator("#projected-harvest");
  const unboostedHarvest = Number(await harvest.innerText());
  await build("Mill", /^Plot D1, Hill/);
  await tend(/Mill, Tier 1/);
  await activate(valley.getByRole("button", { name: /Mill, Tier 2/ }));
  await expect(status).toHaveText("Mill, Tier 2. ×2 Farm & Orchard.");
  await expect(harvest).toHaveText(String(unboostedHarvest * 2));
});

test("desktop hotkeys pick from the Draft Hand, walk the Valley, Redraw and Harvest without hijacking the browser", async ({
  page, hasTouch, origin,
}) => {
  test.skip(hasTouch, "Desktop keyboard hotkeys");
  await page.goto(origin + demo);
  const valley = page.getByRole("group", { name: "Valley" });
  const hand = page.getByRole("group", { name: "Draft Hand" });
  const orders = page.getByTestId("orders");
  const status = page.locator("#order-status");
  const plot = name => valley.getByRole("button", { name, exact: true });
  // A key the page must leave alone: report whether the page prevented its default action.
  const sendKey = init => page.evaluate(options => {
    const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...options });
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  }, init);

  // The Draft Hand deals Hearth, Orchard, Quarry. Each badge names the key that picks its Holding.
  await expect(hand.locator("kbd")).toHaveText(["1", "2", "3"]);
  await page.keyboard.press("3");
  await expect(hand.getByRole("button", { name: "Quarry" })).toHaveAttribute("aria-pressed", "true");
  await expect(status).toHaveText("Build Quarry on a free Meadow or Hill.");
  await expect(page.getByText("Tap a Holding, then a Meadow or Hill to build.")).toBeHidden();
  await page.keyboard.press("3");
  await expect(hand.getByRole("button", { name: "Quarry" })).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("1");
  await expect(hand.getByRole("button", { name: "Hearth" })).toHaveAttribute("aria-pressed", "true");
  // A numpad digit picks with NumLock on. With NumLock off the key types PageDown and stays the browser's.
  expect(await sendKey({ key: "PageDown", code: "Numpad3" })).toBe(false);
  await expect(hand.getByRole("button", { name: "Hearth" })).toHaveAttribute("aria-pressed", "true");
  expect(await sendKey({ key: "3", code: "Numpad3" })).toBe(true);
  await expect(hand.getByRole("button", { name: "Quarry" })).toHaveAttribute("aria-pressed", "true");

  // Arrows and WASD step from the center of the Valley, and Enter builds on the focused Plot.
  await page.keyboard.press("ArrowLeft");
  await expect(plot("Plot B3, Hill")).toBeFocused();
  await page.keyboard.press("w");
  await expect(plot("Plot B2, Hill")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("Built Quarry on Plot B2.");
  await expect(orders).toHaveText("3 / 4");
  await expect(plot("Plot B2, Hill, Quarry, Tier 1")).toBeFocused();

  // Enter on a Holding offers Tend, a second Enter confirms it and focus returns to the Plot.
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Tend" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("Tended Quarry to Tier 2.");
  await expect(orders).toHaveText("2 / 4");
  await expect(plot("Plot B2, Hill, Quarry, Tier 2")).toBeFocused();
  await page.keyboard.press("d");
  await expect(plot("Plot C2, Brambles")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(plot("Plot C1, River")).toBeFocused();
  await page.keyboard.press("s");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Clear", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("Plot C2 cleared. +10 Harvest.");
  await expect(orders).toHaveText("1 / 4");

  // Ctrl+R stays the browser's reload, and a held R spends nothing.
  expect(await sendKey({ key: "r", code: "KeyR", ctrlKey: true })).toBe(false);
  expect(await sendKey({ key: "r", code: "KeyR", repeat: true })).toBe(false);
  expect(await sendKey({ key: "h", code: "KeyH", metaKey: true })).toBe(false);
  await expect(orders).toHaveText("1 / 4");

  await page.keyboard.press("r");
  await expect(orders).toHaveText("0 / 4");
  await expect(page.getByRole("heading", { name: "Quota met" })).toBeFocused();
  await expect(page.getByText("36 / 30 Harvest")).toBeVisible();

  // A sealed Harvest ignores the shortcuts until the next Season opens.
  expect(await sendKey({ key: "h", code: "KeyH" })).toBe(false);
  await neutralCharter(page).click();
  await expect(orders).toHaveText("4 / 4");
  await page.keyboard.press("h");
  await expect(page.getByRole("heading", { name: "Quota missed" })).toBeFocused();
  await expect(page.getByText("26 / 50 Harvest")).toBeVisible();
  await page.keyboard.press("r");
  await expect(status).toHaveText("Season ended.");
  await expect(page.getByRole("heading", { name: "Quota missed" })).toBeVisible();
});

test("a held Enter on a Plot spends one Order, as it did before graduation", async ({ page, hasTouch, origin }) => {
  test.skip(hasTouch, "Desktop keyboard");
  await page.goto(`${origin}order-ledger/?seed=ledger-demo`);
  await page.keyboard.press("3"); // The Draft Hand deals Hearth, Orchard, Quarry.
  await page.getByRole("button", { name: "Plot B2, Hill", exact: true }).focus();
  // Key auto-repeat: every keydown after the first arrives with repeat set.
  for (let repeat = 0; repeat < 8; repeat += 1) await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(page.getByRole("button", { name: "Plot B2, Hill, Quarry, Tier 1", exact: true })).toBeVisible();
  await expect(page.getByTestId("orders")).toHaveText("3 / 4");

  // Held on Brambles it offers Clear and stops there. A second press confirms it.
  await page.getByRole("button", { name: "Plot C2, Brambles", exact: true }).focus();
  for (let repeat = 0; repeat < 8; repeat += 1) await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(page.getByRole("button", { name: "Clear", exact: true })).toBeFocused();
  await expect(page.getByTestId("orders")).toHaveText("3 / 4");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("orders")).toHaveText("2 / 4");
});

test("a phone shows no shortcut badges and a tap neither moves focus to an Order nor needs a key", async ({
  page, hasTouch, origin,
}) => {
  test.skip(!hasTouch, "Touch play");
  await page.goto(origin + demo);
  await expect(page.locator("kbd").first()).toBeHidden();
  await page.getByRole("button", { name: /, Brambles$/ }).first().tap();
  const clear = page.getByRole("button", { name: "Clear", exact: true });
  await expect(clear).toBeVisible();
  await expect(clear).not.toBeFocused();
  await clear.tap();
  await expect(page.getByTestId("orders")).toHaveText("3 / 4");
});

test("a first Run fetches Take A's Adaptive Stems and every Sampled Cue after the first gesture", async ({ page, origin }) => {
  const loaded = new Set();
  page.on("response", response => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith("/audio/order-ledger/") && response.ok()) loaded.add(pathname);
  });
  await page.goto(origin + demo);
  await expect(page.getByRole("heading", { name: "Order Ledger", exact: true })).toBeVisible();
  expect(loaded.size).toBe(0);
  await page.keyboard.press("Shift");
  await expect.poll(() => [...loaded].sort()).toEqual([
    ...["build", "charter", "clear", "redraw"].map(cue => `/audio/order-ledger/cues/${cue}.mp3`),
    "/audio/order-ledger/take-a/calm.mp3",
    "/audio/order-ledger/take-a/intense.mp3",
  ].sort());
  await expect(page.getByRole("button", { name: "Music", exact: true })).toHaveAttribute("aria-pressed", "true");
});


test("pressing Music as the first gesture starts the soundtrack instead of turning it off", async ({ page, origin, activate }) => {
  const loaded = new Set();
  page.on("response", response => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith("/audio/order-ledger/take-") && response.ok()) loaded.add(pathname);
  });
  await page.goto(origin + demo);
  const music = page.getByRole("button", { name: "Music", exact: true });
  await expect(music).toHaveAttribute("aria-pressed", "true");
  await activate(music);
  await expect.poll(() => loaded.size).toBe(2);
  await expect(music).toHaveAttribute("aria-pressed", "true");
});
