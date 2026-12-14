import { expect, test } from "vitest";
import {
  buildingAt, createRun, demolish, dirs, type GameMap, generateMap, paintBelt, place, rotate, type Run, step,
  ticksPerSecond, type Vein, veinAt,
} from "./sim";

// A hand-laid strip: the Hub's west face is at x = 8 on rows 1 and 2.
function mapWith(veins: Vein[]): GameMap {
  return { width: 10, height: 4, hub: { x: 8, y: 1 }, veins };
}

function advance(run: Run, seconds: number) {
  for (let i = 0; i < seconds * ticksPerSecond; i++) step(run);
}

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

test("an Extractor mines its finite vein dry and Belts carry every ore into the Hub", () => {
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "copper-ore", amount: 5 }]));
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
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "iron-ore", amount: 12 }]));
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

test("a Processor refuses ore its recipe cannot use, and the blocked Extractor stops mining", () => {
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "coal", amount: 9 }]));
  place(run, "extractor", { x: 0, y: 1 }, "east");
  place(run, "processor", { x: 1, y: 1 }, "east");
  for (let x = 2; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  advance(run, 60);
  expect(veinAt(run, { x: 0, y: 1 })?.amount).toBe(8);
  expect(run.delivered).toEqual({});
});

// Extractor (0,1) → seven Belts along row 1 → Hub.
function beltLine(amount: number, extractorDir: "north" | "east" = "east") {
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "iron-ore", amount }]));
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
  const run = createRun(mapWith([]));
  place(run, "processor", { x: 5, y: 2 }, "north");
  place(run, "belt", { x: 1, y: 0 }, "north");
  paintBelt(run, { x: 1, y: 0 }, { x: 3, y: 0 });
  paintBelt(run, { x: 3, y: 0 }, { x: 3, y: 2 });
  // A fast diagonal drag still lays a contiguous line, across first and then down.
  paintBelt(run, { x: 3, y: 2 }, { x: 6, y: 3 });

  const laid = (x: number, y: number) => {
    const building = buildingAt(run, { x, y });
    return building && `${building.kind} ${building.dir}`;
  };
  expect([laid(1, 0), laid(2, 0), laid(3, 0)]).toEqual(["belt east", "belt east", "belt south"]);
  expect([laid(3, 1), laid(3, 2), laid(4, 2)]).toEqual(["belt south", "belt east", "belt east"]);
  expect([laid(5, 2), laid(6, 2), laid(6, 3)]).toEqual(["processor north", "belt south", "belt south"]);
});

test("an Overclock Beacon occupies its tile and takes no items", () => {
  const run = beltLine(4);
  demolish(run, { x: 1, y: 1 });
  expect(place(run, "beacon", { x: 1, y: 1 }, "east")).toBe(true);
  expect(place(run, "belt", { x: 1, y: 1 }, "east")).toBe(false);
  advance(run, 10);
  expect(veinAt(run, { x: 0, y: 1 })?.amount).toBe(3);
  expect(run.delivered).toEqual({});
});

test("delivering 24 Iron Plates completes Contract 1 and stops the Run's clock", () => {
  const run = createRun(mapWith([{ x: 0, y: 1, ore: "iron-ore", amount: 30 }]));
  place(run, "extractor", { x: 0, y: 1 }, "east");
  place(run, "processor", { x: 1, y: 1 }, "east");
  for (let x = 2; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");

  // One Processor crafts a plate every 1.5 s, so 24 plates take a little over 36 s.
  advance(run, 30);
  expect(run.status).toBe("running");
  expect(run.delivered["iron-plate"]).toBeLessThan(24);

  advance(run, 30);
  expect(run.status).toBe("complete");
  expect(run.delivered).toEqual({ "iron-plate": 24 });
  expect(run.tick / ticksPerSecond).toBeGreaterThan(36);
  expect(run.tick / ticksPerSecond).toBeLessThan(42);

  const { tick } = run;
  const left = veinAt(run, { x: 0, y: 1 })?.amount;
  advance(run, 30);
  expect(run.tick).toBe(tick);
  expect(veinAt(run, { x: 0, y: 1 })?.amount).toBe(left);
  expect(run.delivered).toEqual({ "iron-plate": 24 });
});

test("raw Iron Ore delivered to the Hub does not count toward Contract 1", () => {
  const run = beltLine(30);
  advance(run, 60);
  expect(run.delivered).toEqual({ "iron-ore": 30 });
  expect(run.status).toBe("running");
});

test("the same Seed and the same build inputs replay to the same Run", () => {
  function play() {
    const map = generateMap("first snow");
    const run = createRun(map);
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
  const run = play();
  expect(play()).toEqual(run);
  expect(run.tick).toBe(1200);
  const mined = generateMap("first snow").veins.filter(vein => veinAt(run, vein)!.amount < vein.amount);
  expect(mined.length).toBeGreaterThan(0);
});
