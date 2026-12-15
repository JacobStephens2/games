import { formatShareCard } from "../../src/kit/share.ts";
import { describeEvents, describeTile, forecast, shareMetrics } from "../../src/sunset-claim/describe.ts";
import { act, createIsland, endDay, tickNight } from "../../src/sunset-claim/island.ts";
import { layoutFor, tileCenter } from "../../src/sunset-claim/layout.ts";
import { expect, expectFreshSeed, test as base } from "./browser.js";
import { mockRunEndVote } from "./vote-api.js";

// Seed "ember" deals a Relic Shrine north of the Campfire (tile 17), a Quarry west (23), Meadow east (25) and
// a Forest south (31), and lands Night 1's Skirmishers on the south shore to zigzag in through 30 and 31.
const seed = "ember";
const status = (page, name) => page.getByRole("status", { name, exact: true });
const phase = page => page.locator("#phase");

// The island is a canvas, so the simulation says which tiles to press and the page's own controls and
// status lines say what happened. The clock is paused, so a Night plays only as far as a test runs it.
const test = base.extend({
  /** Set by a test that Votes on the result: the Vote API has to answer before the page loads. */
  voteApi: [false, { option: true }],
  island: async ({ page, origin, hasTouch, activate, voteApi }, use) => {
    await page.addInitScript(() => {
      // Count the text and the tones the page draws and starts.
      window.canvasText = 0;
      for (const method of ["fillText", "strokeText"]) {
        const draw = CanvasRenderingContext2D.prototype[method];
        CanvasRenderingContext2D.prototype[method] = function (...text) {
          window.canvasText++;
          return draw.apply(this, text);
        };
      }
      window.tones = [];
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...when) {
        window.tones.push(this.type);
        return start.apply(this, when);
      };
    });
    const expectRunEndVote = voteApi && await mockRunEndVote(page, { title: "Sunset Claim", slug: "sunset-claim" });
    await page.clock.install({ time: new Date("2026-12-14T12:00:00Z") });
    await page.clock.pauseAt(new Date("2026-12-14T12:00:01Z"));
    await page.goto(`${origin}sunset-claim/?seed=${seed}`);
    const canvas = page.getByRole("img", { name: /^Sunset Claim island/ });
    await expect(status(page, "Daylight")).toHaveText("6/6");
    const point = async tile => {
      const box = await canvas.boundingBox();
      const [x, y] = tileCenter(layoutFor(box.width), tile);
      return [box.x + x, box.y + y];
    };
    const tool = name => page.getByRole("group", { name: "Tools" }).getByRole("button", { name: new RegExp(`^${name}`) });
    await use({
      canvas, point, tool, expectRunEndVote,
      press: async tile => hasTouch ? page.touchscreen.tap(...await point(tile)) : page.mouse.click(...await point(tile)),
      pick: name => activate(tool(name)),
      /** Runs the clock through the Night the simulation plays from `night`, and returns the island it ends on. */
      async sleep(night) {
        let ticks = 0;
        for (; night.phase === "Nightfall"; ticks++) night = tickNight(night);
        // A Night tick comes every 37 fixed steps, a little under 620 ms.
        await page.clock.runFor(ticks * 620 + 200);
        return night;
      },
    });
  },
});

async function expectStock(page, island) {
  await expect(status(page, "Night")).toHaveText(`${island.night}/5`);
  await expect(status(page, "Daylight")).toHaveText(`${island.daylight}/6`);
  await expect(status(page, "Campfire")).toHaveText(`${island.campfire}/3`);
  await expect(status(page, "Wood")).toHaveText(`${island.stock.Wood}`);
  await expect(status(page, "Stone")).toHaveText(`${island.stock.Stone}`);
  await expect(status(page, "Relics")).toHaveText(`${island.stock.Relics}`);
}

test("a seeded Run boots inside the viewport on a HiDPI canvas with 44px tiles and controls", async ({ page, island, viewport }) => {
  await expect(page.getByRole("heading", { name: "Sunset Claim", exact: true })).toBeVisible();
  await expect(status(page, "Seed")).toHaveText(seed);
  await expectStock(page, createIsland(seed));
  await expect(phase(page)).toHaveText("Daylight 1 of 5");
  await expect(page.getByRole("list").filter({ hasText: "Skirmishers" }).getByRole("listitem"))
    .toHaveText(["2 Skirmishers from the south shore, column 3"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);

  await expect(island.canvas).toBeInViewport({ ratio: 1 });
  const box = await island.canvas.boundingBox();
  expect(box.width).toBe(box.height);
  expect(layoutFor(box.width).tile).toBeGreaterThanOrEqual(44);
  // The backing store carries every device pixel, and the board draws shapes: no text, so no emoji glyphs.
  await page.clock.runFor(200);
  const drawn = await island.canvas.evaluate(element => {
    const { data } = element.getContext("2d").getImageData(0, 0, element.width, element.height);
    const colors = new Set();
    for (let pixel = 0; pixel < data.length; pixel += 4 * 97) colors.add(`${data[pixel]},${data[pixel + 1]},${data[pixel + 2]}`);
    return { ratio: element.width / element.clientWidth, colors: colors.size, text: window.canvasText };
  });
  expect(drawn.ratio).toBe(await page.evaluate(() => devicePixelRatio));
  expect(drawn.colors).toBeGreaterThan(40);
  expect(drawn.text).toBe(0);
  expect(await page.locator("main").innerText()).not.toMatch(/\p{Extended_Pictographic}|[◆✦▥♜]/u);

  const controls = page.getByRole("region", { name: "Island commands" }).getByRole("button");
  await expect(controls).toHaveCount(5);
  for (const control of await controls.all()) {
    await expect(control).toBeInViewport({ ratio: 1 });
    const { width, height } = await control.boundingBox();
    expect(width).toBeGreaterThanOrEqual(44);
    expect(height).toBeGreaterThanOrEqual(44);
  }
  for (const control of await page.getByRole("group", { name: "Run controls" }).getByRole("button").all()) {
    const { width, height } = await control.boundingBox();
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
  }
});

test("a short laptop window and a narrow phone keep the board and the tools in reach", async ({ page, island, hasTouch }) => {
  // Under the two-column breakpoint the board gives up width before it pushes past the fold.
  await page.setViewportSize(hasTouch ? { width: 360, height: 740 } : { width: 800, height: 600 });
  // The frame resizes at once, and its ResizeObserver fits the canvas a frame later: measure the fitted board.
  await expect.poll(() => island.canvas.evaluate(canvas => canvas.offsetWidth - canvas.parentElement.clientWidth)).toBe(0);
  const box = await island.canvas.boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height);
  expect(layoutFor(box.width).tile).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize().width);
  // No tool's name or cost spills out of its button.
  const spills = await page.getByRole("group", { name: "Tools" }).getByRole("button")
    .evaluateAll(buttons => buttons.filter(button => button.scrollWidth > button.clientWidth).length);
  expect(spills).toBe(0);
});

test("the page behind the board turns from sunset to midnight at Nightfall", async ({ page, island: _, activate }) => {
  // Reduced motion drops the 1.1s fade, so the sky is sampled at rest.
  await page.emulateMedia({ reducedMotion: "reduce" });
  // The left edge of the page, outside the board and the panel on both viewports: nothing but sky.
  const sky = () => page.screenshot({ clip: { x: 0, y: 300, width: 2, height: 2 } });
  const sunset = await sky();
  await activate(page.getByRole("button", { name: "End Day" }));
  await expect(phase(page)).toHaveText("Nightfall 1 of 5");
  expect((await sky()).equals(sunset)).toBe(false);
});

test("a pointer or a finger plays a full day: explore, harvest, build, Nightfall and the next Daylight", async ({ page, island }) => {
  const report = status(page, "Field report");
  let run = createIsland(seed);
  const play = async (tile, tool = "Gather") => {
    await island.press(tile);
    run = act(run, tile, tool);
    await expectStock(page, run);
  };

  await play(31);
  await expect(report).toHaveText("Gathered 3 Wood.");
  // A structure the island cannot pay for says what it costs, and the press spends nothing.
  await island.pick("Brazier");
  await expect(island.tool("Brazier")).toHaveAttribute("aria-pressed", "true");
  await expect(report).toHaveText("A Brazier costs 1 Wood and 2 Stone. You hold 3 Wood and 0 Stone.");
  await island.press(25);
  await expectStock(page, run);
  await island.pick("Explore");
  await play(23);

  await island.pick("Watchtower");
  await play(23, "Watchtower");
  await expect(report).toHaveText("Watchtower built.");
  await expect(status(page, "Cursor tile")).toHaveText(describeTile(run, 23, "Watchtower"));
  await island.pick("Explore");
  await play(30);
  await expect(report).toHaveText("Explored the Fog: Forest.");
  await island.pick("Palisade");
  await play(31, "Palisade");
  await island.pick("Explore");
  // The sixth Daylight action claims the Relic and brings Nightfall with it.
  await play(17);
  expect(run.phase).toBe("Nightfall");
  await expect(phase(page)).toHaveText("Nightfall 1 of 5");
  await expect(report).toHaveText("Claimed a Relic. Night falls. Raiders make for the shore.");
  await expect(page.getByRole("button", { name: "End Day" })).toBeDisabled();
  await expect(island.tool("Palisade")).toBeDisabled();

  // The Skirmishers land, march into the Watchtower's sight and are routed at the Palisade.
  await page.clock.runFor(2 * 620 + 200);
  await expect(report).toHaveText(describeEvents(tickNight(tickNight(run))));
  await expect(report).toHaveText("A volley routs 1 Skirmisher.");
  run = await island.sleep(run);
  expect(run).toMatchObject({ phase: "Daylight", night: 2, campfire: 3 });
  await expect(phase(page)).toHaveText("Daylight 2 of 5");
  await expect(report).toHaveText("The Campfire held. Daylight 2 of 5.");
  await expectStock(page, run);
  await expect(page.getByRole("list").filter({ hasText: "Skirmishers" }).getByRole("listitem")).toHaveText(forecast(run));
  await expect(island.tool("Explore")).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => window.canvasText)).toBe(0);
});

test("the keyboard plays a full day: 1 to 4 pick a tool, arrows and WASD move the cursor, Enter and Space act, E ends the day", async ({ page, island, hasTouch }) => {
  test.skip(hasTouch, "a phone has no keyboard");
  const cursor = status(page, "Cursor tile");
  let run = createIsland(seed);
  await expect(cursor).toHaveText(describeTile(run, 24, "Gather"));

  // Arrow down to the Forest and harvest it, then A and W round to the Quarry.
  await page.keyboard.press("ArrowDown");
  await expect(cursor).toHaveText(describeTile(run, 31, "Gather"));
  await page.keyboard.press("Enter");
  run = act(run, 31, "Gather");
  await expectStock(page, run);
  await page.keyboard.press("a");
  await page.keyboard.press("w");
  await expect(cursor).toHaveText(describeTile(run, 23, "Gather"));
  await page.keyboard.press("Space");
  run = act(run, 23, "Gather");
  await expectStock(page, run);

  for (const [key, name] of [["2", "Palisade"], ["4", "Brazier"], ["1", "Explore"], ["3", "Watchtower"]]) {
    await page.keyboard.press(key);
    await expect(island.tool(name)).toHaveAttribute("aria-pressed", "true");
  }
  await page.keyboard.press("Enter");
  run = act(run, 23, "Watchtower");
  expect(run.tiles[23].structure.kind).toBe("Watchtower");
  await expectStock(page, run);

  // A tool picked with the mouse gives focus back, so Space still acts on the cursor tile.
  await island.tool("Palisade").click();
  await expect(island.tool("Palisade")).not.toBeFocused();
  for (const key of ["s", "d"]) await page.keyboard.press(key);
  await page.keyboard.press("Space");
  run = act(run, 31, "Palisade");
  expect(run.tiles[31].structure.kind).toBe("Palisade");
  await expectStock(page, run);
  // The cursor stops at the shore, and the arrow keys never scroll the page.
  for (let press = 0; press < 9; press++) await page.keyboard.press("ArrowRight");
  await expect(cursor).toHaveText(describeTile(run, 34, "Palisade"));
  expect(await page.evaluate(() => scrollX + scrollY)).toBe(0);

  await page.keyboard.press("e");
  run = endDay(run);
  await expect(phase(page)).toHaveText("Nightfall 1 of 5");
  // Night ignores the tools and End Day.
  await page.keyboard.press("2");
  await page.keyboard.press("e");
  await page.keyboard.press("Enter");
  run = await island.sleep(run);
  await expect(phase(page)).toHaveText(`Daylight 2 of 5`);
  await expectStock(page, run);
});

test("holding Enter acts once: auto-repeat does not spend a second action", async ({ page, island: _, hasTouch }) => {
  test.skip(hasTouch, "a phone has no keyboard");
  let run = createIsland(seed);
  // Tile 16 is a Fog Forest: without the guard, one held Enter explores it and then harvests it.
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowLeft");
  await expect(status(page, "Cursor tile")).toHaveText(describeTile(run, 16, "Gather"));
  // Playwright marks every keydown after the first, before the keyup, as a repeat.
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  run = act(run, 16, "Gather");
  await expectStock(page, run);
});

test("a lost Run opens a result that Escape cannot put away, with its scorecard, Replay, New Seed, a Copy and WhatsApp Share Card and a link back to the Catalog", async ({ page, island, context, origin, activate }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  const endDayButton = page.getByRole("button", { name: "End Day" });
  // Undefended, the Campfire loses 2 health on Night 1 and goes out on Night 2.
  await island.press(17);
  let run = act(createIsland(seed), 17, "Gather");
  await activate(endDayButton);
  run = await island.sleep(endDay(run));
  await expect(status(page, "Campfire")).toHaveText("1/3");
  await activate(endDayButton);
  run = await island.sleep(endDay(run));
  expect(run).toMatchObject({ phase: "Defeat", result: { relics: 1, nightsSurvived: 1, structures: 0, score: 150 } });

  const result = page.getByRole("dialog");
  await expect(result.getByRole("heading", { name: "Defeat" })).toBeVisible();
  await expect(result).toContainText("The Campfire went out on Night 2.");
  await expect(result.getByRole("definition")).toHaveText(["1/5", "1", "0", "0/3", "150"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize().width);

  const card = formatShareCard({ title: "Sunset Claim", seed, metrics: shareMetrics(run), url: page.url() });
  expect(card.split("\n")).toEqual([
    "Sunset Claim", "Seed: ember", "Defeat on Night 2", "Nights survived: 1/5", "Relics: 1",
    "Structures standing: 0", "Campfire: 0/3", "Score: 150", `${origin}sunset-claim/?seed=ember`,
  ]);
  await activate(result.getByRole("button", { name: "Copy Share Card" }));
  await expect(result.getByText("Share Card copied.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(card);
  const whatsapp = result.getByRole("link", { name: "Share on WhatsApp" });
  await expect(whatsapp).toHaveAttribute("href", `https://wa.me/?text=${encodeURIComponent(card)}`);
  await expect(whatsapp).toHaveAttribute("target", "_blank");

  // The result holds the Run's only scorecard and Share Card. A browser lets a second Escape close a
  // dialog without asking, so the result opens again while the Run is still over.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(result.getByRole("button", { name: "Copy Share Card" })).toBeVisible();
  await expect(whatsapp).toBeVisible();
  // The modal result makes the Run HUD inert, so it carries its own way back to the Catalog.
  const reachable = await page.evaluate(() => [...document.querySelectorAll('a[href="/"]')].some(link => {
    const box = link.getBoundingClientRect();
    return link.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  }));
  expect(reachable).toBe(true);
  await expect(result.getByRole("link", { name: "Back to Catalog" })).toHaveAttribute("href", "/");

  // Replay keeps the Seed and its island. New Seed deals another.
  await activate(result.getByRole("button", { name: "Replay" }));
  await expect(result).toBeHidden();
  await expect(status(page, "Seed")).toHaveText(seed);
  await expectStock(page, createIsland(seed));
  await expect(phase(page)).toHaveText("Daylight 1 of 5");
  await activate(page.getByRole("group", { name: "Run controls" }).getByRole("button", { name: "New Seed" }));
  const fresh = await expectFreshSeed(page, seed);
  await expectStock(page, createIsland(fresh));
});

test.describe("with the Vote API answering", () => {
  test.use({ voteApi: true });

  test("the result of a lost Run takes a Vote on Sunset Claim", async ({ page, island, activate }) => {
    // Undefended, the Campfire goes out on Night 2.
    let run = createIsland(seed);
    for (const _ of [1, 2]) {
      await activate(page.getByRole("button", { name: "End Day" }));
      run = await island.sleep(endDay(run));
    }
    expect(run.phase).toBe("Defeat");
    const result = page.getByRole("dialog");
    await expect(result.getByRole("heading", { name: "Defeat" })).toBeVisible();
    await island.expectRunEndVote(activate);
    await expect(result.getByRole("group", { name: "Vote on Sunset Claim" })).toBeInViewport({ ratio: 1 });
  });
});

test("a command sounds a cue, Mute silences it, and the Catalog link leaves the Run", async ({ page, island, origin, activate }) => {
  const tones = () => page.evaluate(() => window.tones.length);
  const mute = page.getByRole("button", { name: "Mute", exact: true });
  await island.press(31);
  await expect(status(page, "Wood")).toHaveText("3");
  await expect.poll(tones).toBe(2);
  // The Slice Kit's pluck is a triangle wave. Picking a tool plucks once.
  await island.pick("Palisade");
  await expect.poll(() => page.evaluate(() => window.tones.at(-1))).toBe("triangle");
  await expect.poll(tones).toBe(3);

  await activate(mute);
  await expect(page.getByRole("button", { name: "Unmute" })).toBeVisible();
  await island.pick("Explore");
  await island.press(23);
  await expect(status(page, "Stone")).toHaveText("2");
  expect(await tones()).toBe(3);

  const catalog = page.getByRole("link", { name: "Back to Catalog" });
  await expect(catalog).toHaveText("← Catalog");
  await activate(catalog);
  await expect(page).toHaveURL(origin);
  await expect(page.getByRole("heading", { name: "Game Catalog" })).toBeVisible();
});
