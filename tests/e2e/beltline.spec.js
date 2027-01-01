import { expect, expectFreshSeed, expectScreenToStayOpen, test } from "./browser.js";
import { mockRunEndVote } from "./vote-api.js";
import { beltTileCenter as center } from "../../scripts/playwright-game-input.js";

test.beforeEach(async ({ page, origin }) => {
  // Every synth cue starts one oscillator, so the frequencies started are the cues heard.
  await page.addInitScript(() => {
    window.tones = [];
    const { start } = OscillatorNode.prototype;
    OscillatorNode.prototype.start = function (...args) {
      window.tones.push(this.frequency.value);
      return start.apply(this, args);
    };
  });
  // These tests count synthesized Cues, so they play the pre-ADR 0005 audio. The Sampled Cue path has its own test.
  await page.goto(`${origin}beltline/?seed=first+snow&audio=classic`);
  await expect(page.getByRole("heading", { name: "Beltline" })).toBeVisible();
});

// The Hub covers tiles (11, 7) to (12, 8). On the Seed "first snow", (14, 5) is an Iron Ore Vein
// and (7, 7) is an Obstacle.
const ironVein = [14, 5];
const tones = page => page.evaluate(() => window.tones);

function readouts(page) {
  const tile = page.getByRole("status", { name: "Tile" });
  return {
    tile,
    progress: page.getByRole("status", { name: "Contract progress" }),
    async at(x, y) {
      await page.mouse.move(...center(x, y));
      return tile;
    },
    // The same on a paused clock, where the readout waits for the next frame to catch up with the pointer.
    async inspect(x, y) {
      await page.mouse.move(...center(x, y));
      await stepFrames(page, 1);
      return tile;
    },
  };
}

// Picks a building by hotkey, turns the next one clockwise `turns` times and places it on each tile.
async function build(page, hotkey, turns, tiles) {
  await page.keyboard.press(hotkey);
  // Turn over open ground, where R cannot reach a placed building.
  await page.mouse.move(...center(8, 11));
  for (let i = 0; i < turns; i++) await page.keyboard.press("r");
  for (const [x, y] of tiles) await page.mouse.click(...center(x, y));
}

// Turns the building already on a tile clockwise `turns` times.
async function turn(page, [x, y], turns) {
  await page.mouse.move(...center(x, y));
  for (let i = 0; i < turns; i++) await page.keyboard.press("r");
}

// The brush faces east on load and R turns it clockwise. This remembers where it faces, so a
// build can name the side its buildings face instead of counting turns.
function brush(page) {
  const facings = ["north", "east", "south", "west"];
  let facing = "east";
  return async (hotkey, dir, tiles) => {
    const turns = (facings.indexOf(dir) - facings.indexOf(facing) + 4) % 4;
    facing = dir;
    await build(page, hotkey, turns, tiles);
  };
}

async function demolish(page, tiles) {
  for (const [x, y] of tiles) await page.mouse.click(...center(x, y), { button: "right" });
}

// Starts the page over on a clock the test steps by hand: each simulated second is exactly sixty
// ticks at 1× speed, and nothing moves between steps.
async function pauseClock(page, origin) {
  await page.clock.install();
  await page.goto(`${origin}beltline/?seed=first+snow&audio=classic`);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
}

// Moves a paused clock on by whole frames. Playwright's clock runs one frame every 16 ms.
const stepFrames = (page, count) => page.clock.runFor(count * 16);

// Sample the left edge of one tile at the desktop grid's initial 40 px per tile.
async function hoverOutline(page, x, y) {
  const point = center(x, y);
  await page.mouse.move(...point);
  await stepFrames(page, 1);
  return page.getByLabel("Factory grid").evaluate((canvas, [cx, cy]) =>
    Array.from(canvas.getContext("2d").getImageData(cx - 19, cy, 1, 1).data), point);
}

// The time left on the current Contract, in seconds.
async function secondsLeft(page) {
  const [minutes, seconds] = (await page.getByRole("status", { name: "Time left" }).textContent()).split(":");
  return minutes * 60 + Number(seconds);
}

// Drags the Belt from the first tile through each corner in one press.
async function paint(page, ...corners) {
  await page.keyboard.press("2");
  await page.mouse.move(...center(...corners[0]));
  await page.mouse.down();
  for (const corner of corners.slice(1)) await page.mouse.move(...center(...corner), { steps: 6 });
  await page.mouse.up();
}

test("the checklist ticks after a settled build without advancing the clock", async ({ page, origin }) => {
  await pauseClock(page, origin);
  await page.mouse.click(...center(...ironVein));
  const step = page.getByRole("list", { name: "Tutorial Checklist" }).getByRole("listitem").filter({ hasText: "Extractor on Iron Ore" });
  expect(await step.textContent()).toBe("Extractor on Iron OreDone");
});

test("the first hint stays on setup when the player builds a Processor first", async ({ page }) => {
  await expect(page.getByRole("status", { name: "Contract progress" })).toHaveText("0 / 72 Iron Plates");
  await page.keyboard.press("4");
  await page.mouse.click(780, 380);
  await expect(page.getByRole("status", { name: "Tile" })).toHaveText("Iron Plate Processor facing east");
  await expect(page.getByRole("status", { name: "Hint" })).not.toHaveText(/^4\/4/);
  await expect(page.getByRole("status", { name: "Hint" })).toContainText("Pick Extractor (1)");
});

test("the untouched grid stays centered after resizing a Run", async ({ page }) => {
  const tile = page.getByRole("status", { name: "Tile" });
  await page.mouse.move(640, 400);
  await expect(tile).toHaveText("Hub");
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(page.getByLabel("Factory grid")).toHaveCSS("width", "1024px");
  await page.mouse.move(512, 384);
  await expect(tile).toHaveText("Hub");
});

test("the narrow-laptop Recipe toolbar shows names and ingredients", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.reload();
  const recipes = page.getByRole("toolbar", { name: "Recipes" });
  await expect(recipes.getByText("Power Core", { exact: true })).toBeVisible();
  await expect(recipes.getByText("1 Circuit + 1 Iron Plate + 2 Coal", { exact: true })).toBeVisible();
});

test("the First-Run Checklist tracks each step until the Hub receives an Iron Plate", async ({ page, origin }) => {
  await pauseClock(page, origin);
  const checklist = page.getByRole("list", { name: "Tutorial Checklist" });
  const steps = checklist.getByRole("listitem");
  const labels = ["Extractor on Iron Ore", "Belt it to a Processor", "Processor on Iron Plate", "Belt plates to the Hub"];
  const expectSteps = states => expect(steps).toHaveText(labels.map((label, index) => `${label}${states[index]}`));
  await expect(checklist).toBeVisible();
  await expectSteps(["Pending", "Pending", "Pending", "Pending"]);
  const contract = await page.getByRole("region", { name: "Beltline" }).boundingBox();
  expect(contract.x + contract.width).toBeLessThan(center(0, 0)[0] - 20);

  await page.mouse.click(...center(11, 7)); // The Hub rejects the placement.
  await stepFrames(page, 120);
  expect(await secondsLeft(page)).toBe(150);

  const place = brush(page);
  await place("4", "west", [[14, 7]]);
  await stepFrames(page, 1);
  await expectSteps(["Pending", "Pending", "Done", "Pending"]);

  await place("1", "south", [ironVein]);
  await stepFrames(page, 1);
  await expectSteps(["Done", "Pending", "Done", "Pending"]);

  await paint(page, [14, 6], [14, 7]);
  await stepFrames(page, 100);
  await expectSteps(["Done", "Done", "Done", "Pending"]);
  await expect(page.getByRole("status", { name: "Hint" })).toContainText("Keep the line running into the Hub");
  expect(await secondsLeft(page)).toBeLessThan(150);

  await stepFrames(page, 120);
  await expectSteps(["Done", "Done", "Done", "Pending"]);
  await paint(page, [13, 7], [12, 7]);
  await stepFrames(page, 20);
  await expect(readouts(page).progress).toHaveText("1 / 72 Iron Plates");
  await expect(checklist).toBeHidden();
  await expect(page.getByText("Belt plates to the Hub", { exact: true }).locator("..")).toHaveText("Belt plates to the HubDone");
  await expect(page.locator('[aria-live="polite"]').getByText("Belt plates to the Hub: done.")).toBeVisible();

  await page.getByRole("group", { name: "Run controls" }).getByRole("button", { name: "Replay" }).click();
  await stepFrames(page, 1);
  await expectSteps(["Pending", "Pending", "Pending", "Pending"]);
  expect(await secondsLeft(page)).toBe(150);
});

test("the Ore Vein legend names the three ores on the grid", async ({ page }) => {
  const legend = page.getByRole("list", { name: "Ore Veins" });
  await expect(legend.getByRole("listitem")).toHaveText(["Iron Ore", "Copper Ore", "Coal"]);
  const { at } = readouts(page);
  await expect(await at(...ironVein)).toContainText("Iron Ore Vein");
  await expect(await at(14, 13)).toContainText("Copper Ore Vein");
  await expect(await at(2, 13)).toContainText("Coal Vein");
});

test.describe("on a narrow laptop", () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test.beforeEach(async ({ page, origin }) => {
    // Seed 108 has a distinctive 67-ore Iron Ore Vein at the right edge, tile (23, 4).
    await page.goto(`${origin}beltline/?seed=108&audio=classic`);
    await expect(readouts(page).progress).toHaveText("0 / 72 Iron Plates");
  });

  async function buildOnRightEdge(page, x, y) {
    const { tile } = readouts(page);
    await page.mouse.move(x, y);
    await expect(tile).toHaveText("Iron Ore Vein, 67 left");
    await page.keyboard.press("2");
    await page.mouse.click(x, y);
    await expect(tile).toHaveText("Belt facing east on Iron Ore Vein, 67 left");
  }

  test("the Recipe toolbar leaves the grid's rightmost tile buildable", async ({ page }) => {
    await buildOnRightEdge(page, 849, 281);
  });

  test("the grid fits beside the Recipe toolbar with larger text", async ({ page }) => {
    await page.addStyleTag({ content: ":root { font-size: 20px; }" });
    await page.getByRole("button", { name: "Replay", exact: true }).click();
    await page.evaluate(() => new Promise(done => requestAnimationFrame(done)));
    await buildOnRightEdge(page, 812, 293);
  });

  test("the Recipe toolbar leaves the rightmost tile buildable after text grows during a Run", async ({ page }) => {
    await page.addStyleTag({ content: ":root { font-size: 20px; }" });
    await buildOnRightEdge(page, 812, 293);
  });

  test("Run controls leave the side panels readable at larger text", async ({ page }) => {
    await page.addStyleTag({ content: ":root { font-size: 20px; }" });
    const hud = await page.getByRole("group", { name: "Run controls" }).boundingBox();
    const contract = await page.getByRole("region", { name: "Beltline" }).boundingBox();
    const legend = await page.getByRole("heading", { name: "Ore Veins" }).boundingBox();
    expect(Math.min(contract.y, legend.y)).toBeGreaterThan(hud.y + hud.height);
  });
});

test("the Seed lays out the same grid around the central Hub on every load", async ({ page }) => {
  const { at } = readouts(page);
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("first snow");
  for (const [x, y] of [[11, 7], [12, 7], [11, 8], [12, 8]]) await expect(await at(x, y)).toHaveText("Hub");
  for (const [x, y] of [[10, 7], [13, 8], [11, 6], [12, 9]]) await expect(await at(x, y)).toHaveText("Open ground");
  await expect(await at(...ironVein)).toHaveText("Iron Ore Vein, 71 left");

  await page.reload();
  await expect(await at(...ironVein)).toHaveText("Iron Ore Vein, 71 left");
});

test("nothing can be built on an Obstacle", async ({ page }) => {
  const { at } = readouts(page);
  await expect(await at(7, 7)).toHaveText("Obstacle");
  await build(page, "2", 0, [[7, 7], [6, 7]]);
  await expect(await at(7, 7)).toHaveText("Obstacle");
  await expect(await at(6, 7)).toHaveText("Belt facing east");
});

test.describe("on a HiDPI display", () => {
  test.use({ deviceScaleFactor: 2 });

  test("the canvas fills the viewport at two device pixels per CSS pixel", async ({ page }) => {
    const canvas = page.getByLabel("Factory grid");
    await expect(canvas).toHaveJSProperty("width", 2560);
    await expect(canvas).toHaveJSProperty("height", 1600);
    expect(await canvas.boundingBox()).toEqual({ x: 0, y: 0, width: 1280, height: 800 });
  });
});

test("hotkeys 1 to 5 and the palette each pick one of the five buildings", async ({ page }) => {
  const palette = page.getByRole("toolbar", { name: "Buildings" });
  const names = ["Extractor", "Belt", "Splitter", "Processor", "Overclock Beacon"];
  const pressed = () => palette.getByRole("button", { pressed: true });
  await expect(palette.getByRole("button")).toHaveText(names.map((name, i) => `${name}${i + 1}`));
  await expect(pressed()).toHaveAccessibleName("Extractor");

  for (const [i, name] of [...names.entries()].reverse()) {
    await page.keyboard.press(String(i + 1));
    await expect(pressed()).toHaveAccessibleName(name);
  }
  for (const name of names) {
    const button = palette.getByRole("button", { name, exact: true });
    await button.click();
    await expect(pressed()).toHaveAccessibleName(name);
    // A mouse click must not leave focus on the button, or Space and Enter would press it again.
    await expect(button).not.toBeFocused();
  }
  // Holding a building hotkey leaves the next building selection in place.
  await page.keyboard.down("2");
  await page.keyboard.press("4");
  await page.keyboard.down("2");
  await page.keyboard.up("2");
  await expect(pressed()).toHaveAccessibleName("Processor");
});

test("a held shortcut does not override a later palette click", async ({ page }) => {
  const extractor = page.getByRole("button", { name: "Extractor", exact: true });
  await page.keyboard.down("2");
  await extractor.click();
  await page.keyboard.down("2");
  await page.keyboard.up("2");
  await expect(extractor).toHaveAttribute("aria-pressed", "true");
});

test("an Extractor, a drag-painted Belt line and a Processor deliver Iron Plates to the Hub", async ({ page }) => {
  const { at, progress } = readouts(page);
  await expect(progress).toHaveText("0 / 72 Iron Plates");

  // R turns the next building: the Extractor faces south, then the Processor faces west into the Hub.
  await build(page, "1", 1, [ironVein]);
  await expect(await at(...ironVein)).toHaveText("Extractor facing south on Iron Ore Vein, 71 left");
  await build(page, "4", 1, [[13, 7]]);
  await expect(await at(13, 7)).toHaveText("Iron Plate Processor facing west");

  // One drag down from under the Extractor and round the corner into the Processor.
  await paint(page, [14, 6], [14, 7], [13, 7]);
  await expect(await at(14, 6)).toHaveText("Belt facing south");
  await expect(await at(14, 7)).toHaveText("Belt facing west");
  await expect(await at(13, 7)).toHaveText("Iron Plate Processor facing west");

  await expect(progress).toHaveText("1 / 72 Iron Plates", { timeout: 10_000 });
  // The Extractor outpaces the Processor, so it may be waiting on the Belt when the pointer reads it.
  await expect(await at(...ironVein)).toHaveText(
    /^Extractor facing south(, congested)? on Iron Ore Vein, (\d|[1-6]\d) left$/,
  );
});

test("the Recipes toolbar and E switch what a Processor crafts", async ({ page }) => {
  const { at } = readouts(page);
  const recipes = page.getByRole("toolbar", { name: "Recipes" });
  const pressed = toolbar => toolbar.getByRole("button", { pressed: true });
  const names = [
    "Iron Plate: 1 Iron Ore",
    "Copper Wire: 1 Copper Ore",
    "Circuit: 1 Iron Plate + 2 Copper Wire",
    "Power Core: 1 Circuit + 1 Iron Plate + 2 Coal",
  ];
  await expect(recipes.getByRole("button")).toHaveCount(names.length);
  for (const [i, name] of names.entries()) await expect(recipes.getByRole("button").nth(i)).toHaveAccessibleName(name);
  await expect(pressed(recipes)).toHaveAccessibleName(/^Iron Plate/);

  // Picking a Recipe picks the Processor with it, and the next Processor placed crafts that Item.
  const circuit = recipes.getByRole("button", { name: /^Circuit/ });
  await circuit.click();
  await expect(circuit).not.toBeFocused();
  await expect(pressed(recipes)).toHaveAccessibleName(/^Circuit/);
  await expect(pressed(page.getByRole("toolbar", { name: "Buildings" }))).toHaveAccessibleName("Processor");
  await page.mouse.click(...center(6, 8));
  await expect(await at(6, 8)).toHaveText("Circuit Processor facing east");

  // With another Recipe picked, a click on the placed Processor refits it.
  await recipes.getByRole("button", { name: /^Power Core/ }).click();
  await page.mouse.click(...center(6, 8));
  await expect(await at(6, 8)).toHaveText("Power Core Processor facing east");

  // E steps the Processor under the pointer through the Recipes and leaves the brush alone.
  for (const name of ["Iron Plate", "Copper Wire", "Circuit"]) {
    await page.keyboard.press("e");
    await expect(await at(6, 8)).toHaveText(`${name} Processor facing east`);
  }
  await expect(pressed(recipes)).toHaveAccessibleName(/^Power Core/);

  // Over open ground, E steps the brush's Recipe instead.
  await at(6, 10);
  await page.keyboard.press("e");
  await expect(pressed(recipes)).toHaveAccessibleName(/^Iron Plate/);
  await page.mouse.click(...center(6, 10));
  await expect(await at(6, 10)).toHaveText("Iron Plate Processor facing east");
  await expect(await at(6, 8)).toHaveText("Circuit Processor facing east");
});

test("Space and the speed toggle double the simulation, and an unfilled Contract 1 ends the Run out of time", async ({ page, origin }) => {
  test.setTimeout(90_000);
  await pauseClock(page, origin);
  const speed = page.getByRole("button", { name: "2× speed" });
  await expect(speed).toHaveAttribute("aria-pressed", "false");

  const start = await secondsLeft(page);
  await page.clock.runFor(2000);
  expect(await secondsLeft(page)).toBe(start);
  await build(page, "2", 0, [[6, 10]]);
  await page.clock.runFor(10_000);
  const atNormalSpeed = start - await secondsLeft(page);
  expect(atNormalSpeed).toBeGreaterThanOrEqual(9);
  expect(atNormalSpeed).toBeLessThanOrEqual(11);

  await page.keyboard.press("Space");
  await expect(speed).toHaveAttribute("aria-pressed", "true");
  await page.clock.runFor(10_000);
  const atDoubleSpeed = start - atNormalSpeed - await secondsLeft(page);
  expect(atDoubleSpeed).toBeGreaterThanOrEqual(19);
  expect(atDoubleSpeed).toBeLessThanOrEqual(21);

  // The toggle is a button too. A mouse click leaves no focus on it for the next Space to press.
  await speed.click();
  await expect(speed).toHaveAttribute("aria-pressed", "false");
  await expect(speed).not.toBeFocused();
  await page.keyboard.press("Space");
  await expect(speed).toHaveAttribute("aria-pressed", "true");

  // Contract 1 allows 2:30 and the lone Belt delivers nothing, so the rest of it runs out in about a minute at 2×.
  await page.clock.runFor(61_000);
  const result = page.getByRole("dialog", { name: "Out of time" });
  await expect(result).toBeVisible();
  await expect(result).toContainText(
    "Contract 1 fell due. 0 of 3 Contracts cleared in 2:30 with 100% of the ore still in the veins.",
  );
  const card = new URL(await result.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href"));
  expect(card.searchParams.get("text")).toBe([
    "Beltline", "Seed: first snow", "Out of time: 0/3 Contracts", "Time: 2:30", "Ore left: 100%",
    `${origin}beltline/?seed=first+snow`,
  ].join("\n"));

  // A new Run starts back at 1× speed with the full deadline.
  await result.getByRole("button", { name: "Replay" }).click();
  await expect(result).toBeHidden();
  await expect(speed).toHaveAttribute("aria-pressed", "false");
  await page.clock.runFor(100);
  expect(await secondsLeft(page)).toBe(150);
});

test("placing, a stalled Extractor and the Mute toggle are heard through the Slice Kit's synth", async ({ page }) => {
  const mute = page.getByRole("button", { name: "Mute", exact: true });
  const unmute = page.getByRole("button", { name: "Unmute" });
  // Each Belt placed sounds the 520 Hz placement cue.
  await build(page, "2", 0, [[5, 0]]);
  await expect.poll(() => tones(page)).toEqual([520]);

  await mute.click();
  await expect(unmute).toBeVisible();
  await page.mouse.click(...center(6, 0));
  await unmute.click();
  await page.mouse.click(...center(7, 0));
  // Two cues for three Belts: the one placed while muted made no sound.
  await expect.poll(() => tones(page)).toEqual([520, 520]);
  for (const x of [5, 6, 7]) await expect(await readouts(page).at(x, 0)).toHaveText("Belt facing east");

  // An Extractor with nowhere to push its ore stalls five seconds in, and the 233 Hz alert sounds once.
  await build(page, "1", 0, [ironVein]);
  await page.keyboard.press("Space");
  await expect(await readouts(page).at(...ironVein)).toHaveText(
    "Extractor facing east, stalled on Iron Ore Vein, 70 left", { timeout: 10_000 },
  );
  await expect.poll(() => tones(page)).toEqual([520, 520, 520, 233]);

  // The mute choice outlives the page.
  await mute.click();
  await page.reload();
  await expect(unmute).toBeVisible();
});

test("an Overclock Beacon fed Coal lights up and boosts the Extractor beside it", async ({ page }) => {
  const { at } = readouts(page);
  // On the Seed "first snow", (4, 13) and (5, 13) are Coal Veins. The Beacon goes under the first,
  // which puts the second one tile away on the diagonal.
  await build(page, "5", 0, [[4, 14]]);
  await expect(await at(4, 14)).toHaveText("Overclock Beacon, unlit, 0 of 3 Coal in its tank");
  await expect(await at(5, 13)).toHaveText("Coal Vein, 77 left");

  // One Extractor faces south into the Beacon and fuels it. The other has nowhere to push its Coal.
  await build(page, "1", 1, [[4, 13], [5, 13]]);
  await expect(await at(4, 14)).toHaveText(/^Overclock Beacon, lit, [0-3] of 3 Coal in its tank$/, { timeout: 10_000 });
  await expect(await at(5, 13)).toHaveText(/^Extractor facing south, boosted(, congested|, stalled)? on Coal Vein, \d+ left$/);
});

test("a factory rebuilt for each Contract wins the Run, and its result shares and replays the Seed", async ({ page, context, origin }) => {
  test.setTimeout(120_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // This is the reference factory of src/beltline/sim.test.ts, built through the UI. The clock stands
  // still while each Contract's factory goes up, so the Run lasts as long as its production.
  await pauseClock(page, origin);
  const { at, inspect, progress } = readouts(page);
  const title = page.locator(".contract-title");
  const recipes = page.getByRole("toolbar", { name: "Recipes" });
  const recipe = name => recipes.getByRole("button", { name: new RegExp(`^${name}`) });
  const speed = page.getByRole("button", { name: "2× speed" });
  const result = page.getByRole("dialog", { name: "Victory" });
  const place = brush(page);
  // Runs the factory a simulated second at a time until the Contract is cleared, for as long as its deadline allows.
  const produce = async cleared => {
    for (let left = await secondsLeft(page); left >= 0 && !await cleared(); left--) await page.clock.runFor(1000);
    expect(await cleared()).toBe(true);
  };
  const begun = contract => async () => await title.textContent() === contract;

  // Contract 1: two Iron Ore lines, each through its own Iron Plate Processor on the Hub's east face.
  await expect(title).toHaveText("Contract 1");
  await place("1", "south", [ironVein, [15, 5]]);
  await place("4", "west", [[13, 7], [13, 8]]);
  await paint(page, [14, 6], [14, 7], [13, 7]);
  await paint(page, [15, 6], [15, 8], [13, 8]);
  await produce(begun("Contract 2"));
  await expect(progress).toHaveText("0 / 36 Copper Wire · 0 / 18 Circuits");
  // The delivery chime is 880 Hz. Clearing a Contract adds a 660 Hz and 990 Hz pair.
  expect(await tones(page)).toEqual(expect.arrayContaining([880, 990]));

  // Contract 2: both ore lines now feed the lower Processor, which turns south into a Splitter.
  // The Splitter hands plates to a Circuit Processor and to the Belt under the Hub, which also carries
  // the Circuits in. One Copper Wire line feeds the Circuit Processor and a second runs straight into the Hub.
  await turn(page, [14, 7], 3);
  await turn(page, [13, 8], 3);
  await place("3", "south", [[13, 9]]);
  await recipe("Circuit").click();
  await place("4", "west", [[13, 10]]);
  await paint(page, [12, 10], [12, 8]);
  await recipe("Copper Wire").click();
  await place("4", "west", [[14, 10]]);
  await place("1", "north", [[14, 13]]);
  await paint(page, [14, 12], [14, 10]);
  await place("4", "north", [[11, 9]]);
  await place("1", "south", [[15, 13]]);
  await paint(page, [15, 14], [11, 14], [11, 9]);
  await expect(await inspect(13, 9)).toHaveText("Splitter facing south");
  await expect(await inspect(13, 10)).toHaveText("Circuit Processor facing west");
  await expect(await inspect(14, 10)).toHaveText("Copper Wire Processor facing west");
  await expect(await inspect(11, 9)).toHaveText("Copper Wire Processor facing north");
  await produce(begun("Contract 3"));
  await expect(progress).toHaveText("0 / 18 Power Cores");

  // Contract 3 builds a line of its own for each thing a Power Core takes, and each opens a fresh Ore Vein.
  // The Power Core Processor replaces the Copper Wire Processor under the Hub, and a new Circuit Processor
  // beside it takes over the Belt that carried Circuits in. A Belt in the Splitter's place brings it plates.
  await demolish(page, [[11, 9]]);
  await recipe("Power Core").click();
  await place("4", "north", [[11, 9]]);
  await demolish(page, [[12, 9]]);
  await recipe("Circuit").click();
  await place("4", "west", [[12, 9]]);
  await demolish(page, [[13, 9]]);
  await place("2", "west", [[13, 9]]);
  // Copper Wire: the old Circuit Processor and its wire line come out, and a new line runs in along their row.
  await demolish(page, [[13, 10], [12, 10], [14, 10], [14, 11]]);
  await place("1", "north", [[17, 13]]);
  await recipe("Copper Wire").click();
  await place("4", "north", [[17, 12]]);
  await paint(page, [17, 11], [17, 10], [12, 10], [12, 9]);
  // Iron Ore for the Circuits' plates joins the Belt the first two veins feed, which are all but spent.
  await place("1", "east", [[15, 4]]);
  await paint(page, [16, 4], [16, 8], [15, 8]);
  // Coal comes up from the south-west along the end of the Belt that brought Copper Ore to the Hub.
  await demolish(page, [[11, 10], [11, 11]]);
  await place("1", "north", [[5, 13]]);
  await paint(page, [5, 12], [5, 10], [11, 10], [11, 9]);
  // Iron Plates for the Power Cores come in from the north-west.
  await place("1", "south", [[3, 5]]);
  await recipe("Iron Plate").click();
  await place("4", "south", [[3, 6]]);
  await paint(page, [3, 7], [3, 9], [11, 9]);
  await expect(await inspect(11, 9)).toHaveText("Power Core Processor facing north");
  await expect(await inspect(12, 9)).toHaveText("Circuit Processor facing west");
  await expect(await inspect(13, 9)).toHaveText("Belt facing west");
  await expect(await inspect(14, 11)).toHaveText("Open ground");
  await expect(await inspect(17, 12)).toHaveText("Copper Wire Processor facing north");
  await expect(await inspect(3, 6)).toHaveText("Iron Plate Processor facing south");
  await produce(() => result.isVisible());

  await page.clock.resume();
  await expect(progress).toHaveText("18 / 18 Power Cores");
  expect(await tones(page)).toContain(1320);
  const detail = await result.locator(".detail").textContent();
  // The sim's reference factory takes 2:52 with its builds landing in no time. This test
  // advances a whole second at a time while the factory runs, so later builds can land slightly later.
  const [, time, ore] = detail.match(/^All 3 Contracts cleared in (2:5[0-6]) with (7\d)% of the ore still in the veins\.$/);

  // The Share Card carries the scorecard and a link that opens the same Seed.
  const card = [
    "Beltline", "Seed: first snow", "Victory: 3/3 Contracts", `Time: ${time}`, `Ore left: ${ore}%`,
    `${origin}beltline/?seed=first+snow`,
  ].join("\n");
  await result.getByRole("button", { name: "Copy Share Card" }).click();
  await expect(result.getByRole("status", { name: "Share Card status" })).toHaveText("Share Card copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(card);
  const whatsapp = new URL(await result.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href"));
  expect(whatsapp.searchParams.get("text")).toBe(card);

  // Replay keeps the Seed and clears the factory. New Seed lays out a different grid.
  await result.getByRole("button", { name: "Replay" }).click();
  await expect(result).toBeHidden();
  await expect(title).toHaveText("Contract 1");
  await expect(progress).toHaveText("0 / 72 Iron Plates");
  await expect(speed).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("first snow");
  await expect(await at(14, 6)).toHaveText("Open ground");
  await expect(await at(...ironVein)).toHaveText("Iron Ore Vein, 71 left");

  await page.getByRole("group", { name: "Run controls" }).getByRole("button", { name: "New Seed" }).click();
  await expectFreshSeed(page, "first snow");
  await expect(await at(...ironVein)).not.toHaveText("Iron Ore Vein, 71 left");
});

test("a Belt drag released over the HUD still reaches the pointer and then stops painting", async ({ page }) => {
  const { at } = readouts(page);
  const replay = await page.getByRole("button", { name: "Replay" }).boundingBox();
  // The HUD's Replay button sits above column 15, just off the top of the grid.
  const overReplay = [replay.x + replay.width / 2, replay.y + replay.height / 2];

  await page.keyboard.press("2");
  await at(5, 0);
  await page.mouse.down();
  await page.mouse.move(...center(15, 0), { steps: 5 });
  await page.mouse.move(...overReplay, { steps: 3 });
  await page.mouse.up();
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("first snow");

  await page.mouse.move(...center(5, 3));
  await page.mouse.move(...center(8, 3), { steps: 3 });
  for (const x of [5, 8]) await expect(await at(x, 3)).toHaveText("Open ground");
  for (const x of [5, 10, 14]) await expect(await at(x, 0)).toHaveText("Belt facing east");
  await expect(await at(15, 0)).toHaveText("Belt facing north");
});

test("R rotates a placed building and right-click demolishes without opening the browser menu", async ({ page }) => {
  const { at } = readouts(page);
  await page.evaluate(() => {
    window.menusPrevented = [];
    window.addEventListener("contextmenu", event => window.menusPrevented.push(event.defaultPrevented));
  });

  await paint(page, [6, 8], [8, 8]);
  for (const x of [6, 7, 8]) await expect(await at(x, 8)).toHaveText("Belt facing east");

  await at(7, 8);
  await page.keyboard.press("r");
  await expect(await at(7, 8)).toHaveText("Belt facing south");
  await expect(await at(6, 8)).toHaveText("Belt facing east");

  await page.mouse.click(...center(7, 8), { button: "right" });
  await expect(await at(7, 8)).toHaveText("Open ground");
  await expect(await at(8, 8)).toHaveText("Belt facing east");
  expect(await page.evaluate(() => window.menusPrevented)).toEqual([true]);

  // Holding the right button and dragging clears every building the pointer crosses.
  await at(8, 8);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(...center(6, 8), { steps: 6 });
  await page.mouse.up({ button: "right" });
  for (const x of [6, 7, 8]) await expect(await at(x, 8)).toHaveText("Open ground");
});

test("the wheel zooms about the pointer, and keys or a middle-drag pan the grid", async ({ page, origin }) => {
  // The keyboard pan covers 700 px a second and nothing stops the camera, so the 80 px Hub passes under
  // the pointer in about 115 ms. The clock stands still and the test steps the pan a frame at a time.
  await pauseClock(page, origin);
  const { inspect, tile } = readouts(page);
  // Tile (10, 7) is one tile left of the Hub's centre line. Zooming in on the Hub's centre grows the Hub over it.
  await page.mouse.move(640, 400);
  await stepFrames(page, 1);
  await expect(tile).toHaveText("Hub");
  await page.mouse.wheel(0, -400);
  await expect(await inspect(10, 7)).toHaveText("Hub");
  await page.mouse.move(640, 400);
  await page.mouse.wheel(0, 400);
  await expect(await inspect(10, 7)).toHaveText("Open ground");

  // Panning right slides the Hub left, under the resting pointer. The Hub starts 20 px right of the
  // pointer. Five frames of D slide it 56 px, which leaves the pointer mid-Hub.
  await page.keyboard.down("d");
  await stepFrames(page, 5);
  await expect(tile).toHaveText("Hub");
  await page.keyboard.up("d");

  const beside = center(10, 7);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(beside[0] - 200, beside[1], { steps: 4 });
  await page.mouse.up({ button: "middle" });
  await expect(await inspect(10, 7)).toHaveText("Open ground");
});

test("a long frame does not fling the pan camera off the grid", async ({ page }) => {
  const { tile } = readouts(page);
  await page.mouse.move(640, 400);
  await expect(tile).toHaveText("Hub");
  await page.keyboard.down("d");
  await page.evaluate(() => {
    const end = performance.now() + 2000;
    while (performance.now() < end) { /* block one frame */ }
  });
  // Let the next frame run while the key is still down, so it sees the long gap.
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  await page.keyboard.up("d");
  await page.mouse.move(640, 400);
  await expect(tile).toHaveText(/.+/);
});

test("a right-drag demolish released over the HUD opens no browser menu", async ({ page }) => {
  const { at } = readouts(page);
  await page.evaluate(() => {
    window.menusPrevented = [];
    window.addEventListener("contextmenu", event => window.menusPrevented.push(event.defaultPrevented));
  });
  await paint(page, [6, 8], [15, 8]);
  const replay = await page.getByRole("button", { name: "Replay" }).boundingBox();
  await page.mouse.move(...center(15, 8));
  await page.mouse.down({ button: "right" });
  await page.mouse.move(replay.x + replay.width / 2, replay.y + replay.height / 2, { steps: 6 });
  await page.mouse.up({ button: "right" });
  expect(await page.evaluate(() => window.menusPrevented)).toEqual([true]);
  await expect(await at(15, 8)).toHaveText("Open ground");

  // A menu aimed straight at a HUD button is suppressed too, not only one aimed at the canvas.
  await page.mouse.click(replay.x + replay.width / 2, replay.y + replay.height / 2, { button: "right" });
  expect(await page.evaluate(() => window.menusPrevented)).toEqual([true, true]);
});

test("Escape on the result screen leaves the Run summary, Share Card and Vote reachable", async ({ page, origin, activate }) => {
  // Running out Contract 1 frame by frame takes most of the default 30 s on its own.
  test.setTimeout(90_000);
  const expectRunEndVote = await mockRunEndVote(page, { title: "Beltline", slug: "beltline" });
  await pauseClock(page, origin);
  await build(page, "2", 0, [[6, 10]]);
  await page.keyboard.press("Space");
  // Contract 1 allows 2:30 and the lone Belt delivers nothing, so it falls due after 75 s at 2×.
  await page.clock.runFor(80_000);
  const result = page.getByRole("dialog", { name: "Out of time" });
  await expectScreenToStayOpen(page, result);
  await expect(result.getByRole("button", { name: "Copy Share Card" })).toBeVisible();
  await expectRunEndVote(activate);
  await expect(page.getByRole("group", { name: "Vote on Beltline" })).toBeInViewport({ ratio: 1 });
  await activate(result.getByRole("button", { name: "Replay" }));
  await expect(result).toBeHidden();
});

test("a Belt line dragged out of an Extractor sounds the placement cue", async ({ page }) => {
  await build(page, "1", 0, [ironVein]);
  await expect.poll(() => tones(page)).toEqual([520]);

  // The drag starts on the Extractor's own tile, so the press itself places nothing.
  await paint(page, ironVein, [14, 9]);
  for (const y of [6, 7, 8, 9]) await expect(await readouts(page).at(14, y)).toHaveText(/^Belt facing south/);
  await expect.poll(async () => (await tones(page)).filter(tone => tone === 520).length).toBeGreaterThan(1);
});

test("a simultaneous waste does not mute a counted delivery", async ({ page }) => {
  await page.addInitScript(() => {
    let frame = 0;
    let next = [];
    Object.defineProperty(performance, "now", { value: () => frame * (1000 / 60) });
    window.requestAnimationFrame = callback => next.push(callback);
    window.advanceFrames = count => {
      for (let i = 0; i < count; i++) {
        frame++;
        const callbacks = next;
        next = [];
        for (const callback of callbacks) callback(performance.now());
      }
    };
  });
  await page.reload();
  await page.evaluate(() => window.advanceFrames(1));
  await expect(readouts(page).progress).toHaveText("0 / 72 Iron Plates");
  await build(page, "1", 1, [[14, 5]]);
  await build(page, "4", 1, [[13, 7]]);
  await paint(page, [14, 6], [14, 7], [13, 7]);
  await page.evaluate(() => window.advanceFrames(45));
  await build(page, "1", 3, [[15, 5]]);
  await paint(page, [15, 6], [15, 8], [12, 8]);
  await page.evaluate(() => window.advanceFrames(136));
  await expect(readouts(page).progress).toHaveText("1 / 72 Iron Plates");
  await expect(page.getByRole("status", { name: "Hint" })).toContainText("The Hub wasted Iron Ore");
  expect(await tones(page)).toContain(880);
});

test("a first Run fetches Take A's Adaptive Stems and every Sampled Cue after the first gesture", async ({ page, origin }) => {
  const loaded = new Set();
  page.on("response", response => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith("/audio/beltline/") && response.ok()) loaded.add(pathname);
  });
  // The page beforeEach loaded counted one Run; a player's first Run is the one with none before it.
  await page.evaluate(() => localStorage.removeItem("games:beltline-runs"));
  await page.goto(`${origin}beltline/?seed=first+snow`);
  await expect(page.getByRole("heading", { name: "Beltline" })).toBeVisible();
  expect(loaded.size).toBe(0);
  await page.keyboard.press("Shift");
  const cues = ["place", "demolish", "delivery", "stall", "factory-hum"];
  await expect.poll(() => [...loaded].sort()).toEqual([
    ...cues.map(cue => `/audio/beltline/cues/${cue}.mp3`),
    "/audio/beltline/take-a/calm.mp3",
    "/audio/beltline/take-a/intense.mp3",
  ].sort());
  await expect(page.getByRole("button", { name: "Music", exact: true })).toHaveAttribute("aria-pressed", "true");
});


test("the First-Run Checklist previews a Processor facing down a westbound Belt", async ({ page, origin }) => {
  await pauseClock(page, origin);
  await build(page, "1", 1, [ironVein]);
  await paint(page, [14, 6], [14, 7], [13, 7]);
  const blocked = await hoverOutline(page, 14, 7);
  const milestone = page.getByRole("listitem").filter({ hasText: "Processor on Iron Plate" });
  await expect(readouts(page).tile).toHaveText("Belt facing west");
  await page.keyboard.press("4");
  expect(await hoverOutline(page, 14, 7)).not.toEqual(blocked);
  await expect(readouts(page).tile).toHaveText("Belt facing west");
  expect(await milestone.getByText("Pending").isVisible()).toBe(true);

  const before = await tones(page);
  await page.mouse.click(...center(14, 7));
  expect(await milestone.getByText("Done").isVisible()).toBe(true);
  expect(await tones(page)).toEqual([...before, 520]);
  await expect(await readouts(page).inspect(14, 7)).toHaveText("Iron Plate Processor facing west");
});

test("the First Run Checklist coaches ore through a Processor dropped onto the Belt line, and stays done", async ({ page }) => {
  const { at, progress } = readouts(page);
  const hint = page.getByRole("status", { name: "Hint" });
  await expect(hint).toContainText("1/4 · Pick Extractor (1)");

  await build(page, "1", 1, [ironVein]);
  await expect(hint).toContainText("2/4 · Pick Belt (2)");
  // Raw ore belted straight into the Hub counts for nothing, and the Hub says why.
  await paint(page, [14, 6], [14, 7], [13, 7]);
  await expect(hint).toContainText(
    "The Hub wasted Iron Ore: ore must pass through a Processor (4) on its Belt first. 3/4 · Pick Processor (4)",
    { timeout: 10_000 },
  );
  await expect(progress).toHaveText("0 / 72 Iron Plates");

  // A Processor clicked onto a Belt takes its place, facing the way the Belt did, whatever the brush faces.
  await build(page, "4", 0, [[14, 7]]);
  await expect(await at(14, 7)).toHaveText(/^Iron Plate Processor facing west/);
  await expect(progress).toHaveText("1 / 72 Iron Plates", { timeout: 10_000 });
  await expect(hint).toBeHidden();
  await expect(page.getByRole("button", { name: "Skip first Run coaching" })).toBeHidden();

  // The next visit starts without it.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Beltline" })).toBeVisible();
  await expect(hint).toBeHidden();
});

test("skipping first-Run coaching puts the hints away for good", async ({ page }) => {
  const hint = page.getByRole("status", { name: "Hint" });
  await expect(hint).toContainText("1/4");
  await page.getByRole("button", { name: "Skip first Run coaching" }).click();
  await expect(hint).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Beltline" })).toBeVisible();
  await expect(hint).toBeHidden();
  await expect(page.getByRole("list", { name: "Tutorial Checklist" })).toBeVisible();
});

test("Beltline offers a Tutorial on the first visit and remembers a decline", async ({ page }) => {
  const tutorial = page.getByRole("button", { name: "Tutorial", exact: true });
  const decline = page.getByRole("button", { name: "Not now", exact: true });
  await expect(tutorial).toBeVisible();
  await expect(decline).toBeVisible();
  await decline.click();
  await expect(decline).toBeHidden();
  await page.keyboard.press("Space");
  await expect(page.getByRole("status", { name: "Contract progress" })).toHaveText("0 / 72 Iron Plates");
  await expect(page.getByRole("button", { name: "2× speed" })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(decline).toBeHidden();
  await expect(tutorial).toBeVisible();
});

test("the Tutorial Checklist ticks every factory step and starts a real Run on the player's Seed", async ({ page, origin }) => {
  await mockRunEndVote(page, { title: "Beltline", slug: "beltline" });
  await pauseClock(page, origin);
  const tutorial = page.getByRole("button", { name: "Tutorial", exact: true });
  await tutorial.click();
  const checklist = page.getByRole("list", { name: "Tutorial Checklist" });
  const steps = checklist.getByRole("listitem");
  await expect(steps.getByText("Pending", { exact: true })).toHaveCount(7);
  await expect(page.getByRole("status", { name: "Time left" })).toBeHidden();
  const tick = async label => {
    await stepFrames(page, 1);
    await expect(steps.filter({ hasText: label }).getByText("Done", { exact: true })).toBeVisible();
  };
  const { inspect, progress } = readouts(page);
  await expect(await inspect(7, 7)).toContainText("Iron Ore Vein");

  await build(page, "1", 0, [[7, 7]]);
  await tick("Place an Extractor on Iron Ore");
  await paint(page, [8, 7], [10, 7]);
  await stepFrames(page, 1);
  await expect(steps.filter({ hasText: "Belt to a Processor" }).getByText("Pending")).toBeVisible();
  // A Processor connected to a Belt can tick before it is set to the right Recipe.
  const recipes = page.getByRole("toolbar", { name: "Recipes" });
  await recipes.getByRole("button", { name: /^Copper Wire/ }).click();
  await page.mouse.click(...center(9, 7));
  await tick("Belt to a Processor");
  await expect(steps.filter({ hasText: "Iron Plate Recipe" }).getByText("Pending")).toBeVisible();
  await expect(steps.filter({ hasText: "Demolish a building" }).getByText("Pending")).toBeVisible();

  const blocked = await hoverOutline(page, 9, 7);
  const before = await tones(page);
  await page.mouse.click(...center(9, 7));
  expect(await tones(page)).toEqual(before);
  await recipes.getByRole("button", { name: /^Iron Plate/ }).click();
  expect(await hoverOutline(page, 9, 7)).not.toEqual(blocked);
  await expect(readouts(page).tile).toHaveText("Copper Wire Processor facing east");
  await page.mouse.click(...center(9, 7));
  expect(await tones(page)).toEqual([...before, 660]);
  await tick("Iron Plate Recipe");
  await expect(readouts(page).tile).toHaveText("Iron Plate Processor facing east");
  await page.clock.runFor(3300);
  await tick("Belt Iron Plates to the Hub");
  await expect(progress).toHaveText("1 / 3 Iron Plates");

  await build(page, "2", 0, [[10, 8]]);
  await turn(page, [10, 8], 1);
  await tick("Rotate a Belt with R");
  await demolish(page, [[10, 8]]);
  await tick("Demolish a building");
  await expect(steps.getByText("Done", { exact: true })).toHaveCount(6);
  await page.clock.runFor(4000);
  await tick("Fill the first Contract");
  await expect(steps.getByText("Done", { exact: true })).toHaveCount(7);
  await expect(progress).toHaveText("3 / 3 Iron Plates");

  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("button", { name: "Copy Share Card", includeHidden: true })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Vote on Beltline" })).toBeHidden();
  await page.getByRole("button", { name: "Start a real Run" }).click();
  await stepFrames(page, 1);
  await expect(progress).toHaveText("0 / 72 Iron Plates");
  await expect(page.getByRole("status", { name: "Time left" })).toHaveText("2:30");
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("first snow");
  await expect(steps.getByText("Pending", { exact: true })).toHaveCount(4);
  await expect(page).toHaveURL(/seed=first\+snow&audio=classic$/);
  await expect(await inspect(...ironVein)).toHaveText("Iron Ore Vein, 71 left");
  await page.reload();
  await expect(page.getByRole("button", { name: "Not now", exact: true })).toBeHidden();
  await expect(tutorial).toBeVisible();
});

test("the Tutorial updates its advice when the Processor delivers directly to the Hub", async ({ page, origin }) => {
  await pauseClock(page, origin);
  await page.getByRole("button", { name: "Tutorial", exact: true }).click();

  await build(page, "1", 0, [[7, 7]]);
  await paint(page, [8, 7], [10, 7]);
  await build(page, "4", 0, [[10, 7]]);
  await page.clock.runFor(8000);

  await expect(readouts(page).progress).toHaveText("3 / 3 Iron Plates");
  const beltDelivery = page.getByRole("listitem").filter({ hasText: "Belt Iron Plates to the Hub" });
  await expect(beltDelivery).toContainText("Pending");
  await expect(page.getByRole("status", { name: "Contract advice" }))
    .not.toContainText("Build east from the Iron Ore Vein");
  await expect(page.getByRole("status", { name: "Contract advice" }))
    .toContainText("Put a Belt between the Processor and the Hub");
});

test("remix rules apply only to the player's real Run", async ({ page, origin }) => {
  await page.goto(`${origin}beltline/?seed=remix%3Arush`);
  const remix = page.getByRole("button", { name: "Remix rules" });
  await expect(remix).toBeVisible();

  await page.getByRole("button", { name: "Tutorial", exact: true }).click();
  await expect(page.getByRole("status", { name: "Contract advice" })).toContainText("No deadline");
  await expect(remix).toBeHidden();

  await page.getByRole("button", { name: "Leave Tutorial", exact: true }).click();
  await expect(remix).toBeVisible();
});

test("Replay clears the Tutorial factory and keeps its fixed Seed", async ({ page, origin }) => {
  await pauseClock(page, origin);
  await page.getByRole("button", { name: "Tutorial", exact: true }).click();
  await build(page, "1", 0, [[7, 7]]);
  await expect(await readouts(page).inspect(7, 7)).toContainText("Extractor");

  await page.getByRole("button", { name: "Replay", exact: true }).click();
  const { inspect, progress } = readouts(page);
  await expect(await inspect(7, 7)).toHaveText("Iron Ore Vein, 60 left");
  await expect(progress).toHaveText("0 / 3 Iron Plates");
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("beltline-tutorial");
  await expect(page.getByRole("list", { name: "Tutorial Checklist" }).getByText("Pending", { exact: true })).toHaveCount(7);
  await expect(page).toHaveURL(/seed=first\+snow&audio=classic$/);
});

test("the Tutorial explains surplus plates and Wasted raw ore after its quota fills", async ({ page, origin }) => {
  await pauseClock(page, origin);
  await page.getByRole("button", { name: "Tutorial", exact: true }).click();
  await build(page, "1", 0, [[7, 7]]);
  await paint(page, [8, 7], [10, 7]);
  await build(page, "4", 0, [[9, 7]]);
  await page.clock.runFor(8000);
  await expect(readouts(page).progress).toHaveText("3 / 3 Iron Plates");
  await expect(page.getByRole("button", { name: "Leave Tutorial" })).toBeVisible();
  const hint = page.getByRole("status", { name: "Hint" });
  await expect(hint).toContainText("this Contract has enough Iron Plates");

  await demolish(page, [[9, 7]]);
  await build(page, "2", 0, [[9, 7]]);
  await page.clock.runFor(6000);
  await expect(hint).toContainText("The Hub wasted Iron Ore");
});
