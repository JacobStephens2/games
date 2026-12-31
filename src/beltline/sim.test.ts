import { expect, test } from "vitest";
import { stepsPerSecond } from "../kit/timestep";
import {
  boosted, type Brush, build, buildingAt, type BuildingKind, congestion, type Contract, contracts, createRun, createTutorialRun, currentContract, demolish,
  type Dir, dirs, type GameMap, generateMap, isObstacle, paintBelt, previewBuild, type RecipeId, rotate, type Run, scorecard,
  rushOrders, setRecipe, step, ticksLeft, type Tile, type Vein, veinAt,
} from "./sim";

// A hand-laid strip: the Hub's west face is at x = 8 on rows 1 and 2.
function mapWith(veins: Vein[]): GameMap {
  return { width: 10, height: 4, hub: { x: 8, y: 1 }, veins, obstacles: [] };
}

/** A Contract that asks for nothing and never falls due, for watching Items flow with no Run at stake. */
const freeBuild: Contract[] = [{ title: "Free build", quotas: {}, seconds: Infinity }];

function advance(run: Run, seconds: number) {
  for (let i = 0; i < seconds * stepsPerSecond; i++) step(run);
}

function place(run: Run, kind: BuildingKind, tile: Tile, dir: Dir, recipe: RecipeId = "iron-plate") {
  return build(run, tile, { kind, dir, recipe })?.action === "place";
}

function previewAndClick(run: Run, tile: Tile, brush: Brush) {
  const before = structuredClone(run);
  const preview = previewBuild(run, tile, brush);
  expect(run).toEqual(before);
  expect(build(run, tile, brush)).toEqual(preview);
  if (!preview) expect(run).toEqual(before);
  return preview;
}

test.each([
  ["belt", { x: 1, y: 0 }, true],
  ["processor", { x: 1, y: 0 }, true],
  ["splitter", { x: 1, y: 0 }, true],
  ["beacon", { x: 1, y: 0 }, true],
  ["extractor", { x: 0, y: 0 }, true],
  ["extractor", { x: 1, y: 0 }, false],
  ["belt", { x: 8, y: 1 }, false], // Hub
  ["belt", { x: 2, y: 0 }, false], // Obstacle
  ["processor", { x: -1, y: 1 }, false],
  ["processor", { x: 10, y: 0 }, false],
] as const)("preview and click agree on placing a %s at %j", (kind, tile, allowed) => {
  const run = createRun({
    ...mapWith([{ x: 0, y: 0, ore: "iron-ore", amount: 10 }]),
    obstacles: [{ x: 2, y: 0 }],
  }, freeBuild);
  const brush: Brush = { kind, dir: "south", recipe: "copper-wire" };
  const preview = previewAndClick(run, tile, brush);
  if (!allowed) {
    expect(preview).toBeNull();
    return;
  }
  expect(preview).toMatchObject({ action: "place", kind, dir: "south" });
  expect(buildingAt(run, tile)).toMatchObject({ kind, dir: "south" });
  if (kind === "processor") {
    expect(preview?.recipe).toBe("copper-wire");
    expect(buildingAt(run, tile)).toMatchObject({ recipe: "copper-wire" });
  }
  expect(run.contractStart).toBe(0);
});

test.each([
  ["processor", true], ["splitter", true], ["beacon", true], ["belt", false], ["extractor", false],
] as const)("preview and click agree on a %s over a loaded westbound Belt on an Ore Vein", (kind, allowed) => {
  const run = createRun(mapWith([
    { x: 1, y: 1, ore: "copper-ore", amount: 2 },
    { x: 2, y: 1, ore: "iron-ore", amount: 1 },
  ]), freeBuild);
  const tile = { x: 1, y: 1 };
  place(run, "extractor", { x: 2, y: 1 }, "west");
  place(run, "belt", tile, "west");
  advance(run, 1);
  expect(buildingAt(run, tile)).toMatchObject({ item: "iron-ore" });
  const brush: Brush = { kind, dir: "east", recipe: "iron-plate" };
  const preview = previewAndClick(run, tile, brush);
  if (!allowed) {
    expect(preview).toBeNull();
    return;
  }
  expect(preview).toMatchObject({ action: "replace", kind, dir: "west" });
  expect(buildingAt(run, tile)).toMatchObject({ kind, dir: "west" });
  expect(run.stepOrder).toBeNull();
  expect(run.oreSpent).toBe(true);
  expect(run.contractStart).toBe(0);
});

test.each(["iron-plate", "copper-wire"] as const)("preview and click agree on a stocked Processor with %s selected", recipe => {
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "iron-ore", amount: 4 }]), [
    { title: "Contract 1", quotas: { "iron-plate": 4 }, seconds: 600 },
  ]);
  const tile = { x: 1, y: 1 };
  place(run, "extractor", { x: 0, y: 1 }, "east");
  place(run, "processor", tile, "east");
  advance(run, 10);
  expect(buildingAt(run, tile)).toMatchObject({ output: "iron-plate", crafting: true, stock: { "iron-ore": 2 } });
  const brush = { kind: "processor", dir: "west", recipe } as const;
  const order = run.stepOrder;
  const preview = previewAndClick(run, tile, brush);
  if (recipe === "iron-plate") {
    expect(preview).toBeNull();
    return;
  }
  expect(preview).toEqual({ action: "refit", kind: "processor", dir: "east", recipe: "copper-wire" });
  expect(buildingAt(run, tile)).toMatchObject({
    kind: "processor", dir: "east", recipe: "copper-wire", stock: {}, crafting: false, output: null,
  });
  expect(run.stepOrder).toBe(order);
  step(run);
  expect(run.status).toBe("exhausted");
});

test("a click uses the Belt's current direction even if it turned after hover", () => {
  const run = createTutorialRun();
  const tile = { x: 9, y: 7 };
  place(run, "belt", tile, "west");
  const brush = { kind: "processor", dir: "east", recipe: "iron-plate" } as const;
  const before = structuredClone(run);
  expect(previewBuild(run, tile, brush)).toMatchObject({ action: "replace", dir: "west" });
  expect(run).toEqual(before);
  rotate(run, tile);
  expect(build(run, tile, brush)).toMatchObject({ action: "replace", dir: "north" });
  expect(buildingAt(run, tile)).toMatchObject({ kind: "processor", dir: "north", recipe: "iron-plate" });
  expect(run.tutorial?.demolished).toBe(false);
});

test.each(["first snow", "2026-12-14", "ember"])("the Seed %j fixes a 24×16 map of finite veins around a central Hub", seed => {
  const map = generateMap(seed);
  expect(generateMap(seed)).toEqual(map);
  expect([map.width, map.height]).toEqual([24, 16]);
  // The 2×2 Hub sits on the four centre tiles of the grid.
  expect(map.hub).toEqual({ x: 11, y: 7 });

  expect(new Set(map.veins.map(vein => vein.ore))).toEqual(new Set(["iron-ore", "copper-ore", "coal"]));
  expect(new Set(map.veins.map(vein => `${vein.x},${vein.y}`)).size).toBe(map.veins.length);
  for (const vein of map.veins) {
    expect(vein.amount).toBeGreaterThan(0);
    expect(Number.isInteger(vein.amount)).toBe(true);
    expect(vein.x).toBeGreaterThanOrEqual(0);
    expect(vein.x).toBeLessThan(24);
    expect(vein.y).toBeGreaterThanOrEqual(0);
    expect(vein.y).toBeLessThan(16);
    const onHub = vein.x >= 11 && vein.x <= 12 && vein.y >= 7 && vein.y <= 8;
    expect(onHub).toBe(false);
  }
});

test("different Seeds lay out different veins", () => {
  expect(generateMap("first snow").veins).not.toEqual(generateMap("ember").veins);
});

test("a Tutorial Run can fill its Contract after the ordinary deadline and keep practicing", () => {
  const run = createTutorialRun();
  expect(createTutorialRun()).toEqual(run);
  expect(veinAt(run, { x: 10, y: 5 })?.ore).toBe("copper-ore");
  expect(veinAt(run, { x: 14, y: 8 })?.ore).toBe("coal");
  advance(run, 151);
  expect(ticksLeft(run)).toBe(Infinity);

  // Build east from the Iron Ore Vein through the Processor on the way to the Hub.
  expect(place(run, "extractor", { x: 7, y: 7 }, "east")).toBe(true);
  expect(place(run, "belt", { x: 8, y: 7 }, "east")).toBe(true);
  expect(place(run, "processor", { x: 9, y: 7 }, "east")).toBe(true);
  expect(place(run, "belt", { x: 10, y: 7 }, "east")).toBe(true);
  advance(run, 10);
  expect(run.counted).toEqual({ "iron-plate": 3 });
  expect(run.delivered["iron-plate"]).toBeGreaterThan(3);
  expect(run.status).toBe("running");
});

test("an Extractor mines its finite vein dry and Belts carry every ore into the Hub", () => {
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "copper-ore", amount: 5 }]), freeBuild);
  expect(place(run, "extractor", { x: 4, y: 0 }, "east")).toBe(false);
  expect(place(run, "extractor", { x: 0, y: 1 }, "east")).toBe(true);
  for (let x = 1; x < 8; x++) expect(place(run, "belt", { x, y: 1 }, "east")).toBe(true);

  // One ore a second, then 7 Belts at a quarter second each: the first lands at 2.75 s.
  advance(run, 2.5);
  expect(veinAt(run, { x: 0, y: 1 })?.amount).toBe(3);
  expect(run.delivered).toEqual({});
  advance(run, 0.5);
  expect(run.delivered).toEqual({ "copper-ore": 1 });

  advance(run, 30);
  expect(veinAt(run, { x: 0, y: 1 })?.amount).toBe(0);
  expect(run.delivered).toEqual({ "copper-ore": 5 });
  advance(run, 30);
  expect(run.delivered).toEqual({ "copper-ore": 5 });
});

// Extractor (0,1) → Belt → Splitter (2,1), whose front feeds a Processor on row 1
// and whose right side feeds a bare Belt line along row 2. Both rows end at the Hub.
function splitFactory() {
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "iron-ore", amount: 12 }]), freeBuild);
  place(run, "extractor", { x: 0, y: 1 }, "east");
  place(run, "belt", { x: 1, y: 1 }, "east");
  place(run, "splitter", { x: 2, y: 1 }, "east");
  place(run, "belt", { x: 3, y: 1 }, "east");
  place(run, "processor", { x: 4, y: 1 }, "east");
  for (let x = 5; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  for (let x = 2; x < 8; x++) place(run, "belt", { x, y: 2 }, "east");
  return run;
}

test("a Splitter alternates ore between a Processor that crafts Iron Plates and a Belt, and both reach the Hub", () => {
  const run = splitFactory();
  advance(run, 60);
  expect(veinAt(run, { x: 0, y: 1 })?.amount).toBe(0);
  expect(run.delivered).toEqual({ "iron-plate": 6, "iron-ore": 6 });
});

test("a Splitter with three connected sides shares ore three ways", () => {
  const run = splitFactory();
  for (let x = 2; x < 8; x++) place(run, "belt", { x, y: 0 }, "east");
  place(run, "belt", { x: 8, y: 0 }, "south");
  advance(run, 60);
  expect(run.delivered).toEqual({ "iron-plate": 4, "iron-ore": 8 });
});

test("a Processor refuses ore its Recipe cannot use, and the Extractor behind it stops mining", () => {
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "coal", amount: 9 }]), freeBuild);
  place(run, "extractor", { x: 0, y: 1 }, "east");
  place(run, "processor", { x: 1, y: 1 }, "east");
  for (let x = 2; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  advance(run, 60);
  expect(veinAt(run, { x: 0, y: 1 })?.amount).toBe(8);
  expect(run.delivered).toEqual({});
});

// Extractor (0,1) → seven Belts along row 1 → Hub.
function beltLine(amount: number, extractorDir: "north" | "east" = "east") {
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "iron-ore", amount }]), freeBuild);
  place(run, "extractor", { x: 0, y: 1 }, extractorDir);
  for (let x = 1; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  return run;
}

test("rotating a placed building turns it a quarter turn clockwise and redirects its flow", () => {
  const run = beltLine(4, "north");
  advance(run, 10);
  expect(veinAt(run, { x: 0, y: 1 })?.amount).toBe(3);
  expect(run.delivered).toEqual({});

  expect(rotate(run, { x: 0, y: 1 })).toBe(true);
  expect(buildingAt(run, { x: 0, y: 1 })?.dir).toBe("east");
  advance(run, 10);
  expect(run.delivered).toEqual({ "iron-ore": 4 });

  expect(rotate(run, { x: 4, y: 3 })).toBe(false);
  expect(rotate(run, { x: 8, y: 1 })).toBe(false);
});

test("demolishing a building frees its tile, discards what it held and cuts the line until it is rebuilt", () => {
  const run = beltLine(10);
  // At 2.5 s the first ore is stepping onto the last Belt and the second onto the Belt at x = 3.
  advance(run, 2.5);
  expect(demolish(run, { x: 4, y: 1 })).toBe(true);
  expect(buildingAt(run, { x: 4, y: 1 })).toBeNull();
  advance(run, 20);
  // One ore got through. The line backed up behind the gap: three Belts and the Extractor hold one each.
  expect(run.delivered).toEqual({ "iron-ore": 1 });
  expect(veinAt(run, { x: 0, y: 1 })?.amount).toBe(5);

  expect(demolish(run, { x: 3, y: 1 })).toBe(true);
  expect(place(run, "belt", { x: 3, y: 1 }, "east")).toBe(true);
  expect(place(run, "belt", { x: 4, y: 1 }, "east")).toBe(true);
  advance(run, 20);
  expect(veinAt(run, { x: 0, y: 1 })?.amount).toBe(0);
  expect(run.delivered).toEqual({ "iron-ore": 9 });

  expect(demolish(run, { x: 4, y: 3 })).toBe(false);
  expect(demolish(run, { x: 8, y: 1 })).toBe(false);
  expect(place(run, "belt", { x: 8, y: 1 }, "east")).toBe(false);
});

test("painting a Belt along a drag turns each corner toward the next tile and leaves other buildings alone", () => {
  const run = createRun(mapWith([]), freeBuild);
  place(run, "processor", { x: 5, y: 2 }, "north");
  place(run, "belt", { x: 1, y: 0 }, "north");
  // Each call reports the new Belts it laid: the Belt already at (1, 0) and the Processor's tile do not count.
  expect(paintBelt(run, { x: 1, y: 0 }, { x: 3, y: 0 })).toBe(2);
  expect(paintBelt(run, { x: 3, y: 0 }, { x: 3, y: 2 })).toBe(2);
  // A fast diagonal drag still lays a contiguous line, across first and then down.
  expect(paintBelt(run, { x: 3, y: 2 }, { x: 6, y: 3 })).toBe(3);
  // Going back over Belts already laid adds none.
  expect(paintBelt(run, { x: 1, y: 0 }, { x: 2, y: 0 })).toBe(0);

  const laid = (x: number, y: number) => {
    const building = buildingAt(run, { x, y });
    return building && `${building.kind} ${building.dir}`;
  };
  expect([laid(1, 0), laid(2, 0), laid(3, 0)]).toEqual(["belt east", "belt east", "belt south"]);
  expect([laid(3, 1), laid(3, 2), laid(4, 2)]).toEqual(["belt south", "belt east", "belt east"]);
  expect([laid(5, 2), laid(6, 2), laid(6, 3)]).toEqual(["processor north", "belt south", "belt south"]);
});

test("an unlit Overclock Beacon occupies its tile and takes nothing but Coal", () => {
  const run = beltLine(4);
  demolish(run, { x: 1, y: 1 });
  expect(place(run, "beacon", { x: 1, y: 1 }, "east")).toBe(true);
  expect(place(run, "belt", { x: 1, y: 1 }, "east")).toBe(false);
  advance(run, 10);
  expect(veinAt(run, { x: 0, y: 1 })?.amount).toBe(3);
  expect(run.delivered).toEqual({});
  expect(boosted(run, { x: 0, y: 1 })).toBe(false);
});

// An Iron Ore line along row 1. With `beacon`, a Coal Extractor at (1, 0) fuels a Beacon at (0, 0),
// which sits directly above the Iron Ore Extractor.
function extractorLine(beacon: boolean, coal = 100) {
  const run = createRun(mapWith([
    { x: 0, y: 1, ore: "iron-ore", amount: 100 },
    { x: 1, y: 0, ore: "coal", amount: coal },
  ]), freeBuild);
  place(run, "extractor", { x: 0, y: 1 }, "east");
  for (let x = 1; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  if (beacon) {
    place(run, "beacon", { x: 0, y: 0 }, "east");
    place(run, "extractor", { x: 1, y: 0 }, "west");
  }
  return run;
}

test.each([[false, 10], [true, 20]])("with a lit Overclock Beacon beside it: %j, an Extractor mines %i ore in ten seconds", (beacon, mined) => {
  const run = extractorLine(beacon);
  advance(run, 10);
  const before = veinAt(run, { x: 0, y: 1 })!.amount;
  advance(run, 10);
  expect(before - veinAt(run, { x: 0, y: 1 })!.amount).toBe(mined);
});

test.each([[false, 20], [true, 30]])("with a lit Overclock Beacon beside it: %j, a Processor crafts %i Iron Plates in thirty seconds", (beacon, crafted) => {
  // An unboosted Processor takes 1.5 s a plate. Boosted, it keeps pace with the Extractor's one ore a second.
  const run = createRun(mapWith([
    { x: 0, y: 1, ore: "iron-ore", amount: 100 },
    { x: 2, y: 3, ore: "coal", amount: 100 },
  ]), freeBuild);
  place(run, "extractor", { x: 0, y: 1 }, "east");
  place(run, "processor", { x: 1, y: 1 }, "east");
  for (let x = 2; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  if (beacon) {
    // Diagonally below the Processor and two tiles from the Iron Ore Extractor.
    place(run, "beacon", { x: 2, y: 2 }, "east");
    place(run, "extractor", { x: 2, y: 3 }, "north");
  }
  advance(run, 10);
  const before = run.delivered["iron-plate"]!;
  advance(run, 30);
  expect(run.delivered["iron-plate"]! - before).toBe(crafted);
});

test("an Overclock Beacon boosts the Extractors and Processors on the eight tiles around it while its Coal burns, four seconds a Coal", () => {
  const run = extractorLine(true, 2);
  // Idle Processors: one diagonal step from the Beacon at (0, 0) is in reach, two steps in any direction is not.
  demolish(run, { x: 1, y: 1 });
  for (const tile of [{ x: 1, y: 1 }, { x: 2, y: 0 }, { x: 0, y: 2 }, { x: 2, y: 2 }]) place(run, "processor", tile, "east");
  advance(run, 0.5);
  expect(boosted(run, { x: 0, y: 1 })).toBe(false);

  // The first Coal arrives at 1 s and the second soon after: eight seconds of burning between them.
  advance(run, 4.5);
  expect(veinAt(run, { x: 1, y: 0 })?.amount).toBe(0);
  expect([{ x: 0, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 0 }].map(tile => boosted(run, tile))).toEqual([true, true, true]);
  expect([{ x: 2, y: 0 }, { x: 0, y: 2 }, { x: 2, y: 2 }].map(tile => boosted(run, tile))).toEqual([false, false, false]);
  // A Belt and open ground gain nothing from the Beacon, in reach or not.
  expect(place(run, "belt", { x: 0, y: 3 }, "east")).toBe(true);
  demolish(run, { x: 1, y: 1 });
  expect(place(run, "belt", { x: 1, y: 1 }, "east")).toBe(true);
  expect([{ x: 1, y: 1 }, { x: 0, y: 3 }, { x: 3, y: 3 }].map(tile => boosted(run, tile))).toEqual([false, false, false]);
  advance(run, 3.5);
  expect(boosted(run, { x: 0, y: 1 })).toBe(true);
  advance(run, 1);
  expect(boosted(run, { x: 0, y: 1 })).toBe(false);
});

test("a full Overclock Beacon turns Coal away, so the Extractor feeding it stops mining", () => {
  const run = extractorLine(true, 20);
  // Lit from 1 s, the Beacon has started on 15 Coal by 60 s. Its tank holds 3 more and the Extractor 1.
  advance(run, 60);
  expect(veinAt(run, { x: 1, y: 0 })?.amount).toBe(1);
});

test("Coal burnt in an Overclock Beacon is spent, and can exhaust a Contract that needed it", () => {
  const run = createRun(mapWith([{ x: 1, y: 0, ore: "coal", amount: 2 }]), [
    { title: "Contract 1", quotas: { coal: 2 }, seconds: 60 },
  ]);
  place(run, "beacon", { x: 0, y: 0 }, "east");
  place(run, "extractor", { x: 1, y: 0 }, "west");
  advance(run, 0.9);
  expect(run.status).toBe("running");
  advance(run, 0.2);
  expect(run.status).toBe("exhausted");
});

test("a Belt whose Item cannot move on reads as congested after half a second and stalled after four", () => {
  // Three Belts that end on open ground. The first ore reaches the end of the last one at 1.75 s.
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "iron-ore", amount: 20 }]), freeBuild);
  place(run, "extractor", { x: 0, y: 1 }, "east");
  for (let x = 1; x < 4; x++) place(run, "belt", { x, y: 1 }, "east");
  const states = () => [0, 1, 2, 3].map(x => congestion(buildingAt(run, { x, y: 1 })!));

  advance(run, 2);
  expect(states()).toEqual(["clear", "clear", "clear", "clear"]);
  advance(run, 0.5);
  expect(states()).toEqual(["clear", "clear", "clear", "congested"]);
  // Each ore behind it stops in turn: on the Belts at 2.5 s and 3.25 s, and in the Extractor at 4 s.
  advance(run, 3.5);
  expect(states()).toEqual(["congested", "congested", "congested", "stalled"]);
  // The line fills from the far end: every Belt and then the Extractor is holding an Item it cannot hand on.
  advance(run, 4);
  expect(states()).toEqual(["stalled", "stalled", "stalled", "stalled"]);
  expect(veinAt(run, { x: 0, y: 1 })?.amount).toBe(16);

  // Carrying the line on to the Hub gets everything moving again.
  for (let x = 4; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  advance(run, 3);
  expect(states()).toEqual(["clear", "clear", "clear", "clear"]);
});

test("a line that keeps moving into the Hub never reads as congested", () => {
  const run = beltLine(30);
  for (let second = 0; second < 30; second++) {
    advance(run, 1);
    for (let x = 0; x < 8; x++) expect(congestion(buildingAt(run, { x, y: 1 })!)).toBe("clear");
  }
});

test("nothing can be built on an Obstacle, and a painted Belt line breaks around it", () => {
  const run = createRun({ ...mapWith([]), obstacles: [{ x: 3, y: 0 }] }, freeBuild);
  expect(isObstacle(run, { x: 3, y: 0 })).toBe(true);
  expect(isObstacle(run, { x: 2, y: 0 })).toBe(false);
  for (const kind of ["extractor", "belt", "splitter", "processor", "beacon"] as const) {
    expect(place(run, kind, { x: 3, y: 0 }, "east")).toBe(false);
  }
  paintBelt(run, { x: 1, y: 0 }, { x: 5, y: 0 });
  expect([1, 2, 3, 4, 5].map(x => buildingAt(run, { x, y: 0 })?.kind ?? null)).toEqual(["belt", "belt", null, "belt", "belt"]);
});

test.each(["first snow", "2026-12-14", "ember", "quartz"])("the Seed %j scatters lone Obstacles clear of the veins, the Hub and the grid's edge", seed => {
  const map = generateMap(seed);
  expect(generateMap(seed).obstacles).toEqual(map.obstacles);
  expect(map.obstacles.length).toBeGreaterThanOrEqual(6);
  expect(map.obstacles.length).toBeLessThanOrEqual(10);
  const veins = new Set(map.veins.map(vein => `${vein.x},${vein.y}`));
  for (const { x, y } of map.obstacles) {
    expect(veins.has(`${x},${y}`)).toBe(false);
    // One tile in from every edge, and outside the ring of tiles that touch the Hub.
    expect(x >= 1 && x <= 22 && y >= 1 && y <= 14).toBe(true);
    expect(x >= 10 && x <= 13 && y >= 6 && y <= 9).toBe(false);
    // No other Obstacle touches it, even diagonally, so Obstacles never close anything off.
    const touching = map.obstacles.filter(other => Math.abs(other.x - x) <= 1 && Math.abs(other.y - y) <= 1);
    expect(touching).toEqual([{ x, y }]);
  }
});

const sum = (numbers: number[]) => numbers.reduce((total, number) => total + number, 0);

test("the shipped Contracts ask for Iron Plates, then Copper Wire and Circuits, then Power Cores", () => {
  expect(contracts.map(contract => contract.title)).toEqual(["Contract 1", "Contract 2", "Contract 3"]);
  expect(contracts.map(contract => Object.keys(contract.quotas))).toEqual([
    ["iron-plate"], ["copper-wire", "circuit"], ["power-core"],
  ]);
});

test("the shipped Contracts' deadlines add up to exactly 8:00", () => {
  // A Run that uses every second of every Contract still ends inside the 5-8 minute target.
  expect(sum(contracts.map(contract => contract.seconds))).toBe(8 * 60);
});

// Enough of every ore, left unmined, that every shipped Contract stays within reach:
// between them they need 126 Iron Ore, 108 Copper Ore and 36 Coal.
const reserves: Vein[] = [
  { x: 0, y: 3, ore: "iron-ore", amount: 130 },
  { x: 1, y: 3, ore: "copper-ore", amount: 110 },
  { x: 2, y: 3, ore: "coal", amount: 40 },
];

test("delivering 72 Iron Plates clears Contract 1 and starts Contract 2 with a fresh count and deadline", () => {
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "iron-ore", amount: 78 }, ...reserves]));
  place(run, "extractor", { x: 0, y: 1 }, "east");
  place(run, "processor", { x: 1, y: 1 }, "east");
  for (let x = 2; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");

  // One Processor crafts a plate every 1.5 s, so 72 plates take a little over 108 s.
  advance(run, 105);
  expect(currentContract(run).title).toBe("Contract 1");
  expect(run.counted["iron-plate"]).toBeLessThan(72);

  advance(run, 10);
  expect(run.status).toBe("running");
  expect(currentContract(run).title).toBe("Contract 2");
  expect(run.contractStart).toBeGreaterThan(108 * stepsPerSecond);
  expect(run.contractStart).toBeLessThan(112 * stepsPerSecond);
  // Contract 2 has no use for Iron Plates, so the Hub takes the rest without counting them.
  expect(run.counted).toEqual({});
  advance(run, 30);
  expect(run.delivered).toEqual({ "iron-plate": 78 });
  expect(run.counted).toEqual({});
});

test("raw Iron Ore delivered to the Hub does not count toward Contract 1", () => {
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "iron-ore", amount: 6 }, ...reserves]));
  place(run, "extractor", { x: 0, y: 1 }, "east");
  for (let x = 1; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  advance(run, 60);
  expect(run.delivered).toEqual({ "iron-ore": 6 });
  expect(run.counted).toEqual({});
  expect(run.status).toBe("running");
});

// Iron Ore down row 1, Copper Ore down a shorter row 2 and Coal straight into the Hub's top face.
// Iron lands at ticks 165, 225, 285…, Copper at 150, 210, 270, 330, 390… and Coal at 60, 120, 180…
function oreLines(contractSet: Contract[], amount = 10) {
  const run = createRun(mapWith([
    { x: 0, y: 1, ore: "iron-ore", amount },
    { x: 1, y: 2, ore: "copper-ore", amount },
    { x: 9, y: 0, ore: "coal", amount },
  ]), contractSet);
  place(run, "extractor", { x: 0, y: 1 }, "east");
  for (let x = 1; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  place(run, "extractor", { x: 1, y: 2 }, "east");
  for (let x = 2; x < 8; x++) place(run, "belt", { x, y: 2 }, "east");
  place(run, "extractor", { x: 9, y: 0 }, "south");
  return run;
}

test("three Contracts escalate to Victory, each counting only what the Hub takes while it is current", () => {
  const run = oreLines([
    { title: "Contract 1", quotas: { "iron-ore": 3 }, seconds: 20 },
    { title: "Contract 2", quotas: { "copper-ore": 2, coal: 2 }, seconds: 20 },
    { title: "Contract 3", quotas: { "iron-ore": 2 }, seconds: 20 },
  ]);
  advance(run, 4.5);
  expect([run.contractIndex, run.counted]).toEqual([0, { "iron-ore": 2 }]);
  // Contract 1 has no use for the Copper Ore and Coal that have landed so far.
  expect(run.delivered).toEqual({ "iron-ore": 2, "copper-ore": 3, coal: 4 });

  // The third Iron Ore clears Contract 1 at tick 285. Contract 2 then counts the Coal that lands at tick 300.
  advance(run, 0.5);
  expect([run.contractIndex, run.contractStart, run.counted]).toEqual([1, 285, { coal: 1 }]);

  // Contract 2 needs both of its quotas: Coal fills at tick 360 and Copper Ore at tick 390.
  advance(run, 1);
  expect([run.contractIndex, run.counted]).toEqual([1, { coal: 2, "copper-ore": 1 }]);
  advance(run, 0.5);
  expect([run.contractIndex, run.contractStart, run.counted]).toEqual([2, 390, {}]);
  expect(run.status).toBe("running");

  // Contract 3 counts the Iron Ore that lands at ticks 405 and 465, and the second one wins the Run.
  advance(run, 30);
  expect(run.status).toBe("victory");
  expect([run.contractIndex, run.counted, run.tick]).toEqual([2, { "iron-ore": 2 }, 465]);
  // Each Extractor mined at ticks 60, 120 … 420: 21 of the 30 ore laid.
  expect(scorecard(run)).toEqual({ cleared: 3, seconds: 7.75, oreLeft: 9 / 30 });
});

test("the Run's clock and factory stop at Victory", () => {
  const run = oreLines([{ title: "Contract 1", quotas: { "iron-ore": 1 }, seconds: 20 }]);
  advance(run, 10);
  expect([run.status, run.tick]).toEqual(["victory", 165]);
  const veins = structuredClone(run.veins);
  advance(run, 30);
  expect(run.tick).toBe(165);
  expect(run.veins).toEqual(veins);
  expect(run.delivered).toEqual({ "iron-ore": 1, "copper-ore": 1, coal: 2 });
});

test("a Contract still unfilled at its deadline ends the Run as a timeout", () => {
  // Iron Ore lands at 2.75 s and 3.75 s, so a 4 s deadline sees two of the five.
  const run = oreLines([{ title: "Contract 1", quotas: { "iron-ore": 5 }, seconds: 4 }]);
  expect(ticksLeft(run)).toBe(240);
  advance(run, 3.9);
  expect([run.status, ticksLeft(run)]).toEqual(["running", 6]);
  advance(run, 30);
  expect([run.status, run.tick, run.counted, ticksLeft(run)]).toEqual(["timeout", 240, { "iron-ore": 2 }, 0]);
  expect(scorecard(run)).toMatchObject({ cleared: 0, seconds: 4 });
});

test("a delivery on the last tick before the deadline still counts", () => {
  const run = oreLines([{ title: "Contract 1", quotas: { "iron-ore": 2 }, seconds: 3.75 }]);
  advance(run, 30);
  expect([run.status, run.tick]).toEqual(["victory", 225]);
});

test("each Contract's deadline counts from when that Contract began", () => {
  const run = oreLines([
    { title: "Contract 1", quotas: { "iron-ore": 3 }, seconds: 5 },
    { title: "Contract 2", quotas: { "power-core": 1 }, seconds: 5 },
  ], 40);
  // Contract 1 clears at tick 285, so Contract 2 runs out 300 ticks later.
  advance(run, 5);
  expect([run.contractIndex, ticksLeft(run)]).toEqual([1, 285]);
  advance(run, 30);
  expect([run.status, run.contractIndex, run.tick]).toEqual(["timeout", 1, 585]);
});

test("Contract 1 holds until the first successful build and the Scorecard skips planning time", () => {
  const run = createRun(generateMap("first snow"));
  expect(place(run, "belt", run.hub, "east")).toBe(false);
  advance(run, 180);
  expect([run.status, ticksLeft(run), scorecard(run).seconds]).toEqual(["running", 9000, 0]);

  const tile = { x: 0, y: 0 };
  expect(place(run, "belt", tile, "east")).toBe(true);
  expect(demolish(run, tile)).toBe(true);
  advance(run, 1);
  expect([run.status, ticksLeft(run)]).toEqual(["running", 8940]);
  advance(run, 149);
  expect([run.status, run.tick / stepsPerSecond]).toEqual(["timeout", 150]);
  expect(scorecard(run)).toEqual({ cleared: 0, seconds: 150, oreLeft: 1 });
});

const platesOnly: Contract[] = [{ title: "Contract 1", quotas: { "iron-plate": 24 }, seconds: 600 }];

test("ore wasted until the veins can no longer cover the Contract ends the Run as exhausted", () => {
  // Exactly 24 Iron Ore for 24 Iron Plates, and the first one goes into the Hub raw at 2.75 s.
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "iron-ore", amount: 24 }]), platesOnly);
  place(run, "extractor", { x: 0, y: 1 }, "east");
  for (let x = 1; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  advance(run, 2.5);
  expect(run.status).toBe("running");
  advance(run, 30);
  expect([run.status, run.tick, run.delivered]).toEqual(["exhausted", 165, { "iron-ore": 1 }]);
});

test("ore in the veins, on the Belts and inside Processors all counts toward what the Contract can still get", () => {
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "iron-ore", amount: 24 }]), platesOnly);
  place(run, "extractor", { x: 0, y: 1 }, "east");
  place(run, "processor", { x: 1, y: 1 }, "east");
  for (let x = 2; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  advance(run, 60);
  expect([run.status, run.counted]).toEqual(["victory", { "iron-plate": 24 }]);
  expect(scorecard(run).oreLeft).toBe(0);
});

test("demolishing a Belt that carries ore the Contract needed ends the Run as exhausted", () => {
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "iron-ore", amount: 24 }]), platesOnly);
  place(run, "extractor", { x: 0, y: 1 }, "east");
  place(run, "belt", { x: 1, y: 1 }, "east");
  place(run, "processor", { x: 2, y: 1 }, "east");
  for (let x = 3; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  // The first ore steps onto the Belt at 1 s and off it a quarter second later.
  advance(run, 1.1);
  demolish(run, { x: 1, y: 1 });
  expect(run.status).toBe("running");
  step(run);
  expect(run.status).toBe("exhausted");
});

test("a Run whose veins cannot cover a later Contract is exhausted before the earlier one clears", () => {
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "iron-ore", amount: 40 }]), [
    { title: "Contract 1", quotas: { "iron-plate": 2 }, seconds: 60 },
    { title: "Contract 2", quotas: { "copper-wire": 1 }, seconds: 60 },
  ]);
  step(run);
  expect([run.status, run.contractIndex]).toEqual(["exhausted", 0]);
});

// 72 plates, 36 wire, 18 Circuits and 18 Power Cores come to 126 Iron Ore, 108 Copper Ore and 36 Coal.
function expectTwiceTheOreTheContractsNeed(seed: string) {
  const laid = { "iron-ore": 0, "copper-ore": 0, coal: 0 };
  for (const vein of generateMap(seed).veins) laid[vein.ore] += vein.amount;
  expect(laid["iron-ore"], seed).toBeGreaterThanOrEqual(252);
  expect(laid["copper-ore"], seed).toBeGreaterThanOrEqual(216);
  expect(laid.coal, seed).toBeGreaterThanOrEqual(72);
}

test.each(["first snow", "2026-12-14", "ember", "quartz"])("the Seed %j lays at least twice the ore the shipped Contracts need", seed => {
  expectTwiceTheOreTheContractsNeed(seed);
});

test("each of 400 generated Seeds lays at least twice the ore the shipped Contracts need", () => {
  // Copper Ore has one cluster to Iron Ore's two, so it is the ore that sits closest to its floor.
  for (let i = 0; i < 400; i++) expectTwiceTheOreTheContractsNeed(`sweep ${i}`);
});

test("the scorecard reports the share of the Seed's ore still in the veins", () => {
  // 10 Iron Ore mined out of the 40 ore laid leaves three quarters.
  const run = createRun(mapWith([
    { x: 0, y: 1, ore: "iron-ore", amount: 10 },
    { x: 4, y: 3, ore: "copper-ore", amount: 30 },
  ]), [{ title: "Contract 1", quotas: { "iron-plate": 10 }, seconds: 60 }]);
  place(run, "extractor", { x: 0, y: 1 }, "east");
  place(run, "processor", { x: 1, y: 1 }, "east");
  for (let x = 2; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  advance(run, 5);
  expect(scorecard(run)).toEqual({ cleared: 0, seconds: 5, oreLeft: 35 / 40 });
  advance(run, 55);
  expect(run.status).toBe("victory");
  expect(scorecard(run)).toMatchObject({ cleared: 1, oreLeft: 0.75 });
});

test("the same Seed and build inputs replay to the same Run even with different planning time", () => {
  function play(planningSeconds: number) {
    const map = generateMap("first snow");
    const run = createRun(map);
    advance(run, planningSeconds);
    map.veins.forEach((vein, i) => {
      place(run, "extractor", vein, dirs[i % 4]);
      paintBelt(run, { x: vein.x + 1, y: vein.y }, { x: vein.x + 3, y: vein.y + 1 });
    });
    place(run, "splitter", { x: 10, y: 5 }, "south");
    place(run, "processor", { x: 13, y: 10 }, "west");
    advance(run, 10);
    rotate(run, map.veins[0]);
    demolish(run, map.veins[1]);
    advance(run, 10);
    return run;
  }
  const run = play(0);
  expect(play(175)).toEqual(run);
  expect(run.tick).toBe(1200);
  const mined = generateMap("first snow").veins.filter(vein => veinAt(run, vein)!.amount < vein.amount);
  expect(mined.length).toBeGreaterThan(0);
});

test("a Copper Wire Processor crafts one wire from each Copper Ore", () => {
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "copper-ore", amount: 5 }]), freeBuild);
  place(run, "extractor", { x: 0, y: 1 }, "east");
  place(run, "processor", { x: 1, y: 1 }, "east", "copper-wire");
  for (let x = 2; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  advance(run, 30);
  expect(run.delivered).toEqual({ "copper-wire": 5 });
});

test("a Circuit Processor crafts one Circuit from an Iron Plate and two Copper Wire", () => {
  const run = createRun(mapWith([
    { x: 0, y: 1, ore: "iron-ore", amount: 6 },
    { x: 3, y: 3, ore: "copper-ore", amount: 12 },
  ]), freeBuild);
  // Plates come in from the west and wire from the south. The Circuit Processor faces the Hub.
  place(run, "extractor", { x: 0, y: 1 }, "east");
  place(run, "processor", { x: 1, y: 1 }, "east", "iron-plate");
  place(run, "belt", { x: 2, y: 1 }, "east");
  place(run, "extractor", { x: 3, y: 3 }, "north");
  place(run, "processor", { x: 3, y: 2 }, "north", "copper-wire");
  place(run, "processor", { x: 3, y: 1 }, "east", "circuit");
  for (let x = 4; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  advance(run, 60);
  expect(run.delivered).toEqual({ circuit: 6 });
});

// Three Power Cores' worth of ore, laid out as the full chain into a Hub at (10, 3):
// plates from the west and wire from the north make Circuits at (4, 3); the Power Core
// Processor at (7, 3) takes those Circuits, plates from the north and Coal from the south.
function powerCoreFactory() {
  const map: GameMap = {
    width: 12, height: 7, hub: { x: 10, y: 3 }, obstacles: [],
    veins: [
      { x: 1, y: 3, ore: "iron-ore", amount: 3 },
      { x: 4, y: 0, ore: "copper-ore", amount: 6 },
      { x: 7, y: 0, ore: "iron-ore", amount: 3 },
      { x: 7, y: 5, ore: "coal", amount: 6 },
    ],
  };
  const run = createRun(map, freeBuild);
  place(run, "extractor", { x: 1, y: 3 }, "east");
  place(run, "processor", { x: 2, y: 3 }, "east", "iron-plate");
  place(run, "belt", { x: 3, y: 3 }, "east");
  place(run, "extractor", { x: 4, y: 0 }, "south");
  place(run, "processor", { x: 4, y: 1 }, "south", "copper-wire");
  place(run, "belt", { x: 4, y: 2 }, "south");
  place(run, "processor", { x: 4, y: 3 }, "east", "circuit");
  place(run, "belt", { x: 5, y: 3 }, "east");
  place(run, "belt", { x: 6, y: 3 }, "east");
  place(run, "extractor", { x: 7, y: 0 }, "south");
  place(run, "processor", { x: 7, y: 1 }, "south", "iron-plate");
  place(run, "belt", { x: 7, y: 2 }, "south");
  place(run, "extractor", { x: 7, y: 5 }, "north");
  place(run, "belt", { x: 7, y: 4 }, "north");
  place(run, "processor", { x: 7, y: 3 }, "east", "power-core");
  place(run, "belt", { x: 8, y: 3 }, "east");
  place(run, "belt", { x: 9, y: 3 }, "east");
  return run;
}

test("a Power Core Processor crafts one Power Core from a Circuit, an Iron Plate and two Coal", () => {
  const run = powerCoreFactory();
  advance(run, 60);
  expect(run.delivered).toEqual({ "power-core": 3 });
  expect(run.veins.filter(vein => vein).map(vein => vein!.amount)).toEqual([0, 0, 0, 0]);
});

test("changing a placed Processor's Recipe discards what it held and crafts the new Item", () => {
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "copper-ore", amount: 9 }]), freeBuild);
  place(run, "extractor", { x: 0, y: 1 }, "east");
  place(run, "processor", { x: 1, y: 1 }, "east", "iron-plate");
  for (let x = 2; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  // An Iron Plate Processor turns Copper Ore away, so the Extractor holds the one ore it mined.
  advance(run, 10);
  expect(veinAt(run, { x: 0, y: 1 })?.amount).toBe(8);

  expect(setRecipe(run, { x: 1, y: 1 }, "copper-wire")).toBe(true);
  expect(buildingAt(run, { x: 1, y: 1 })).toMatchObject({ kind: "processor", dir: "east", recipe: "copper-wire" });
  advance(run, 30);
  expect(run.delivered).toEqual({ "copper-wire": 9 });

  // The Processor is two seconds into nothing when it switches back, with ore in neither stock.
  expect(setRecipe(run, { x: 1, y: 1 }, "iron-plate")).toBe(true);
  expect(buildingAt(run, { x: 1, y: 1 })).toMatchObject({ recipe: "iron-plate", stock: {}, crafting: false, output: null });
  expect(setRecipe(run, { x: 2, y: 1 }, "circuit")).toBe(false);
  expect(setRecipe(run, { x: 5, y: 3 }, "circuit")).toBe(false);
});

test("the Hub notes its latest delivery and whether it was wasted on a Contract that did not count it", () => {
  const run = oreLines([{ title: "Contract 1", quotas: { "iron-ore": 5 }, seconds: 20 }]);
  expect(run.lastDelivery).toBeNull();
  // Coal lands first, at tick 60, and this Contract has no use for it.
  advance(run, 1);
  expect(run.lastDelivery).toEqual({ item: "coal", tick: 60, wasted: true });
  // The first Iron Ore lands alone at tick 165.
  advance(run, 1.75);
  expect(run.lastDelivery).toEqual({ item: "iron-ore", tick: 165, wasted: false });
});

type Spot = [x: number, y: number];

/**
 * Plays the reference factory for the shipped Contracts on the Seed "first snow". Each Contract's build lands in
 * one instant, the moment that Contract begins, so the time a Contract takes is its production time alone.
 * tests/e2e/beltline.spec.js builds the same factory through the UI.
 */
function playReferenceFactory() {
  const run = createRun(generateMap("first snow"));
  /**
   * Build actions spent on each Contract: one for every building placed, quarter turn of a placed building,
   * building demolished and Belt drag, however many corners the drag turns.
   */
  const actions = contracts.map(() => 0);
  /** The tick each Contract cleared. */
  const clearedAt: number[] = [];
  const act = () => actions[run.contractIndex]++;
  const tile = ([x, y]: Spot) => ({ x, y });
  const put = (kind: BuildingKind, spot: Spot, dir: Dir, recipe?: RecipeId) => {
    expect(place(run, kind, tile(spot), dir, recipe)).toBe(true);
    act();
  };
  const turn = (spot: Spot, quarterTurns: number) => {
    for (let i = 0; i < quarterTurns; i++) {
      expect(rotate(run, tile(spot))).toBe(true);
      act();
    }
  };
  const demolishAt = (...spots: Spot[]) => {
    for (const spot of spots) {
      expect(demolish(run, tile(spot))).toBe(true);
      act();
    }
  };
  const drag = (...corners: Spot[]) => {
    for (let i = 1; i < corners.length; i++) paintBelt(run, tile(corners[i - 1]), tile(corners[i]));
    act();
  };
  /** Runs the factory until the current Contract clears or the Run is lost. */
  const produce = () => {
    const contract = run.contractIndex;
    while (run.status === "running" && run.contractIndex === contract) step(run);
    clearedAt.push(run.tick);
  };

  // Contract 1: two Iron Ore lines, each through its own Iron Plate Processor on the Hub's east face.
  put("extractor", [14, 5], "south");
  put("extractor", [15, 5], "south");
  put("processor", [13, 7], "west");
  put("processor", [13, 8], "west");
  drag([14, 6], [14, 7], [13, 7]);
  drag([15, 6], [15, 8], [13, 8]);
  produce();

  // Contract 2: both ore lines now feed the lower Processor, which turns south into a Splitter.
  // The Splitter hands plates to a Circuit Processor and to the Belt under the Hub, which also carries
  // the Circuits in. One Copper Wire line feeds the Circuit Processor and a second runs straight into the Hub.
  turn([14, 7], 3);
  turn([13, 8], 3);
  put("splitter", [13, 9], "south");
  put("processor", [13, 10], "west", "circuit");
  drag([12, 10], [12, 8]);
  put("processor", [14, 10], "west", "copper-wire");
  put("extractor", [14, 13], "north");
  drag([14, 12], [14, 10]);
  put("processor", [11, 9], "north", "copper-wire");
  put("extractor", [15, 13], "south");
  drag([15, 14], [11, 14], [11, 9]);
  produce();

  // Contract 3 builds a line of its own for each thing a Power Core takes, and each opens a fresh Ore Vein.
  // The Power Core Processor replaces the Copper Wire Processor under the Hub, and a new Circuit Processor
  // beside it takes over the Belt that carried Circuits in. A Belt in the Splitter's place brings it plates.
  demolishAt([11, 9]);
  put("processor", [11, 9], "north", "power-core");
  demolishAt([12, 9]);
  put("processor", [12, 9], "west", "circuit");
  demolishAt([13, 9]);
  put("belt", [13, 9], "west");
  // Copper Wire: the old Circuit Processor and its wire line come out, and a new line runs in along their row.
  demolishAt([13, 10], [12, 10], [14, 10], [14, 11]);
  put("extractor", [17, 13], "north");
  put("processor", [17, 12], "north", "copper-wire");
  drag([17, 11], [17, 10], [12, 10], [12, 9]);
  // Iron Ore for the Circuits' plates joins the Belt the first two veins feed, which are all but spent.
  put("extractor", [15, 4], "east");
  drag([16, 4], [16, 8], [15, 8]);
  // Coal comes up from the south-west along the end of the Belt that brought Copper Ore to the Hub.
  demolishAt([11, 10], [11, 11]);
  put("extractor", [5, 13], "north");
  drag([5, 12], [5, 10], [11, 10], [11, 9]);
  // Iron Plates for the Power Cores come in from the north-west.
  put("extractor", [3, 5], "south");
  put("processor", [3, 6], "south");
  drag([3, 7], [3, 9], [11, 9]);
  produce();

  /** Seconds from each Contract's finished build to the delivery that cleared it. */
  const production = clearedAt.map((tick, i) => (tick - (clearedAt[i - 1] ?? 0)) / stepsPerSecond);
  return { run, actions, clearedAt, production };
}

test("the reference factory on the Seed \"first snow\" clears every shipped Contract on throughput, inside its deadline", () => {
  const { run, actions, clearedAt, production } = playReferenceFactory();
  expect(run.status).toBe("victory");
  expect(run.counted).toEqual({ "power-core": 18 });
  expect(clearedAt).toHaveLength(3);
  // The pacing model: with two lines a stage, a Contract takes about 50-60 s of production. Throughput, not
  // building speed, decides the Run, so no Contract clears inside 40 s of its build being done.
  for (const seconds of production) {
    expect(seconds).toBeGreaterThanOrEqual(40);
    expect(seconds).toBeLessThanOrEqual(65);
  }
  // Between 2:30 and 4:00 of production in all.
  expect(sum(production)).toBeGreaterThanOrEqual(150);
  expect(sum(production)).toBeLessThanOrEqual(240);
  // A build a player could make: no more than 60 actions across the Run.
  expect(sum(actions)).toBeLessThanOrEqual(60);

  const { cleared, seconds, oreLeft } = scorecard(run);
  expect(cleared).toBe(3);
  // Built in no time at all, the Run lasts as long as its production: 56 s, 55.25 s and 60.75 s.
  expect(seconds).toBe(172);
  expect(oreLeft).toBeGreaterThan(0.7);
  expect(oreLeft).toBeLessThan(0.8);
  // The factory sustains its last stage: every Ore Vein that Contract 3 opened still holds ore at Victory.
  for (const [x, y] of [[17, 13], [15, 4], [5, 13], [3, 5]]) expect(veinAt(run, { x, y })!.amount).toBeGreaterThan(0);
});

test("a novice who spends three seconds on each build action finishes the reference factory's Run in five to eight minutes", () => {
  // The novice model of issue #74: a player places one building or drags one Belt line every 3 s or so, and a
  // Contract's production starts once its build is done. A practised player builds faster and finishes sooner.
  const secondsPerAction = 3;
  const { actions, production } = playReferenceFactory();
  const building = actions.map(count => count * secondsPerAction);
  // Building eats into each Contract's deadline, and the novice still makes all three.
  contracts.forEach((contract, i) => expect(building[i] + production[i]).toBeLessThanOrEqual(contract.seconds));
  const runSeconds = sum(building) + sum(production);
  expect(runSeconds).toBeGreaterThanOrEqual(5 * 60);
  expect(runSeconds).toBeLessThanOrEqual(8 * 60);
});

test("a Processor's finished Item and the craft behind it both count toward what the Contract can still get", () => {
  // Four Iron Ore for four Iron Plates. With nowhere to push, the Processor ends up holding all of it:
  // a finished plate, a craft under way and two ore in stock.
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "iron-ore", amount: 4 }]), [
    { title: "Contract 1", quotas: { "iron-plate": 4 }, seconds: 600 },
  ]);
  place(run, "extractor", { x: 0, y: 1 }, "east");
  place(run, "processor", { x: 1, y: 1 }, "east");
  advance(run, 10);
  expect(veinAt(run, { x: 0, y: 1 })?.amount).toBe(0);
  expect(buildingAt(run, { x: 1, y: 1 })).toMatchObject({ output: "iron-plate", crafting: true, stock: { "iron-ore": 2 } });

  // Demolishing an empty Belt elsewhere makes the Run count its ore again.
  place(run, "belt", { x: 5, y: 3 }, "east");
  demolish(run, { x: 5, y: 3 });
  advance(run, 1);
  expect(run.status).toBe("running");

  for (let x = 2; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  advance(run, 20);
  expect([run.status, run.counted]).toEqual(["victory", { "iron-plate": 4 }]);
});

test("Rush Orders opens with a mixed contract and short deadlines", () => {
  const run = createRun(generateMap("remix:rush"), rushOrders);
  expect(currentContract(run).quotas).toEqual({ "iron-plate": 24, "copper-wire": 24 });
  expect(ticksLeft(run)).toBe(90 * stepsPerSecond);
  expect(place(run, "belt", { x: 0, y: 0 }, "east")).toBe(true);
  advance(run, 89);
  expect(run.status).toBe("running");
  advance(run, 1);
  expect(run.status).toBe("timeout");
});
