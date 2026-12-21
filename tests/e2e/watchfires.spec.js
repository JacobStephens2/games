import { createBot } from "../../src/watchfires/bots.ts";
import { issue } from "../../src/watchfires/input.ts";
import { hexCenter, layoutFor } from "../../src/watchfires/layout.ts";
import { createRidge } from "../../src/watchfires/ridge.ts";
import { createNight, guarded, preview, step } from "../../src/watchfires/simulation.ts";
import { expect, expectFreshSeed, expectScreenToStayOpen, test as base } from "./browser.js";
import { mockRunEndVote } from "./vote-api.js";

const status = (page, name) => page.getByRole("status", { name, exact: true });
const watchLine = page => page.locator("#watch");
const report = page => status(page, "Night report");
const cursorLine = page => status(page, "Cursor hex");

// The ridge is a canvas, so the simulation says which hexes to press and the page's own controls and status
// lines say what happened. The clock is paused: a Night plays only as far as a test runs it, one 250 ms frame
// and so 15 fixed steps at a time, and a mirror Night in the test takes the same steps and orders.
const test = base.extend({
  seed: ["gold", { option: true }],
  /** Set by a test that Votes on the result: the Vote API has to answer before the page loads. */
  voteApi: [false, { option: true }],
  ridge: async ({ page, origin, hasTouch, activate, seed, voteApi }, use) => {
    await page.addInitScript(() => {
      // Record the waveform of every tone the page starts.
      window.tones = [];
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...when) {
        window.tones.push(this.type);
        return start.apply(this, when);
      };
    });
    const expectRunEndVote = voteApi && await mockRunEndVote(page, { title: "Watchfires", slug: "watchfires" });
    await page.clock.install({ time: new Date("2026-12-14T12:00:00Z") });
    await page.clock.pauseAt(new Date("2026-12-14T12:00:01Z"));
    // These tests count synthesized Cues, so they play the pre-ADR 0005 audio. The Sampled Cue path has its own test.
    await page.goto(`${origin}watchfires/?seed=${seed}&audio=classic`);
    const canvas = page.getByRole("img", { name: /^Watchfires ridge/ });
    const lightTheCamp = page.getByRole("button", { name: "Light the Camp" });
    await expect(lightTheCamp).toBeVisible();
    const { hexes, candidates } = createRidge(seed);
    let bot;
    let night;
    const point = async hex => {
      const box = await canvas.boundingBox();
      const [x, y] = hexCenter(layoutFor(box.width, box.height), hexes[hex]);
      return [box.x + x, box.y + y];
    };
    const press = async hex => hasTouch ? page.touchscreen.tap(...await point(hex)) : page.mouse.click(...await point(hex));
    const order = name => page.getByRole("group", { name: "Orders" }).getByRole("button", { name: new RegExp(`^${name}`) });
    /** Starts the mirror Night from the default Camp, as the page does when the Camp is lit. */
    const reveal = practice => {
      bot = createBot(seed, 1, practice, { vie: true });
      night = createNight(seed, [candidates[0][0], bot.firstSpark(candidates[1])]);
    };
    await use({
      canvas, point, press, order, reveal, lightTheCamp, expectRunEndVote,
      get night() { return night; },
      /** Lights the default Camp, against a practice Temperament when one is named. */
      async lightCamp(practice) {
        if (practice) await page.getByRole("combobox", { name: "Rival Temperament" }).selectOption(practice);
        await activate(lightTheCamp);
        reveal(practice);
      },
      async run(frames) {
        for (let frame = 0; frame < frames; frame++) await page.clock.fastForward(250);
        for (let tick = 0; tick < frames * 15 && night && !night.result; tick++) {
          bot.play(night);
          step(night);
        }
      },
      /** Picks an order and presses a hex, on the page and in the mirror. Returns whether the mirror took it. */
      async give(name, hex, craft = "Bellows") {
        if (await order(name).getAttribute("aria-pressed") !== "true") await activate(order(name));
        await press(hex);
        const decision = issue(night, { tool: name.toLowerCase(), craft }, hex);
        return !("refused" in decision) && decision.readiness === "ready";
      },
      /** Runs frames until the mirror's player holds this much Fuel. */
      async bank(fuel) {
        while (night.sides[0].fuel < fuel) await this.run(1);
      },
    });
  },
});

async function expectTouchTargets(controls, count) {
  await expect(controls).toHaveCount(count);
  for (const control of await controls.all()) {
    await expect(control).toBeInViewport({ ratio: 1 });
    const { width, height } = await control.boundingBox();
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
  }
}

test("a seeded Run boots at First Spark inside the viewport on a HiDPI canvas with 44px hexes and controls", async ({ page, ridge, viewport, hasTouch }) => {
  await expect(page.getByRole("heading", { name: "Watchfires", exact: true })).toBeVisible();
  await expect(status(page, "Seed")).toHaveText("gold");
  await expect(watchLine(page)).toHaveText("First Spark");
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth);
  expect(await overflow()).toBe(viewport.width);

  await expect(ridge.canvas).toBeInViewport({ ratio: 1 });
  await ridge.run(1);
  // The backing store carries every device pixel.
  const ratio = await ridge.canvas.evaluate(element => element.width / element.clientWidth);
  expect(ratio).toBeCloseTo(await page.evaluate(() => devicePixelRatio), 1);

  const spark = page.getByRole("region", { name: "First Spark" });
  await expectTouchTargets(spark.getByRole("button"), 6);
  await expectTouchTargets(spark.getByRole("combobox"), 1);
  await expectTouchTargets(page.getByRole("group", { name: "Run controls" }).locator("a, button"), 4);

  await ridge.lightCamp();
  await ridge.run(1);
  await expectTouchTargets(page.getByRole("group", { name: "Orders" }).getByRole("button"), 6);
  // A hex is a 44px target: a press 21px off its center, any way, still lands on it.
  const [x, y] = await ridge.point(18);
  for (const [dx, dy] of [[-21, 0], [21, 0], [0, -21], [0, 21]]) {
    await (hasTouch ? page.touchscreen.tap(x + dx, y + dy) : page.mouse.click(x + dx, y + dy));
    await ridge.run(1);
    await expect(cursorLine(page)).toHaveText(/\(column 4, hex 4\)$/);
    // Between presses the cursor rests on another hex, so each press has to find this one again.
    await ridge.press(0);
    await ridge.run(1);
    await expect(cursorLine(page)).toHaveText(/\(column 1, hex 1\)$/);
  }
  await expect(ridge.canvas).toBeInViewport({ ratio: 1 });
  expect(await overflow()).toBe(viewport.width);
});

test("First Spark picks a Camp by tap, click or key, holds the Night until the Camp is lit and reveals both Camps together", async ({ page, ridge, hasTouch, activate }) => {
  // Seed "gold" offers hexes 0, 2 and 3 down the west edge, and picks hex 0 until the player chooses.
  const camps = page.getByRole("group", { name: "Camp candidates" }).getByRole("button");
  const picked = async index => {
    for (const [each, camp] of (await camps.all()).entries()) {
      await expect(camp).toHaveAttribute("aria-pressed", String(each === index));
    }
  };
  await expect(camps).toHaveText([/North spur$/, /South slope$/, /South spur$/]);
  await picked(0);
  await expect(report(page)).toHaveText("North spur is your Camp. The rival picks in secret, and both Camps are lit together.");
  await expect(page.getByRole("group", { name: "Orders" })).toBeHidden();
  await expect(page.getByRole("combobox", { name: "Rival Temperament" })).toHaveValue("");

  // The Night's clock waits for the Camp.
  await ridge.run(8);
  await expect(watchLine(page)).toHaveText("First Spark");

  await ridge.press(3);
  await ridge.run(1);
  await picked(2);
  await expect(report(page)).toHaveText("South spur is your Camp. The rival picks in secret, and both Camps are lit together.");
  // The central Beacon Hill is no Camp candidate.
  await ridge.press(18);
  await ridge.run(1);
  await picked(2);
  await activate(camps.nth(1));
  await ridge.run(1);
  await picked(1);
  if (hasTouch) await activate(camps.nth(0));
  else await page.keyboard.press("1");
  await ridge.run(1);
  await picked(0);

  // Banked Night plays thin, so both sides still stand as they were dealt a moment in.
  await ridge.lightCamp("Banked Night");
  await ridge.run(1);
  await expect(watchLine(page)).toHaveText("Watch 1 of 4");
  await expect(status(page, "Time to the Horn")).toHaveText("1:30");
  await expect(report(page)).toHaveText("Both Camps are lit. Watch 1 begins: pick an order, then a hex.");
  await expect(page.getByRole("region", { name: "First Spark" })).toBeHidden();
  for (const whose of ["Your", "Rival"]) {
    await expect(status(page, `${whose} Fuel`)).toHaveText(String(Math.floor(ridge.night.sides[whose === "Your" ? 0 : 1].fuel)));
    await expect(status(page, `${whose} Feats`)).toHaveText("0");
    await expect(status(page, `${whose} hexes`)).toHaveText("4");
  }
  for (const avenue of ["Hearth", "Torch", "Forge"]) await expect(status(page, `Your ${avenue} clock`)).toHaveText("Ready");
  // The rival's Camp stands on the east edge, revealed with the player's own.
  expect(ridge.night.sides.map(side => side.camp)).toEqual([0, 33]);
  await ridge.press(33);
  await ridge.run(1);
  await expect(cursorLine(page)).toHaveText("Rival Camp. Light Watchfires on your own Link. (column 7, hex 1)");
  await ridge.press(0);
  await ridge.run(1);
  await expect(cursorLine(page)).toHaveText("Your Camp. A fire already burns here. (column 1, hex 1)");
});

test("Hearth, Forge and Guard orders go out by tap or click with visible tells, cooldown clocks and Fuel", async ({ page, ridge, activate }) => {
  // Banked Night plays thin, so the player's own orders are nearly all that moves.
  await ridge.lightCamp("Banked Night");
  const fuel = () => String(Math.floor(ridge.night.sides[0].fuel));
  const hearth = status(page, "Your Hearth clock");

  expect(await ridge.give("Light", 5)).toBe(true);
  await ridge.run(1);
  await expect(status(page, "Your Fuel")).toHaveText("7");
  await expect(hearth).toHaveText("Light 4s");
  await expect(report(page)).toHaveText("Lighting a Watchfire: it catches in 4s.");
  // A second press while the Hearth is busy is refused and spends nothing.
  await ridge.press(1);
  await ridge.run(1);
  await expect(report(page)).toHaveText("Hearth is busy for 12s.");
  await expect(status(page, "Your Fuel")).toHaveText("7");
  await expect(cursorLine(page)).toHaveText("Your Link. Light a Watchfire: 3 Fuel, 4s. Hearth is busy for 12s. (column 1, hex 2)");
  // The pressed order gave its focus back, so Space gives no second order and picks no other one.
  await expect(ridge.order("Light")).not.toBeFocused();
  await page.keyboard.press("Space");
  await ridge.run(14);
  await expect(hearth).toHaveText("8s");
  await expect(report(page)).toContainText("Your Watchfire catches.");
  await expect(status(page, "Your hexes")).toHaveText("7");
  await expect(status(page, "Your Fuel")).toHaveText(fuel());
  await expect(ridge.order("Light")).toHaveAttribute("aria-pressed", "true");

  expect(await ridge.give("Guard", 5)).toBe(true);
  await ridge.run(1);
  await expect(report(page)).toHaveText("Your Guard is posted.");
  await expect(ridge.order("Guard")).toContainText("Moves in 10s");
  await expect(cursorLine(page)).toHaveText(/^Your Watchfire\. Your Guard stands here\. Post your Guard here\. Your Guard moves in 10s\./);

  // The Forge in hand again turns to the next Craft.
  await ridge.bank(10);
  await activate(ridge.order("Forge"));
  await ridge.run(1);
  await expect(ridge.order("Forge")).toContainText("Bellows: 10 Fuel");
  await activate(ridge.order("Forge"));
  await ridge.run(1);
  await expect(ridge.order("Forge")).toContainText("Stone Rings: 10 Fuel");
  expect(await ridge.give("Forge", 1, "Stone Rings")).toBe(true);
  await ridge.run(1);
  await expect(report(page)).toHaveText("Forging the Stone Rings: it stands in 20s.");
  await expect(status(page, "Your Forge clock")).toHaveText("Forge 20s");
  await expect(status(page, "Your Fuel")).toHaveText(fuel());
  await ridge.run(79);
  await expect(report(page)).toHaveText("You finish the Stone Rings. A Feat for you: first Stone Rings.");
  await expect(status(page, "Your Feats")).toHaveText("1");
  // The Feat gets its own banner in the player's color, and the Feat count lights up while it shows.
  const featNews = status(page, "Feat news");
  await expect(featNews).toHaveText("Your Feat: first Stone Rings. You hold 1 of 5.");
  await expect(featNews.locator("p")).toHaveAttribute("data-side", "you");
  await expect(page.locator('.standing [data-side="you"] td.fresh')).toHaveCount(1);
  await expect(status(page, "Your Forge clock")).toHaveText("4s");
  // The built Craft leaves the Forge's hand for the next one.
  await expect(ridge.order("Forge")).toContainText("Pitch:");

  await ridge.bank(5);
  expect(await ridge.give("Stoke", 5)).toBe(true);
  await ridge.run(1);
  await expect(hearth).toHaveText("Stoke 8s");
  await ridge.run(31);
  await expect(report(page)).toHaveText("Your Bonfire roars up.");
  await ridge.press(5);
  await ridge.run(1);
  await expect(cursorLine(page)).toHaveText(/^Your Bonfire\. Your Guard stands here\. Stoke a Watchfire, not a Bonfire\./);
  expect(ridge.night.hexes[5].fire.kind).toBe("Bonfire");
});

test("Torch orders flare a Watchfire, lose a Douse to the rival Guard and leave unguarded ground Charred", async ({ page, ridge }) => {
  // Sprawl lights wide from hex 33 and posts its Guard on the Watchfire at hex 24.
  await ridge.lightCamp("Sprawl");
  const torch = status(page, "Your Torch clock");
  expect(await ridge.give("Light", 5)).toBe(true);
  await ridge.run(16);
  await expect(report(page)).toHaveText("Your Watchfire catches. A rival Watchfire catches.");
  await expect(status(page, "Rival Hearth clock")).toHaveText("8s");

  // The rival Camp shelters the hexes beside it while the rival holds fewer than two Feats.
  await ridge.give("Douse", 28);
  await ridge.run(1);
  await expect(report(page)).toHaveText("The rival Camp shelters this hex until the rival holds 2 Feats.");

  expect(await ridge.give("Flare", 5)).toBe(true);
  await ridge.run(1);
  await expect(torch).toHaveText("Flare 3s");
  await ridge.run(11);
  await expect(report(page)).toHaveText("Your Watchfire flares at double push.");
  await ridge.press(5);
  await ridge.run(1);
  await expect(cursorLine(page)).toHaveText(/^Your Watchfire, flaring\./);

  // The central Beacon Hill is on the rival's Link and beside its Guard.
  await ridge.run(40);
  await ridge.bank(3);
  expect(await ridge.give("Douse", 18)).toBe(true);
  await ridge.run(1);
  await expect(report(page)).toHaveText("Dousing: the hex is quenched in 5s.");
  await expect(torch).toHaveText("Douse 5s");
  await ridge.run(19);
  await expect(report(page)).toHaveText("The rival Guard caught your Douse: you pay 2 Fuel.");
  expect(ridge.night.hexes[18].charredUntil).toBe(0);
  await expect(status(page, "Your Fuel")).toHaveText(String(Math.floor(ridge.night.sides[0].fuel)));

  // Out of the Guard's reach, a Douse lands: bare rival ground becomes Charred for 15s. The vying rival
  // spreads differently from Seed to Seed, so the mirror names the hex.
  await ridge.run(28);
  await expect(torch).toHaveText("Ready");
  await ridge.bank(3);
  const exposed = () => ridge.night.hexes.find(site => !site.fire && !site.craft &&
    !("refused" in preview(ridge.night, 0, { kind: "douse", target: site.id })) && !guarded(ridge.night, 1, site.id))?.id;
  for (let wait = 0; wait < 60 && exposed() === undefined; wait++) await ridge.run(4);
  await ridge.bank(4);
  const bare = exposed();
  expect(await ridge.give("Douse", bare)).toBe(true);
  await ridge.run(20);
  await expect(report(page)).toContainText("Your Douse leaves rival ground Charred for 15s.");
  expect(ridge.night.hexes[bare].charredUntil).toBeGreaterThan(ridge.night.tick);
  await ridge.press(bare);
  await ridge.run(1);
  await expect(cursorLine(page)).toHaveText(/Charred ground, 1[45]s left\. Charred ground takes no orders for 1[45]s\./);
  await expect(status(page, "Rival hexes")).toHaveText(String(ridge.night.sides[1].controlled));
  // The rival keeps growing elsewhere, but the Charred hex is no longer its ground.
  expect(ridge.night.hexes[bare].owner).not.toBe(1);
});

test("each order explains itself in a popover on mouse hover and keyboard focus, never on a tap", async ({ page, ridge, hasTouch, viewport }) => {
  await ridge.lightCamp("Banked Night");
  // Lighting the Camp by mouse leaves the pointer over the orders that take First Spark's place.
  if (!hasTouch) await page.mouse.move(...await ridge.point(18));
  await ridge.run(1);
  const help = name => page.locator(`#order-help-${name.toLowerCase()}`);
  const descriptions = {
    Light: /^Hearth: light a Watchfire on an empty hex of your Link\..* In Pre-Dawn \(Watch 4\) Hearth orders cost double\.$/,
    Stoke: /^Hearth: stoke one of your Watchfires into a Bonfire.* cut from its Camp for 10s it collapses/,
    Douse: /^Torch: douse a rival Watchfire or a hex on the rival's Link to leave it Charred for 15s/,
    Flare: /^Torch: flare one of your Watchfires\. After a 3s wind-up it doubles its push .* for 12s \(18s with a linked Pitch\)\./,
    Forge: /^Forge: build a Craft on your Link.* The first of each on the ridge costs more and earns a Feat\./,
    Guard: /^Guard: post your one watchman on a hex you control\..* He stays 10s before he can move\.$/,
  };
  for (const [name, description] of Object.entries(descriptions)) {
    await expect(ridge.order(name)).toHaveAccessibleDescription(description);
  }
  await expect(page.getByRole("tooltip")).toHaveCount(0);

  if (hasTouch) {
    // A tap gives the order and shows no popover.
    await page.getByRole("group", { name: "Orders" }).getByRole("button", { name: /^Douse/ }).tap();
    await ridge.run(1);
    await expect(ridge.order("Douse")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("tooltip")).toHaveCount(0);
  } else {
    await ridge.order("Guard").hover();
    await expect(help("Guard")).toBeVisible();
    await expect(help("Guard")).toBeInViewport({ ratio: 1 });
    // The popover never takes a press: a click lands on the button beneath it.
    expect(await help("Guard").evaluate(element => getComputedStyle(element).pointerEvents)).toBe("none");
    await page.mouse.move(...await ridge.point(18));
    await expect(page.getByRole("tooltip")).toHaveCount(0);
  }

  // Keyboard focus shows the focused order's popover on every device, inside the viewport, and Escape puts it away.
  await page.keyboard.press("Shift");
  for (const name of Object.keys(descriptions)) {
    await ridge.order(name).focus();
    await expect(page.getByRole("tooltip")).toHaveCount(1);
    await expect(help(name)).toBeInViewport({ ratio: 1 });
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
});

test("desktop 1 to 6 hotkeys pick orders, hover previews a hex, and arrows with Enter order once", async ({ page, ridge, hasTouch }) => {
  test.skip(hasTouch, "Desktop keyboard and hover");
  // First Spark: 2 picks the second candidate and Enter lights the Camp. The mirror keeps the default Camp.
  await page.keyboard.press("2");
  await ridge.run(1);
  await expect(report(page)).toHaveText(/^South slope is your Camp\./);
  await page.keyboard.press("1");
  await page.keyboard.press("Enter");
  ridge.reveal();
  await ridge.run(1);
  await expect(watchLine(page)).toHaveText("Watch 1 of 4");

  const names = ["Light", "Stoke", "Douse", "Flare", "Forge", "Guard"];
  for (const [index, name] of names.entries()) {
    await page.keyboard.press(String(index + 1));
    await ridge.run(1);
    for (const other of names) {
      await expect(ridge.order(other)).toHaveAttribute("aria-pressed", String(other === name));
    }
  }
  // 5 again turns the Forge to its next Craft. A held key and a browser chord do neither.
  await page.keyboard.press("5");
  await ridge.run(1);
  await expect(ridge.order("Forge")).toContainText("Bellows:");
  await page.keyboard.press("5");
  await ridge.run(1);
  await expect(ridge.order("Forge")).toContainText("Stone Rings:");
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "5", code: "Digit5", repeat: true, bubbles: true }));
    window.chordPrevented = null;
    window.addEventListener("keydown", event => {
      if (event.ctrlKey && event.key === "1") window.chordPrevented = event.defaultPrevented;
    });
  });
  await page.keyboard.press("Control+1");
  await ridge.run(1);
  expect(await page.evaluate(() => window.chordPrevented)).toBe(false);
  await expect(ridge.order("Forge")).toContainText("Stone Rings:");
  await expect(ridge.order("Forge")).toHaveAttribute("aria-pressed", "true");

  // Hovering a hex previews the order in hand there.
  await page.keyboard.press("1");
  await page.mouse.move(...await ridge.point(5));
  await ridge.run(1);
  await expect(cursorLine(page)).toHaveText("Your Link. Light a Watchfire: 3 Fuel, 4s. (column 2, hex 2)");
  await page.mouse.move(...await ridge.point(18));
  await ridge.run(1);
  await expect(cursorLine(page)).toHaveText("Beacon Hill. Unclaimed ground. Light Watchfires on your own Link. (column 4, hex 4)");

  // The arrows walk the cursor from the Beacon Hill back to the Link beside the Camp.
  for (const key of ["ArrowLeft", "ArrowLeft", "ArrowUp"]) await page.keyboard.press(key);
  await ridge.run(1);
  await expect(cursorLine(page)).toHaveText("Your Link. Light a Watchfire: 3 Fuel, 4s. (column 2, hex 2)");
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.keyboard.press("Enter");
  expect(issue(ridge.night, { tool: "light", craft: "Stone Rings" }, 5)).toMatchObject({ readiness: "ready" });
  await ridge.run(1);
  await expect(status(page, "Your Fuel")).toHaveText("7");
  await expect(status(page, "Your Hearth clock")).toHaveText("Light 4s");
  // A held Enter repeats, and gives no second order when the Hearth frees.
  await ridge.run(48);
  await expect(status(page, "Your Hearth clock")).toHaveText("Ready");
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", repeat: true, bubbles: true }));
  });
  await ridge.run(1);
  await expect(status(page, "Your Hearth clock")).toHaveText("Ready");
  await expect(status(page, "Your Fuel")).toHaveText(String(Math.floor(ridge.night.sides[0].fuel)));
});

test.describe("a whole Night", () => {
  test.describe.configure({ timeout: 120_000 });

  test("a practice Run against Banked Night announces each Horn and Pre-Dawn, then names the practice Temperament at the result", async ({ page, ridge, activate }) => {
    await ridge.lightCamp("Banked Night");
    const note = status(page, "Watch announcement");
    await ridge.run(1);
    await expect(note).toBeEmpty();
    // 80s in, the first Horn is 10s off.
    await ridge.run(320);
    await expect(note).toHaveText("Horn in 10s.");
    await expect(status(page, "Time to the Horn")).toHaveText("0:10");
    await ridge.run(40);
    // Banked Night plays thin but holds the Beacon Hills at each Horn.
    await expect(report(page)).toHaveText("The Horn ends Watch 1. A Feat for the rival: Beacon Hills.");
    await expect(watchLine(page)).toHaveText("Watch 2 of 4");
    await expect(note).toBeEmpty();

    // Watch 4 is announced ahead of the third Horn. By then the rival's pressure has left this idle
    // player no hex to Light, so simulation.test.ts holds the doubled Hearth price itself.
    await ridge.run(680);
    await expect(note).toHaveText("Horn in 10s. Watch 4 is Pre-Dawn: new Hearth orders will cost double.");
    await ridge.run(40);
    await expect(watchLine(page)).toHaveText("Watch 4 · Pre-Dawn");
    await expect(note).toHaveText("Pre-Dawn: new Hearth orders cost double.");
    await expect(report(page)).toHaveText("The Horn ends Watch 3. A Feat for the rival: Beacon Hills.");

    // In Pre-Dawn the banked Fuel buys its fifth Feat against a player who never orders.
    await ridge.run(360);
    const result = page.getByRole("dialog");
    await expectScreenToStayOpen(page, result);
    await expect(result.getByRole("heading")).toHaveText("Defeat");
    await expect(result.locator("#result-summary")).toHaveText("The rival reached five Feats before Dawn.");
    await expect(result.getByRole("definition")).toHaveText(["0 to 5", "4 to 13", "3 of 4", "Banked Night (practice)"]);
    await expect(result.getByRole("textbox", { name: "Share Card", includeHidden: true }))
      .toHaveValue(/\nDefeat by five Feats\nFeats: 0 to 5\nHexes: 4 to 13\nWatches survived: 3 of 4\nRival Temperament: Banked Night \(practice\)\n/);

    // Replay deals First Spark again on the same Seed and keeps the practice pick.
    await activate(result.getByRole("button", { name: "Replay" }));
    await expect(result).toBeHidden();
    await ridge.run(1);
    await expect(watchLine(page)).toHaveText("First Spark");
    await expect(status(page, "Seed")).toHaveText("gold");
    await expect(page.getByRole("combobox", { name: "Rival Temperament" })).toHaveValue("Banked Night");
  });

  test("a Feat the rival earns raises a rival-colored banner and lights its Feat count until the banner comes down", async ({ page, ridge }) => {
    await ridge.lightCamp("Banked Night");
    const featNews = status(page, "Feat news");
    await ridge.run(1);
    await expect(featNews).toBeEmpty();
    // The first Horn sounds 90s in, and Banked Night holds the Beacon Hills.
    await ridge.run(360);
    await expect(report(page)).toHaveText("The Horn ends Watch 1. A Feat for the rival: Beacon Hills.");
    await expect(featNews).toHaveText("Rival Feat: Beacon Hills. The rival holds 1 of 5.");
    await expect(featNews.locator("p")).toHaveAttribute("data-side", "rival");
    await expect(featNews.locator("p")).toBeInViewport({ ratio: 1 });
    const rivalCount = page.locator('.standing [data-side="rival"] td.fresh');
    await expect(rivalCount).toHaveCount(1);
    await expect(page.locator('.standing [data-side="you"] td.fresh')).toHaveCount(0);
    // The banner never takes a press: the ridge under it still answers.
    expect(await featNews.evaluate(element => getComputedStyle(element).pointerEvents)).toBe("none");
    // Five seconds of Night later the banner and the highlight are gone.
    await ridge.run(20);
    await expect(featNews).toBeEmpty();
    await expect(rivalCount).toHaveCount(0);
  });

  test.describe("against the Seed's own Temperament", () => {
    // Seed "gold" hides The Mirror, which reaches five Feats 89s in against a player who never orders.
    test.use({ seed: "gold", voteApi: true });

    test("the rival's Temperament stays hidden through the Night, and the result reveals it on a Share Card to copy, send and Vote on", async ({
      page, context, origin, ridge, activate,
    }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      const practice = page.getByRole("combobox", { name: "Rival Temperament" });
      await expect(practice.getByRole("option", { name: "The Mirror", exact: true })).toHaveCount(1);
      await expect(practice.getByRole("option", { name: "Rival", exact: true })).toHaveCount(0);
      await ridge.lightCamp();
      const temperaments = /Sprawl|Bonfires|Night Raid|The Spike|Banked Night|The Mirror/;
      for (let quarter = 0; quarter < 4; quarter++) {
        await ridge.run(88);
        expect(await page.locator("main").innerText()).not.toMatch(temperaments);
        await expect(page.getByRole("dialog")).toBeHidden();
      }
      await ridge.run(4);
      const result = page.getByRole("dialog");
      await expect(result).toBeVisible();
      await expect(result.getByRole("heading")).toHaveText("Defeat");
      await expect(result.locator("#result-summary")).toHaveText("The rival reached five Feats before Dawn.");
      await expect(result.getByRole("term")).toHaveText(["Feats", "Hexes", "Watches survived", "Rival Temperament"]);
      await expect(result.getByRole("definition")).toHaveText(["0 to 5", "3 to 19", "0 of 4", "The Mirror"]);
      for (const name of ["Light", "Douse", "Guard"]) await expect(ridge.order(name)).toBeDisabled();

      const card = [
        "Watchfires",
        "Seed: gold",
        "Defeat by five Feats",
        "Feats: 0 to 5",
        "Hexes: 3 to 19",
        "Watches survived: 0 of 4",
        "Rival Temperament: The Mirror",
        `${origin}watchfires/?seed=gold`,
      ].join("\n");
      const whatsapp = new URL(await result.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href"));
      expect(whatsapp.origin).toBe("https://wa.me");
      expect(whatsapp.searchParams.get("text")).toBe(card);
      const copy = result.getByRole("button", { name: "Copy Share Card" });
      await activate(copy);
      await expect(result.locator("#share").getByRole("status")).toHaveText("Share Card copied.");
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(card);
      // A refused clipboard shows the same card to copy by hand.
      await page.evaluate(() => {
        Object.defineProperty(navigator, "clipboard", {
          value: { writeText: () => Promise.reject(new DOMException("Denied", "NotAllowedError")) },
          configurable: true,
        });
      });
      await activate(copy);
      const fallback = result.getByRole("textbox", { name: "Share Card" });
      await expect(fallback).toBeFocused();
      await expect(fallback).toHaveValue(card);

      await ridge.expectRunEndVote(activate);
      // Escape leaves the Run's only scorecard open.
      await page.keyboard.press("Escape");
      await expect(result).toBeVisible();
      await expect(result.getByRole("link", { name: "Back to Catalog" })).toHaveAttribute("href", "/");
    });
  });
});

test("the Run HUD replays mid-Night, deals a New Seed, keeps Mute and returns to the Catalog, and orders sound cues", async ({
  page, ridge, origin, viewport, activate,
}) => {
  const hud = page.getByRole("group", { name: "Run controls" });
  const tones = () => page.evaluate(() => window.tones.length);
  await ridge.lightCamp("Banked Night");
  // First Spark's three rising notes, then the order's pluck: the Slice Kit plucks a triangle wave.
  await expect.poll(tones).toBe(3);
  expect(await ridge.give("Light", 5)).toBe(true);
  await expect.poll(tones).toBe(4);
  expect(await page.evaluate(() => window.tones.at(-1))).toBe("triangle");
  // A Watchfire catching crackles on a sawtooth.
  await ridge.run(16);
  await expect.poll(tones).toBe(5);
  expect(await page.evaluate(() => window.tones.at(-1))).toBe("sawtooth");
  await expect(status(page, "Your hexes")).toHaveText("7");

  // Replay returns the same Seed to First Spark.
  await activate(hud.getByRole("button", { name: "Replay" }));
  await ridge.run(1);
  await expect(watchLine(page)).toHaveText("First Spark");
  await expect(status(page, "Seed")).toHaveText("gold");
  await expect(page.getByRole("group", { name: "Camp candidates" }).getByRole("button")).toHaveText([/North spur$/, /South slope$/, /South spur$/]);

  const mute = hud.getByRole("button", { name: "Mute", exact: true });
  const unmute = hud.getByRole("button", { name: "Unmute" });
  await activate(mute);
  await expect(unmute).toBeVisible();
  const heard = await tones();
  await ridge.lightCamp();
  expect(await ridge.give("Light", 5)).toBe(true);
  await ridge.run(16);
  await expect(status(page, "Your hexes")).toHaveText("7");
  expect(await tones()).toBe(heard);

  await activate(hud.getByRole("button", { name: "New Seed" }));
  const next = await expectFreshSeed(page, "gold");
  await ridge.run(1);
  await expect(watchLine(page)).toHaveText("First Spark");
  await activate(hud.getByRole("button", { name: "Replay" }));
  await expect(status(page, "Seed")).toHaveText(next);

  // Mute holds across a reload, and a long Seed leaves the page its width.
  const longSeed = "watchfires".repeat(25);
  await page.goto(`${origin}watchfires/?seed=${encodeURIComponent(longSeed)}`);
  await expect(unmute).toBeVisible();
  await activate(unmute);
  await expect(mute).toBeVisible();
  await expect(status(page, "Seed")).toHaveText(longSeed);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
  // Without ?audio=classic the soundtrack adds the Music toggle beside Mute.
  await expectTouchTargets(hud.locator("a, button"), 5);

  const catalog = hud.getByRole("link", { name: "Back to Catalog" });
  await expect(catalog).toHaveText("← Catalog");
  await activate(catalog);
  await expect(page).toHaveURL(origin);
  await expect(page.getByRole("heading", { name: "Game Catalog" })).toBeVisible();
});

test("a mouse click on the Rival Temperament list leaves it focused, so its own arrows and Enter pick a Temperament", async ({ page, origin, hasTouch }) => {
  test.skip(hasTouch, "Mouse and keyboard");
  await page.goto(`${origin}watchfires/?seed=gold`);
  const list = page.getByRole("combobox", { name: "Rival Temperament" });
  await expect(page.getByRole("button", { name: "Light the Camp" })).toBeVisible();
  const box = await list.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(list).toBeFocused();
  await list.evaluate(element => {
    window.listKeys = [];
    window.addEventListener("keydown", event => {
      if (event.target === element && !event.defaultPrevented) window.listKeys.push(event.key);
    });
  });
  await page.keyboard.press("ArrowDown");
  // Headless Chromium on macOS leaves the native picker closed on ArrowDown.
  // Check the game left that key alone, then use the list's typeahead on that platform.
  if (process.platform === "darwin") {
    expect(await page.evaluate(() => window.listKeys)).toContain("ArrowDown");
    await page.keyboard.press("s");
  }
  await page.keyboard.press("Enter");
  await expect(list).toHaveValue("Sprawl");
  // Enter belonged to the list: the Night has not begun.
  await expect(page.locator("#watch")).toHaveText("First Spark");
});

test("Enter gives no order on a hex the mouse has left", async ({ page, ridge, hasTouch }) => {
  test.skip(hasTouch, "Desktop hover");
  await ridge.lightCamp("Banked Night");
  await ridge.run(1);
  await page.mouse.move(...await ridge.point(5));
  await ridge.run(1);
  await expect(cursorLine(page)).toHaveText("Your Link. Light a Watchfire: 3 Fuel, 4s. (column 2, hex 2)");
  // Off the ridge, over the page's empty corner.
  await page.mouse.move(1200, 700);
  await ridge.run(1);
  await expect(cursorLine(page)).toBeEmpty();
  await page.keyboard.press("Enter");
  await ridge.run(1);
  await expect(status(page, "Your Hearth clock")).toHaveText("Ready");
  await expect(status(page, "Your Fuel")).toHaveText("10");
});

test("a first Run fetches Take A's Adaptive Stems and every Sampled Cue after the first gesture", async ({ page, origin }) => {
  const loaded = new Set();
  page.on("response", response => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith("/audio/watchfires/") && response.ok()) loaded.add(pathname);
  });
  await page.goto(`${origin}watchfires/?seed=gold`);
  await expect(page.getByRole("button", { name: "Light the Camp" })).toBeVisible();
  expect(loaded.size).toBe(0);
  await page.keyboard.press("Shift");
  const cues = ["watchfire-lit", "bonfire-lit", "rival-fire", "douse", "collapse", "horn", "ridge-ambience"];
  await expect.poll(() => [...loaded].sort()).toEqual([
    ...cues.map(cue => `/audio/watchfires/cues/${cue}.mp3`),
    "/audio/watchfires/take-a/calm.mp3",
    "/audio/watchfires/take-a/intense.mp3",
  ].sort());
  await expect(page.getByRole("button", { name: "Music", exact: true })).toHaveAttribute("aria-pressed", "true");
});

