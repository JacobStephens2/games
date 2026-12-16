import { expect, test } from "vitest";
import { createStepper } from "../kit/timestep";
import {
  act, campfireAtDawn, campfireLimit, campfireTile, createIsland, daylightLimit, draftBoon, endDay, harvestOf, isLit, step,
  structureRule, tickNight, tileAction, type Island, type Raid, type Tile,
} from "./island";
import { boonNames, type Boon } from "./rules";

const revealedTiles = (island: Island) =>
  island.tiles.flatMap((tile, index) => tile.revealed ? [index] : []);

test("a Seed fixes the island, with only the Campfire and its four neighbours out of the Fog", () => {
  const island = createIsland("ember");
  expect(createIsland("ember")).toEqual(island);
  expect(createIsland("salt").tiles).not.toEqual(island.tiles);
  expect(island.tiles).toHaveLength(49);
  expect(campfireTile).toBe(24);
  expect(island.tiles[24].terrain).toBe("Campfire");
  expect(revealedTiles(island)).toEqual([17, 23, 24, 25, 31]);
  expect([17, 23, 25, 31].map(tile => island.tiles[tile].terrain).sort())
    .toEqual(["Forest", "Meadow", "Quarry", "Relic Shrine"]);
  expect(island).toMatchObject({
    seed: "ember", phase: "Daylight", night: 1, daylight: 6, campfire: 3,
    stock: { Wood: 0, Stone: 0, Relics: 0 },
  });
});

test("Rams march straight in from mid-shore and Skirmishers zigzag in from everywhere else on the shore", () => {
  const { vectors, raids } = createIsland("ember");
  expect([...vectors.Ram].sort((a, b) => a[0] - b[0])).toEqual([
    [3, 10, 17, 24], [21, 22, 23, 24], [27, 26, 25, 24], [45, 38, 31, 24],
  ]);
  expect(vectors.Skirmisher).toHaveLength(20);
  // Worked by hand from the north-west corner: sidestep, then advance, until it reaches the Campfire.
  expect(vectors.Skirmisher.find(path => path[0] === 0)).toEqual([0, 1, 8, 9, 16, 17, 24]);
  expect(vectors.Skirmisher.find(path => path[0] === 2)).toEqual([2, 9, 16, 17, 24]);
  // Night 1 telegraphs one Skirmisher raid, still offshore, on the Run's first Skirmisher vector.
  expect(raids).toEqual([{ kind: "Skirmisher", path: vectors.Skirmisher[0], step: -1, count: 2 }]);
});

// Seed "ember" deals a Relic Shrine north of the Campfire (17), a Quarry west (23), Meadow east (25)
// and a Forest south (31).
const ember = () => createIsland("ember");
const gather = (island: Island, ...tiles: number[]) => tiles.reduce((next, tile) => act(next, tile, "Gather"), island);

test("Explore lifts the Fog from a tile beside revealed land for one Daylight action", () => {
  const island = ember();
  expect(tileAction(island, 10, "Gather")).toBe("Explore");
  // Fog two tiles out has no revealed neighbour yet.
  expect(tileAction(island, 3, "Gather")).toBeNull();
  expect(act(island, 3, "Gather")).toBe(island);

  const explored = act(island, 10, "Gather");
  expect(island.tiles[10].revealed).toBe(false);
  expect(explored.tiles[10].revealed).toBe(true);
  expect(explored.daylight).toBe(5);
  expect(explored.events).toEqual([{ type: "explore", tile: 10, terrain: "Meadow" }]);
  expect(tileAction(explored, 3, "Gather")).toBe("Explore");
});

test("harvesting turns a Forest into 3 Wood, a Quarry into 2 Stone and a Relic Shrine into a Relic", () => {
  const island = ember();
  expect([31, 23, 17, 25].map(tile => tileAction(island, tile, "Gather"))).toEqual(["Harvest", "Harvest", "Harvest", null]);
  const wooded = act(island, 31, "Gather");
  expect(wooded.events).toEqual([{ type: "harvest", tile: 31, resource: "Wood", amount: 3 }]);
  const supplied = gather(wooded, 23, 17);
  expect(supplied.stock).toEqual({ Wood: 3, Stone: 2, Relics: 1 });
  expect(supplied.daylight).toBe(3);
  // A harvested tile is Meadow from then on.
  expect([31, 23, 17].map(tile => supplied.tiles[tile].terrain)).toEqual(["Meadow", "Meadow", "Meadow"]);
  expect(act(supplied, 31, "Gather")).toBe(supplied);
});

test("a structure spends its Wood and Stone and stands only on revealed, empty Meadow", () => {
  const island = ember();
  expect(tileAction(island, 25, "Palisade")).toBeNull();
  const supplied = gather(island, 31, 23);
  // Fog, a Quarry in the Fog, the Relic Shrine and the Campfire all refuse a structure.
  expect([10, 18, 17, 24].map(tile => tileAction(supplied, tile, "Palisade"))).toEqual([null, null, null, null]);

  const guarded = act(supplied, 25, "Palisade");
  expect(guarded.tiles[25].structure).toEqual({ kind: "Palisade", health: 2 });
  expect(guarded.stock).toEqual({ Wood: 2, Stone: 1, Relics: 0 });
  expect(guarded.events).toEqual([{ type: "build", tile: 25, structure: "Palisade", cleared: [] }]);
  expect(tileAction(guarded, 25, "Watchtower")).toBeNull();
  expect(tileAction(guarded, 25, "Gather")).toBeNull();

  const watched = act(guarded, 31, "Watchtower");
  expect(watched.tiles[31].structure).toEqual({ kind: "Watchtower", health: 1 });
  expect(watched.stock).toEqual({ Wood: 0, Stone: 0, Relics: 0 });
  expect(tileAction(watched, 23, "Brazier")).toBeNull();
});

test("Nightfall comes with the last Daylight action or an early End Day, and ends Daylight actions", () => {
  const spent = gather(ember(), 31, 23, 17, 10, 16, 18);
  expect(spent).toMatchObject({ phase: "Nightfall", daylight: 0, night: 1 });
  expect(spent.events.at(-1)).toEqual({ type: "nightfall" });

  const early = endDay(ember());
  expect(early).toMatchObject({ phase: "Nightfall", daylight: 0, events: [{ type: "nightfall" }] });
  expect(tileAction(early, 31, "Gather")).toBeNull();
  expect(act(early, 31, "Gather")).toBe(early);
  expect(endDay(early)).toBe(early);
});

const stocked = (island: Island): Island => ({ ...island, stock: { Wood: 20, Stone: 20, Relics: 0 } });
/** The island with some tiles replaced, to stage a board the rules can be read against. */
function withTiles(island: Island, patches: Record<number, Partial<Tile>>): Island {
  return { ...island, tiles: island.tiles.map((tile, index) => ({ ...tile, ...patches[index] })) };
}

test("a Brazier lifts the Fog from the eight tiles around it and lights the Watchtowers among them", () => {
  const cleared = gather(stocked(ember()), 31, 23);
  const watched = act(act(cleared, 31, "Watchtower"), 23, "Watchtower");
  expect([31, 23].map(tile => isLit(watched, tile))).toEqual([false, false]);

  const lit = act(watched, 25, "Brazier");
  expect(lit.tiles[25].structure).toEqual({ kind: "Brazier", health: 1 });
  // Tile 25 touches 17, 18, 19, 24, 26, 31, 32 and 33. Three were already out of the Fog.
  expect(lit.events).toEqual([{ type: "build", tile: 25, structure: "Brazier", cleared: [18, 19, 26, 32, 33] }]);
  expect(revealedTiles(lit)).toEqual([17, 18, 19, 23, 24, 25, 26, 31, 32, 33]);
  // The Watchtower diagonally beside the Brazier is lit. The one across the Campfire is not.
  expect([31, 23, 25].map(tile => isLit(lit, tile))).toEqual([true, false, false]);

  // The light stops at the shore.
  const corner = act(withTiles(stocked(ember()), { 0: { terrain: "Meadow", revealed: true } }), 0, "Brazier");
  expect(revealedTiles(corner)).toEqual([0, 1, 7, 8, 17, 23, 24, 25, 31]);
});

const palisade = { structure: { kind: "Palisade", health: 2 } } as const;
const watchtower = { structure: { kind: "Watchtower", health: 1 } } as const;
const brazier = { structure: { kind: "Brazier", health: 1 } } as const;
const fog = { revealed: false };

/** Nightfall on an island of open Meadow, staged with the given structures, Fog and raids. */
function nightfall(patches: Record<number, Partial<Tile>>, ...raids: Pick<Raid, "kind" | "path" | "count">[]) {
  const meadow = ember().tiles.map((tile, index): Tile =>
    index === campfireTile ? tile : { terrain: "Meadow", revealed: true, structure: null });
  const staged = withTiles({ ...ember(), tiles: meadow }, patches);
  return endDay({ ...staged, raids: raids.map(raid => ({ ...raid, step: -1 })) });
}
function ticks(island: Island, count: number) {
  for (let tick = 0; tick < count; tick++) island = tickNight(island);
  return island;
}
/** Where each raid stands, as a tile or null while it is offshore, and how many raiders it has left. */
const standing = (island: Island) => island.raids.map(({ path, step, count }) => [path[step] ?? null, count]);

// The southern vector, and a zigzag from the south-west shore that joins it at tile 31.
const south = [45, 38, 31, 24];
const zigzag = [44, 37, 30, 31, 24];
// The zigzag from the north-east corner, which passes tile 18 two steps from the Campfire.
const corner = [6, 5, 12, 11, 18, 17, 24];

test("unopposed raiders land, march at their own speed and each cost the Campfire 1 health", () => {
  const night = nightfall({}, { kind: "Skirmisher", path: zigzag, count: 2 }, { kind: "Ram", path: south, count: 1 });
  expect(standing(night)).toEqual([[null, 2], [null, 1]]);
  // Every raid spends its first tick landing. After that a Skirmisher covers 2 tiles to a Ram's 1.
  expect(standing(ticks(night, 1))).toEqual([[44, 2], [45, 1]]);
  expect(standing(ticks(night, 2))).toEqual([[30, 2], [38, 1]]);
  const breached = ticks(night, 3);
  expect(standing(breached)).toEqual([[24, 0], [31, 1]]);
  expect(breached.campfire).toBe(1);
  expect(breached.events).toEqual([{ type: "breach", raid: 0, damage: 2 }]);
  const out = ticks(night, 4);
  expect(out.campfire).toBe(0);
  expect(out.events).toEqual([{ type: "breach", raid: 1, damage: 1 }]);
  expect(out.phase).toBe("Nightfall");
});

test("a Palisade holds Skirmishers for two strikes and a Ram smashes it in one", () => {
  const skirmish = nightfall({ 31: palisade }, { kind: "Skirmisher", path: zigzag, count: 2 });
  const first = ticks(skirmish, 3);
  expect(standing(first)).toEqual([[30, 2]]);
  expect(first.tiles[31].structure).toEqual({ kind: "Palisade", health: 1 });
  expect(first.events).toEqual([{ type: "strike", raid: 0, tile: 31, structure: "Palisade", broke: false }]);
  const second = ticks(skirmish, 4);
  expect(standing(second)).toEqual([[30, 2]]);
  expect(second.tiles[31].structure).toBeNull();
  expect(second.events).toEqual([{ type: "strike", raid: 0, tile: 31, structure: "Palisade", broke: true }]);
  expect(standing(ticks(skirmish, 5))).toEqual([[24, 0]]);

  const ram = nightfall({ 31: palisade }, { kind: "Ram", path: south, count: 1 });
  const smashed = ticks(ram, 3);
  expect(standing(smashed)).toEqual([[38, 1]]);
  expect(smashed.tiles[31].structure).toBeNull();
  expect(smashed.events).toEqual([{ type: "strike", raid: 0, tile: 31, structure: "Palisade", broke: true }]);
  expect(standing(ticks(ram, 4))).toEqual([[31, 1]]);
});

test("a Palisade on the shore keeps raiders offshore until it falls", () => {
  const night = nightfall({ 45: palisade }, { kind: "Skirmisher", path: south, count: 1 });
  expect(standing(ticks(night, 2))).toEqual([[null, 1]]);
  expect(ticks(night, 2).tiles[45].structure).toBeNull();
  expect(standing(ticks(night, 3))).toEqual([[45, 1]]);
});

test("a Watchtower volleys at one raid a tick, within 2 tiles walked and never into the Fog", () => {
  // Tile 23 is 2 tiles from 31 and 1 from the Campfire, but 3 from 38.
  const night = nightfall({ 23: watchtower }, { kind: "Skirmisher", path: south, count: 3 });
  expect(ticks(night, 1).events).toEqual([]);
  const inRange = ticks(night, 2);
  expect(standing(inRange)).toEqual([[31, 2]]);
  expect(inRange.events).toEqual([{ type: "volley", watchtower: 23, raid: 0, tile: 31, routed: 1, lit: false }]);
  const arrived = ticks(night, 3);
  // The last volley lands before the survivors reach the flames.
  expect(arrived.events).toEqual([
    { type: "volley", watchtower: 23, raid: 0, tile: 24, routed: 1, lit: false },
    { type: "breach", raid: 0, damage: 1 },
  ]);
  expect(arrived.campfire).toBe(2);

  const hidden = nightfall({ 23: watchtower, 31: fog }, { kind: "Skirmisher", path: south, count: 3 });
  expect(ticks(hidden, 2).events).toEqual([]);
  expect(standing(ticks(hidden, 2))).toEqual([[31, 3]]);

  // Two raids in range of the Watchtower on 25: it volleys once, at the raid nearest the Campfire.
  const pair = nightfall(
    { 25: watchtower },
    { kind: "Skirmisher", path: corner, count: 2 }, { kind: "Skirmisher", path: south, count: 3 },
  );
  const both = ticks(pair, 3);
  expect(standing(both)).toEqual([[18, 2], [24, 0]]);
  expect(both.events).toEqual([
    { type: "volley", watchtower: 25, raid: 1, tile: 24, routed: 1, lit: false },
    { type: "breach", raid: 1, damage: 1 },
  ]);
});

test("armor turns a plain volley, so only a Watchtower lit by a Brazier wounds a Ram", () => {
  const plain = nightfall({ 23: watchtower }, { kind: "Ram", path: south, count: 2 });
  const glanced = ticks(plain, 3);
  expect(glanced.events).toEqual([{ type: "volley", watchtower: 23, raid: 0, tile: 31, routed: 0, lit: false }]);
  expect(ticks(plain, 4).campfire).toBe(1);

  // Tile 22 is beside the Watchtower on 23 and off the vector.
  const lit = nightfall({ 23: watchtower, 22: brazier }, { kind: "Ram", path: south, count: 2 });
  expect(ticks(lit, 3).events).toEqual([{ type: "volley", watchtower: 23, raid: 0, tile: 31, routed: 1, lit: true }]);
  const stopped = ticks(lit, 4);
  expect(standing(stopped)).toEqual([[24, 0]]);
  expect(stopped.events).toEqual([{ type: "volley", watchtower: 23, raid: 0, tile: 24, routed: 1, lit: true }]);
  expect(stopped.campfire).toBe(3);

  // A lit volley routs 2 Skirmishers, and a plain Watchtower picks the Skirmishers it can wound over a nearer Ram.
  const mixed = nightfall(
    { 25: watchtower },
    { kind: "Ram", path: south, count: 1 }, { kind: "Skirmisher", path: corner, count: 2 },
  );
  // On the third tick the Ram stands on 31, one step out, and the Skirmishers on 18, two steps out.
  expect(ticks(mixed, 3).events).toEqual([{ type: "volley", watchtower: 25, raid: 1, tile: 18, routed: 1, lit: false }]);
  const bright = nightfall({ 23: watchtower, 22: brazier }, { kind: "Skirmisher", path: south, count: 3 });
  expect(standing(ticks(bright, 2))).toEqual([[31, 1]]);
});

test("raiders break any structure in their way, and a broken Brazier lights nothing but leaves the Fog lifted", () => {
  const stockedDay = withTiles(stocked(ember()), { 30: { terrain: "Meadow", revealed: true } });
  const built = act(act(gather(stockedDay, 31), 31, "Watchtower"), 30, "Brazier");
  expect(isLit(built, 31)).toBe(true);
  expect(built.tiles[37].revealed).toBe(true);
  // Seed "ember" lands Night 1's Skirmishers on 44, and their zigzag crosses the Brazier on 30.
  expect(built.raids[0].path).toEqual(zigzag);
  // They land on 44, then march to 37 and break the Brazier in their way. The Watchtower answers unlit.
  const struck = ticks(endDay(built), 2);
  expect(struck.events).toEqual([
    { type: "strike", raid: 0, tile: 30, structure: "Brazier", broke: true },
    { type: "volley", watchtower: 31, raid: 0, tile: 37, routed: 1, lit: false },
  ]);
  expect(struck.tiles[30].structure).toBeNull();
  expect(isLit(struck, 31)).toBe(false);
  expect(struck.tiles[37].revealed).toBe(true);
});

function steps(island: Island, count: number) {
  for (let taken = 0; taken < count; taken++) island = step(island);
  return island;
}

test("Nightfall keeps its own beat: fixed steps alone resolve a Night tick on every 37th step, not before", () => {
  const night = nightfall({}, { kind: "Skirmisher", path: zigzag, count: 2 }, { kind: "Ram", path: south, count: 1 });
  // 36 steps in, the raids still wait offshore and Nightfall is still the latest news.
  const waiting = steps(night, 36);
  expect(standing(waiting)).toEqual([[null, 2], [null, 1]]);
  expect(waiting.events).toEqual([{ type: "nightfall" }]);
  // The 37th step lands them.
  expect(standing(steps(night, 37))).toEqual([[44, 2], [45, 1]]);
  // The beat starts over: the second tick comes on step 74 and the third, the breach, on step 111.
  expect(standing(steps(night, 73))).toEqual([[44, 2], [45, 1]]);
  expect(standing(steps(night, 74))).toEqual([[30, 2], [38, 1]]);
  expect(steps(night, 110).campfire).toBe(3);
  const breached = steps(night, 111);
  expect(breached.campfire).toBe(1);
  expect(breached.events).toEqual([{ type: "breach", raid: 0, damage: 2 }]);
});

test("the same Seed and Daylight commands give the same Night, step for step, at any frame rate", () => {
  const day = () => endDay(act(gather(ember(), 31, 23), 23, "Watchtower"));
  // Night 1 is over on its fourth tick, step 148. Every step along the way matches a second playthrough.
  let first = day();
  let second = day();
  for (let taken = 1; taken <= 148; taken++) {
    first = step(first);
    second = step(second);
    expect(second).toEqual(first);
    expect(first.phase).toBe(taken < 148 ? "Nightfall" : "Daylight");
  }
  expect(first).toMatchObject({ night: 2, campfire: 2, nightsSurvived: 1, events: [{ type: "dawn" }] });
  // The fixed steps play the Night the ticks play.
  expect(first).toEqual(ticks(day(), 4));

  // 2 seconds of frames are 120 fixed steps whatever the display's refresh rate.
  const [at60, at120, at144] = [60, 120, 144].map(hertz => {
    let night = day();
    const advance = createStepper(() => {
      night = step(night);
    });
    for (let frame = 0; frame < 2 * hertz; frame++) advance(1 / hertz);
    return night;
  });
  expect(at60).toEqual(steps(day(), 120));
  expect(at120).toEqual(at60);
  expect(at144).toEqual(at60);
});

test("fixed steps move nothing in Daylight or after the Run, and a tick resolved by hand restarts the beat", () => {
  const island = ember();
  expect(step(island)).toBe(island);

  // Ticked by hand 20 steps into the beat, the next tick is a full 37 steps away.
  const night = nightfall({}, { kind: "Ram", path: south, count: 1 });
  const landed = tickNight(steps(night, 20));
  expect(standing(landed)).toEqual([[45, 1]]);
  expect(standing(steps(landed, 36))).toEqual([[45, 1]]);
  expect(standing(steps(landed, 37))).toEqual([[38, 1]]);

  const over = { ...island, phase: "Defeat" as const };
  expect(step(over)).toBe(over);
});

test("the step that ends the Run leaves the beat at 0, like every step that resolves a Night tick", () => {
  // A Campfire already out: the first Night tick, on the 37th fixed step, closes the Night in Defeat.
  const doomed = endDay({ ...ember(), campfire: 0 });
  expect(steps(doomed, 36)).toMatchObject({ phase: "Nightfall", beat: 36 });
  expect(steps(doomed, 37)).toMatchObject({ phase: "Defeat", beat: 0 });
});

/** Ends the day at once and plays the Night out to the next Daylight or the end of the Run. */
function sleep(island: Island) {
  let night = endDay(island);
  for (let tick = 0; tick < 20 && night.phase === "Nightfall"; tick++) night = tickNight(night);
  expect(night.phase).not.toBe("Nightfall");
  return night;
}
/** Opens the day with no Dawn Boon drafted, to read the Nights as the bare rules fight them. */
const undrafted = (island: Island): Island => ({ ...island, offer: null });

test("a Night the Campfire survives gives way to a new Daylight and a wider raid on the same vectors", () => {
  const island = ember();
  // Unopposed, Night 1's two Skirmishers reach the Campfire on the third tick.
  const breached = ticks(endDay(island), 3);
  expect(breached).toMatchObject({ phase: "Nightfall", campfire: 1 });
  const dawn = tickNight(breached);
  expect(dawn).toMatchObject({
    phase: "Daylight", night: 2, daylight: 6, campfire: 1, nightsSurvived: 1, result: null, events: [{ type: "dawn" }],
  });
  expect(dawn.raids).toEqual([
    { kind: "Skirmisher", path: island.vectors.Skirmisher[0], step: -1, count: 2 },
    { kind: "Ram", path: island.vectors.Ram[0], step: -1, count: 1 },
  ]);
});

test("five Nights survived is Victory, scored on Relics, Nights and the structures still standing", () => {
  // A Campfire that cannot burn down in five Nights, to count every raid as it lands.
  let island: Island = { ...act(gather(stocked(ember()), 17, 23), 23, "Palisade"), campfire: 99 };
  const landed: [skirmishers: number, rams: number][] = [];
  for (let night = 1; night <= 5; night++) {
    expect(island).toMatchObject({ phase: "Daylight", night, nightsSurvived: night - 1 });
    const count = (kind: string) =>
      island.raids.filter(raid => raid.kind === kind).reduce((total, raid) => total + raid.count, 0);
    landed.push([count("Skirmisher"), count("Ram")]);
    expect(new Set(island.raids.map(raid => raid.path[0])).size).toBe(island.raids.length);
    island = sleep(island);
    // Each of the first four Nights survived ends on a draft. The fifth ends the Run.
    if (night < 5) expect(island.offer).toHaveLength(3);
    island = undrafted(island);
  }
  expect(landed).toEqual([[2, 0], [2, 1], [3, 2], [5, 2], [6, 4]]);
  expect(island).toMatchObject({ phase: "Victory", nightsSurvived: 5, boons: [], offer: null, events: [] });
  // 1 Relic at 100, 5 Nights at 50, the Palisade west of the Campfire at 10 and 100 for Victory.
  expect(island.result).toEqual({ relics: 1, nightsSurvived: 5, structures: 1, score: 460 });
  expect(tickNight(island)).toBe(island);
  expect(act(island, 31, "Gather")).toBe(island);
});

test("the Run ends in Defeat on the Night the Campfire goes out, keeping the Nights already survived", () => {
  const firstDay = act(gather(ember(), 31, 23, 17), 23, "Palisade");
  const secondDay = undrafted(sleep(firstDay));
  expect(secondDay).toMatchObject({ phase: "Daylight", night: 2, campfire: 1 });
  const defeat = sleep(secondDay);
  expect(defeat).toMatchObject({ phase: "Defeat", night: 2, campfire: 0, nightsSurvived: 1, offer: null });
  // 1 Relic, 1 Night and the Palisade no raid crossed. No Victory bonus.
  expect(defeat.result).toEqual({ relics: 1, nightsSurvived: 1, structures: 1, score: 160 });
  expect(tickNight(defeat)).toBe(defeat);
});

test("a Night survived offers three Dawn Boons the Seed fixes, and Daylight waits on the draft", () => {
  const dawn = sleep(ember());
  expect(dawn).toMatchObject({ phase: "Daylight", night: 2, boons: [], events: [{ type: "dawn" }] });
  expect(dawn.offer).toHaveLength(3);
  expect(new Set(dawn.offer).size).toBe(3);
  for (const boon of dawn.offer!) expect(boonNames).toContain(boon);
  // The same Seed deals the same draft, and across Seeds the drafts differ.
  expect(sleep(ember()).offer).toEqual(dawn.offer);
  const drafts = ["ember", "salt", "tide", "gull", "kelp", "reef"].map(seed => sleep(createIsland(seed)).offer!.join());
  expect(new Set(drafts).size).toBeGreaterThan(1);

  // No Daylight action and no End Day until a Dawn Boon on offer is drafted.
  expect(tileAction(dawn, 31, "Gather")).toBeNull();
  expect(act(dawn, 31, "Gather")).toBe(dawn);
  expect(endDay(dawn)).toBe(dawn);
  const refused = boonNames.find(boon => !dawn.offer!.includes(boon))!;
  expect(draftBoon(dawn, refused)).toBe(dawn);

  const [picked] = dawn.offer!;
  const drafted = draftBoon(dawn, picked);
  expect(drafted).toMatchObject({ phase: "Daylight", night: 2, boons: [picked], offer: null });
  expect(drafted.events).toEqual([{ type: "draft", boon: picked }]);
  expect(tileAction(drafted, 31, "Gather")).toBe("Harvest");
  // A Dawn Boon is drafted once a dawn.
  expect(draftBoon(drafted, picked)).toBe(drafted);
});

test("four drafts in a Run never offer a Dawn Boon the Run already holds", () => {
  let island: Island = { ...ember(), campfire: 99 };
  for (let night = 1; night <= 4; night++) {
    island = sleep(island);
    expect(island.offer).toHaveLength(3);
    for (const boon of island.offer!) expect(island.boons).not.toContain(boon);
    island = draftBoon(island, island.offer![night % 3]);
    expect(island.boons).toHaveLength(night);
  }
  expect(new Set(island.boons).size).toBe(4);
});

/** The island after drafting a Dawn Boon, staged as the only one on offer. */
const withBoon = (island: Island, boon: Boon) => draftBoon({ ...island, offer: [boon] }, boon);

test("Long Dawn gives every Daylight 1 more action, from the day it is drafted", () => {
  const dawn = sleep({ ...ember(), campfire: 99 });
  expect([dawn.daylight, daylightLimit(dawn)]).toEqual([6, 6]);
  const long = withBoon(dawn, "Long Dawn");
  expect([long.daylight, daylightLimit(long)]).toEqual([7, 7]);
  // Seven actions on tiles 31, 23, 17, 10, 16, 18 and 22 bring Nightfall, and the day after is as long.
  const spent = gather(long, 31, 23, 17, 10, 16, 18);
  expect(spent).toMatchObject({ phase: "Daylight", daylight: 1 });
  expect(gather(spent, 22).phase).toBe("Nightfall");
  expect(sleep(long).daylight).toBe(7);
  expect(withBoon(dawn, "Far Sight").daylight).toBe(6);
});

test("Banked Coals raises the Campfire's limit by 1 and its health with it", () => {
  // Unopposed, Night 1 leaves the Campfire at 1 of 3.
  const dawn = sleep(ember());
  expect([dawn.campfire, campfireLimit(dawn)]).toEqual([1, 3]);
  const banked = withBoon(dawn, "Banked Coals");
  expect([banked.campfire, campfireLimit(banked)]).toEqual([2, 4]);

  // Night 2 lands 2 Skirmishers and a Ram unopposed: 3 damage, which only a Campfire of 4 outlasts.
  const full = { ...dawn, campfire: 3 };
  expect(sleep(undrafted(full)).phase).toBe("Defeat");
  expect(sleep(withBoon(full, "Banked Coals"))).toMatchObject({ phase: "Daylight", night: 3, campfire: 1 });
});

test("Rich Harvest adds 1 to the Wood of every Forest and the Stone of every Quarry", () => {
  const dawn = sleep({ ...ember(), campfire: 99 });
  const rich = withBoon(dawn, "Rich Harvest");
  expect(harvestOf(rich, "Forest")).toEqual({ resource: "Wood", amount: 4 });
  const wooded = act(rich, 31, "Gather");
  expect(wooded.events).toEqual([{ type: "harvest", tile: 31, resource: "Wood", amount: 4 }]);
  // A Relic Shrine still yields its one Relic.
  expect(gather(wooded, 23, 17).stock).toEqual({ Wood: 4, Stone: 3, Relics: 1 });
  expect(gather(undrafted(dawn), 31, 23, 17).stock).toEqual({ Wood: 3, Stone: 2, Relics: 1 });
  expect(harvestOf(rich, "Meadow")).toBeUndefined();
});

/** The island holding Dawn Boons, staged the way `nightfall` stages its structures. */
const holding = (island: Island, ...boons: Boon[]): Island => ({ ...island, boons });

test("Far Sight lets every Watchtower volley 1 tile further", () => {
  // Tile 25 is 3 tiles walked from 30, where the zigzag stands on its second tick.
  const night = nightfall({ 25: watchtower }, { kind: "Skirmisher", path: zigzag, count: 2 });
  expect(structureRule(night, "Watchtower").range).toBe(2);
  expect(ticks(night, 2).events).toEqual([]);
  expect(ticks(night, 3).campfire).toBe(2);

  const far = holding(night, "Far Sight");
  expect(structureRule(far, "Watchtower").range).toBe(3);
  expect(ticks(far, 2).events).toEqual([{ type: "volley", watchtower: 25, raid: 0, tile: 30, routed: 1, lit: false }]);
  // The second volley routs the last Skirmisher on the Campfire's own tile.
  expect(ticks(far, 3).campfire).toBe(3);
  // Further, but still never into the Fog.
  const hidden = holding(nightfall({ 25: watchtower, 30: fog }, { kind: "Skirmisher", path: zigzag, count: 2 }), "Far Sight");
  expect(ticks(hidden, 2).events).toEqual([]);
});

test("Ironbound Stakes adds a strike to every Palisade, standing or yet to be built", () => {
  // A Palisade on the Meadow east of the Campfire, which Night 1's Skirmishers never cross.
  const guarded = act(stocked({ ...ember(), campfire: 99 }), 25, "Palisade");
  const dawn = sleep(guarded);
  expect(dawn.tiles[25].structure).toEqual({ kind: "Palisade", health: 2 });

  const bound = withBoon(dawn, "Ironbound Stakes");
  expect(structureRule(bound, "Palisade").health).toBe(3);
  expect(bound.tiles[25].structure).toEqual({ kind: "Palisade", health: 3 });
  expect(act(gather(bound, 31), 31, "Palisade").tiles[31].structure).toEqual({ kind: "Palisade", health: 3 });
  // No other structure is any sturdier.
  expect(act(gather(bound, 31), 31, "Watchtower").tiles[31].structure).toEqual({ kind: "Watchtower", health: 1 });

  // Night 2's Ram marches in from the east shore and needs two strikes where one used to do.
  expect(dawn.raids[1]).toMatchObject({ kind: "Ram", path: [27, 26, 25, 24] });
  const struck = ticks(endDay(bound), 3);
  expect(struck.tiles[25].structure).toEqual({ kind: "Palisade", health: 1 });
  expect(struck.events).toContainEqual({ type: "strike", raid: 1, tile: 25, structure: "Palisade", broke: false });
  expect(ticks(endDay(undrafted(dawn)), 3).tiles[25].structure).toBeNull();
});

test("Ember Splash routs 1 raider a tick from every raid in a Brazier's light, and armor turns it", () => {
  // The Brazier on 36 lights 28, 30 and 44. Both raids cross its light twice on their way in.
  const west = [28, 29, 30, 31, 24];
  const raids = [{ kind: "Skirmisher", path: zigzag, count: 3 }, { kind: "Skirmisher", path: west, count: 2 }] as const;
  const plain = nightfall({ 36: brazier }, ...raids);
  expect(structureRule(plain, "Brazier").splash).toBe(0);
  expect(ticks(plain, 2).events).toEqual([]);
  expect(ticks(plain, 3).campfire).toBe(0);

  const embers = holding(plain, "Ember Splash");
  expect(structureRule(embers, "Brazier").splash).toBe(1);
  expect(ticks(embers, 1).events).toEqual([
    { type: "embers", raid: 0, tile: 44, routed: 1 }, { type: "embers", raid: 1, tile: 28, routed: 1 },
  ]);
  const second = ticks(embers, 2);
  expect(second.events).toEqual([
    { type: "embers", raid: 0, tile: 30, routed: 1 }, { type: "embers", raid: 1, tile: 30, routed: 1 },
  ]);
  expect(standing(second)).toEqual([[30, 1], [30, 0]]);
  // The Campfire's own tile is out of this Brazier's light, so the last Skirmisher gets through.
  const third = ticks(embers, 3);
  expect(third.events).toEqual([{ type: "breach", raid: 0, damage: 1 }]);
  expect(third.campfire).toBe(2);

  // Two Braziers that light the same tile rout 1 there, not 2: like their light, embers do not stack.
  const doubled = holding(nightfall({ 36: brazier, 22: brazier }, raids[0]), "Ember Splash");
  expect(standing(ticks(doubled, 2))).toEqual([[30, 1]]);
  // A Ram's armor turns the embers, and they say nothing of it.
  const ram = holding(nightfall({ 36: brazier }, { kind: "Ram", path: zigzag, count: 1 }), "Ember Splash");
  expect(ticks(ram, 1).events).toEqual([]);
  expect(standing(ticks(ram, 1))).toEqual([[44, 1]]);
  // Embers fall before the volleys, so the lit Watchtower on 43 has no one left to loose at.
  const watched = holding(nightfall({ 36: brazier, 43: watchtower }, { kind: "Skirmisher", path: zigzag, count: 1 }), "Ember Splash");
  expect(ticks(watched, 1).events).toEqual([{ type: "embers", raid: 0, tile: 44, routed: 1 }]);
});

test("Salvage returns the Wood and Stone of every structure raiders break", () => {
  // A Ram on the southern vector smashes the Palisade on 31 on its third tick.
  const plain = nightfall({ 31: palisade }, { kind: "Ram", path: south, count: 1 });
  const strike = { type: "strike", raid: 0, tile: 31, structure: "Palisade", broke: true };
  expect(ticks(plain, 3).events).toEqual([strike]);
  expect(ticks(plain, 3).stock).toEqual({ Wood: 0, Stone: 0, Relics: 0 });

  const salvaged = ticks(holding(plain, "Salvage"), 3);
  expect(salvaged.events).toEqual([strike, { type: "salvage", tile: 31, structure: "Palisade" }]);
  expect(salvaged.stock).toEqual({ Wood: 1, Stone: 1, Relics: 0 });
  expect(salvaged.tiles[31].structure).toBeNull();

  // A Watchtower returns its own cost, and a strike that leaves a Palisade standing returns nothing.
  const tower = holding(nightfall({ 31: watchtower }, { kind: "Ram", path: south, count: 1 }), "Salvage");
  expect(ticks(tower, 3).stock).toEqual({ Wood: 2, Stone: 1, Relics: 0 });
  const held = holding(nightfall({ 31: palisade }, { kind: "Skirmisher", path: zigzag, count: 1 }), "Salvage");
  expect(ticks(held, 3).events).toEqual([{ type: "strike", raid: 0, tile: 31, structure: "Palisade", broke: false }]);
  expect(ticks(held, 3).stock).toEqual({ Wood: 0, Stone: 0, Relics: 0 });
});

test("the same Seed, commands and drafts replay the same Run, step for step, through a draft and a second Night", () => {
  const play = () => {
    let island = endDay(act(gather(ember(), 31, 23), 23, "Watchtower"));
    while (island.phase === "Nightfall") island = step(island);
    island = endDay(gather(draftBoon(island, island.offer![1]), 17));
    while (island.phase === "Nightfall") island = step(island);
    return island;
  };
  const run = play();
  expect(run.boons).toHaveLength(1);
  expect(run.phase).not.toBe("Nightfall");
  expect(play()).toEqual(run);
});

test("the dawn forecast updates after building without touching the live island", () => {
  const island = ember();
  expect(campfireAtDawn(island)).toBe(1);
  const defended = act(gather(island, 31, 23), 23, "Watchtower");
  expect(campfireAtDawn(defended)).toBe(2);
  expect(campfireAtDawn(act(defended, 31, "Palisade"))).toBe(2);
  expect(campfireAtDawn(gather(defended, 30))).toBe(3);
  expect(island).toEqual(ember());
});

test("Gold Rush gives one regular night to learn before the raids grow", () => {
  const island = createIsland("remix:gold");
  const shrine = island.tiles.findIndex(tile => tile.revealed && tile.terrain === "Relic Shrine");
  expect(campfireAtDawn(island)).toBe(1);
  const dawn = (start: Island) => {
    let next = endDay(start);
    while (next.phase === "Nightfall") next = tickNight(next);
    return next;
  };
  expect(dawn(island).raids[0].count).toBe(dawn(createIsland("gold")).raids[0].count + 1);
  const next = act({ ...island, daylight: 1 }, shrine, "Gather");
  expect(next).toMatchObject({ phase: "Daylight", daylight: daylightLimit(island), stock: { Relics: 1 } });
  expect(next.tiles[shrine].terrain).toBe("Meadow");
});
