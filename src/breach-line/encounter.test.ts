import { expect, test, vi } from "vitest";
import {
  boardSize, coverHp, fullGridIntegrity, squadRoles, swarmRoles, turnLimit, abilityTargets, createEncounter, endTurn,
  forecastIntents, fullHp, moveUnit, reachableTiles, squadOf, swarmOf, terrainAt, undoMove, unitAt, useAbility,
  type Direction, type Encounter, type SquadRole, type SwarmRole, type Terrain, type Tile,
} from "./encounter";
import { type PerkId } from "./perks";

const squadLetters: Record<string, SquadRole> = { V: "vanguard", M: "marksman", T: "tactician" };
const swarmLetters: Record<string, SwarmRole> = { k: "skitter", r: "ram", p: "spitter" };

// Draws an Encounter, two characters per tile: the ground, then what stands on it.
// Ground: . low, ^ high, o pit, * fire. Standing: . nothing, # Cover, R Relay Node,
// V M T the squad, k Skitter, r Ram, p Spitter. Swarm Intents follow reading order.
function drawn(layout: string, intents: Direction[] = []): Encounter {
  const encounter: Encounter = {
    turn: 1, gridIntegrity: fullGridIntegrity, coverCharges: 2, perks: [],
    board: [], units: [], outcome: null, events: [], undo: null,
  };
  const rows = layout.trim().split("\n").map(row => row.trim().split(/\s+/));
  expect(rows.map(row => row.length)).toEqual(Array(boardSize).fill(boardSize));
  rows.forEach((row, y) => row.forEach(([ground, standing], x) => {
    const terrain: Terrain = {
      high: ground === "^",
      hazard: ground === "o" ? "pit" : ground === "*" ? "fire" : null,
      cover: standing === "#" ? coverHp : 0,
      relay: standing === "R",
    };
    encounter.board.push(terrain);
    const squadRole = squadLetters[standing];
    const swarmRole = swarmLetters[standing];
    if (squadRole) {
      encounter.units.push({
        id: squadRole, side: "squad", role: squadRole, x, y, hp: squadRoles[squadRole].hp, moved: false, acted: false,
      });
    } else if (swarmRole) {
      const nth = encounter.units.filter(unit => unit.side === "swarm").length;
      encounter.units.push({
        id: `${swarmRole}-${nth + 1}`, side: "swarm", role: swarmRole, x, y,
        hp: swarmRoles[swarmRole].hp, intent: intents[nth] ?? "south",
      });
    }
  }));
  return encounter;
}

// The Vanguard at the south edge bashes north along a column of drawn tiles.
function bashAlong(...ahead: string[]) {
  const rows = Array.from({ length: boardSize }, (_, y) => {
    const tile = y === boardSize - 1 ? ".V" : ahead[boardSize - 2 - y] ?? "..";
    return `.. .. .. ${tile} .. .. .. ..`;
  });
  const encounter = drawn(rows.join("\n"));
  return unitAt(encounter, at(3, 6)) ? useAbility(encounter, "vanguard", "bash", at(3, 6)) : encounter;
}

const at = (x: number, y: number): Tile => ({ x, y });
const hpAt = (encounter: Encounter, x: number, y: number) => unitAt(encounter, at(x, y))?.hp;

const seeds = Array.from({ length: 40 }, (_, i) => `breach-${i}`);

test.each(seeds)("Seed %s preserves Swarm positions and Intents through the first four turns", seed => {
  const turns: string[] = [];
  let encounter = createEncounter(seed);
  for (let turn = 1; turn <= 4; turn++) {
    const intents = swarmOf(encounter).map(({ id, x, y, intent }) => `${id} (${x},${y}) ${intent}`);
    turns.push(`Turn ${encounter.turn}: ${intents.join(", ")}${encounter.outcome ? ` (${encounter.outcome})` : ""}`);
    if (encounter.outcome || turn === 4) break;
    encounter = endTurn(encounter);
  }
  expect(turns).toMatchSnapshot();
});

function countEncounterClones(command: () => void) {
  const clone = vi.spyOn(globalThis, "structuredClone");
  try {
    command();
    return clone.mock.calls.length;
  } finally {
    clone.mockRestore();
  }
}

test("dealing an Encounter uses at most one whole-Encounter clone", () => {
  expect(countEncounterClones(() => createEncounter("breach-0"))).toBeLessThanOrEqual(1);
});

test("End Turn uses at most one whole-Encounter clone when the Swarm advances", () => {
  const encounter = createEncounter("breach-0");
  expect(countEncounterClones(() => {
    expect(endTurn(encounter).turn).toBe(2);
  })).toBeLessThanOrEqual(1);
});

test("a Seed always deals the same 8x8 board, and another Seed deals a different one", () => {
  expect(createEncounter("first snow")).toEqual(createEncounter("first snow"));
  expect(createEncounter("first snow")).not.toEqual(createEncounter("second snow"));
  expect(createEncounter("first snow").board).toHaveLength(boardSize * boardSize);
  expect(boardSize).toBe(8);
});

test.each(seeds)("Seed %s deals Relay Nodes, terrain, the squad and a swarm with Intents", seed => {
  const encounter = createEncounter(seed);
  const count = (pick: (terrain: (typeof encounter.board)[number]) => unknown) =>
    encounter.board.filter(pick).length;

  expect([3, 4]).toContain(count(terrain => terrain.relay));
  expect(encounter.gridIntegrity).toBe(fullGridIntegrity);
  expect(count(terrain => terrain.high)).toBeGreaterThan(0);
  expect(count(terrain => terrain.cover)).toBeGreaterThan(0);
  expect(count(terrain => terrain.hazard === "pit")).toBeGreaterThan(0);
  expect(count(terrain => terrain.hazard === "fire")).toBeGreaterThan(0);

  const squad = encounter.units.filter(unit => unit.side === "squad");
  expect(squad.map(unit => unit.role)).toEqual(["vanguard", "marksman", "tactician"]);
  const swarm = encounter.units.filter(unit => unit.side === "swarm");
  expect(swarm).toHaveLength(4);
  for (const unit of swarm) expect(["north", "east", "south", "west"]).toContain(unit.intent);

  // Nothing is dealt onto a Relay Node, Cover, a pit or another unit.
  const tiles = encounter.units.map(unit => unit.y * boardSize + unit.x);
  expect(new Set(tiles).size).toBe(tiles.length);
  for (const tile of tiles) {
    expect(encounter.board[tile]).toMatchObject({ relay: false, cover: 0, hazard: null });
  }
  expect(encounter).toMatchObject({ turn: 1, outcome: null, undo: null });
});

test("a squad unit walks around blockers, pays double to climb and cannot enter a pit", () => {
  const encounter = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. ^. .# .. .. ..
    .. .. o. .M .. .. .. ..
    .. .. .. .R .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  expect(squadRoles.marksman.move).toBe(3);
  const reach = reachableTiles(encounter, "marksman");
  // East is open ground: three steps out, and the tiles beside that path.
  expect(reach).toContainEqual(at(6, 4));
  expect(reach).toContainEqual(at(5, 3));
  expect(reach).not.toContainEqual(at(7, 4));
  // The ledge north costs two, leaving one more step.
  expect(reach).toContainEqual(at(3, 3));
  expect(reach).toContainEqual(at(3, 2));
  expect(reach).not.toContainEqual(at(3, 1));
  // The pit, the Cover, the Relay Node and its far side are out of reach.
  for (const blocked of [at(2, 4), at(4, 3), at(3, 5), at(3, 6), at(3, 4)]) {
    expect(reach).not.toContainEqual(blocked);
  }
});

test("each squad unit moves once a turn, and stopping in fire burns it", () => {
  const encounter = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .M *. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  const burned = moveUnit(encounter, "marksman", at(3, 4));
  expect(hpAt(burned, 3, 4)).toBe(squadRoles.marksman.hp - 1);
  expect(burned.events)
    .toContainEqual({ type: "hit", at: at(3, 4), target: "Marksman", amount: 1, cause: "fire" });
  expect(() => moveUnit(burned, "marksman", at(2, 4))).toThrow(RangeError);
  expect(reachableTiles(burned, "marksman")).toEqual([]);
  expect(() => moveUnit(encounter, "marksman", at(7, 7))).toThrow(RangeError);
  // The original Encounter is untouched: every command returns a new one.
  expect(hpAt(encounter, 2, 4)).toBe(squadRoles.marksman.hp);
});

test("Undo Move restores the board before the latest move, one step only", () => {
  const encounter = createEncounter("undo");
  const [first] = reachableTiles(encounter, "vanguard");
  const moved = moveUnit(encounter, "vanguard", first);
  expect(moved.units.find(unit => unit.id === "vanguard")).toMatchObject({ ...first, moved: true });
  expect(undoMove(moved)).toEqual(encounter);

  const [second] = reachableTiles(moved, "tactician");
  const movedTwice = moveUnit(moved, "tactician", second);
  const undone = undoMove(movedTwice);
  expect(undone).toEqual({ ...moved, undo: null });
  expect(() => undoMove(undone)).toThrow(RangeError);
  expect(() => undoMove(encounter)).toThrow(RangeError);
  expect(terrainAt(undone, first)).toEqual(terrainAt(encounter, first));
});

test("Shield Bash deals 1 and pushes the target a tile, with no roll to hit", () => {
  const encounter = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .k .. .. .. ..
    .. .. .. .V .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  expect(abilityTargets(encounter, "vanguard", "bash")).toEqual([at(3, 3)]);
  const bashed = useAbility(encounter, "vanguard", "bash", at(3, 3));
  expect(hpAt(bashed, 3, 2)).toBe(swarmRoles.skitter.hp - 1);
  expect(unitAt(bashed, at(3, 3))).toBeUndefined();
  expect(bashed.events).toEqual([
    { type: "hit", at: at(3, 3), target: "Skitter", amount: 1, cause: "attack" },
    { type: "push", unit: "Skitter", from: at(3, 3), to: at(3, 2), blocked: false },
  ]);
  expect(useAbility(encounter, "vanguard", "bash", at(3, 3))).toEqual(bashed);
});

test("a push into Cover bumps both for 1 bonus damage", () => {
  const bashed = bashAlong(".r", ".#");
  expect(hpAt(bashed, 3, 6)).toBe(swarmRoles.ram.hp - 2);
  expect(terrainAt(bashed, at(3, 5)).cover).toBe(coverHp - 1);
  expect(bashed.events).toEqual([
    { type: "hit", at: at(3, 6), target: "Ram", amount: 1, cause: "attack" },
    { type: "push", unit: "Ram", from: at(3, 6), to: at(3, 5), blocked: true },
    { type: "hit", at: at(3, 5), target: "Cover", amount: 1, cause: "bump" },
    { type: "hit", at: at(3, 6), target: "Ram", amount: 1, cause: "bump" },
  ]);
});

test("a push into another unit bumps both, and into a Relay Node costs Grid Integrity", () => {
  const intoUnit = bashAlong(".r", ".p");
  expect(hpAt(intoUnit, 3, 6)).toBe(swarmRoles.ram.hp - 2);
  expect(hpAt(intoUnit, 3, 5)).toBe(swarmRoles.spitter.hp - 1);

  const intoRelay = bashAlong(".r", ".R");
  expect(hpAt(intoRelay, 3, 6)).toBe(swarmRoles.ram.hp - 2);
  expect(intoRelay.gridIntegrity).toBe(fullGridIntegrity - 1);
  expect(intoRelay.events)
    .toContainEqual({ type: "hit", at: at(3, 5), target: "Relay Node", amount: 1, cause: "bump" });
});

test("a ledge blocks a push uphill, but a unit drops off high ground freely", () => {
  const uphill = bashAlong(".r", "^.");
  expect(hpAt(uphill, 3, 6)).toBe(swarmRoles.ram.hp - 2);
  const downhill = bashAlong("^r", "..");
  expect(hpAt(downhill, 3, 5)).toBe(swarmRoles.ram.hp - 1);
});

test("the board edge bumps, a pit neutralizes and fire burns a pushed unit", () => {
  const offEdge = useAbility(drawn(`
    .. .. .. .r .. .. .. ..
    .. .. .. .V .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`), "vanguard", "bash", at(3, 0));
  expect(hpAt(offEdge, 3, 0)).toBe(swarmRoles.ram.hp - 2);

  const intoPit = bashAlong(".r", "o.");
  expect(intoPit.units.map(unit => unit.id)).toEqual(["vanguard"]);
  expect(intoPit.events).toContainEqual({ type: "down", id: "ram-1", unit: "Ram", at: at(3, 5), cause: "pit" });

  const intoFire = bashAlong(".r", "*.");
  expect(hpAt(intoFire, 3, 5)).toBe(swarmRoles.ram.hp - 2);
  expect(intoFire.events).toContainEqual({ type: "hit", at: at(3, 5), target: "Ram", amount: 1, cause: "fire" });
});

test("a unit acts once a turn and cannot move afterwards", () => {
  const bashed = bashAlong(".r");
  expect(abilityTargets(bashed, "vanguard", "bash")).toEqual([]);
  expect(reachableTiles(bashed, "vanguard")).toEqual([]);
  expect(() => useAbility(bashed, "vanguard", "bash", at(3, 5))).toThrow(RangeError);
  expect(() => useAbility(bashAlong(".."), "vanguard", "bash", at(3, 6))).toThrow(RangeError);
  expect(() => useAbility(bashAlong(".r"), "vanguard", "shot", at(3, 6))).toThrow(RangeError);
});

test("from low ground a Line Shot deals 2 to the first thing in its path and stops there", () => {
  const encounter = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .M .. .k .r .. .# .p ..
    .. .. .. .. .. .. .. ..
    .R .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  // One target per direction with something in it. A Relay Node is never offered as the first hit.
  expect(abilityTargets(encounter, "marksman", "shot")).toEqual([at(2, 3)]);
  const shot = useAbility(encounter, "marksman", "shot", at(2, 3));
  expect(unitAt(shot, at(2, 3))).toBeUndefined();
  expect(hpAt(shot, 3, 3)).toBe(swarmRoles.ram.hp);
  expect(shot.events).toEqual([
    { type: "hit", at: at(2, 3), target: "Skitter", amount: 2, cause: "attack" },
    { type: "down", id: "skitter-1", unit: "Skitter", at: at(2, 3), cause: "damage" },
  ]);
});

test("from high ground a Line Shot deals 3 and pierces every unit and Cover until a Relay Node stops it", () => {
  const shot = useAbility(drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    ^M .. .k .r .# .R .p ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`), "marksman", "shot", at(2, 3));
  expect(unitAt(shot, at(2, 3))).toBeUndefined();
  expect(unitAt(shot, at(3, 3))).toBeUndefined();
  expect(terrainAt(shot, at(4, 3)).cover).toBe(0);
  expect(shot.gridIntegrity).toBe(fullGridIntegrity - 1);
  expect(hpAt(shot, 6, 3)).toBe(swarmRoles.spitter.hp);
});

test("down events say which unit fell, when two of one archetype fall to one shot", () => {
  const shot = useAbility(drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    ^M .. .r .r .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`), "marksman", "shot", at(2, 3));
  expect(shot.events.flatMap(event => event.type === "down" ? [event.id] : [])).toEqual(["ram-1", "ram-2"]);
});

test("Swap trades places with any unit within 3 tiles, and fire burns whoever lands in it", () => {
  const encounter = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .p .. .. ..
    .. .. .. .. .. .. .. ..
    .. *T .. .. .r .. .. ..
    .. .. .V .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  // The Ram and the Vanguard are in reach. The Spitter is five tiles away.
  expect(abilityTargets(encounter, "tactician", "swap")).toEqual([at(4, 4), at(2, 5)]);
  const swapped = useAbility(encounter, "tactician", "swap", at(4, 4));
  expect(unitAt(swapped, at(4, 4))).toMatchObject({ id: "tactician", hp: squadRoles.tactician.hp });
  expect(unitAt(swapped, at(1, 4))).toMatchObject({ id: "ram-2", hp: swarmRoles.ram.hp - 1 });
  expect(swapped.events).toEqual([
    { type: "move", unit: "Tactician", from: at(1, 4), to: at(4, 4) },
    { type: "move", unit: "Ram", from: at(4, 4), to: at(1, 4) },
    { type: "hit", at: at(1, 4), target: "Ram", amount: 1, cause: "fire" },
  ]);
});

test("Pull drags a unit in the Tactician's row or column one tile closer, whichever side it is on", () => {
  const encounter = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .k .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .M .T .p .. .r .. .k
    .. .. .. .. .. .. .. ..
    .. .. .V .. .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  // Two or three tiles away: the Skitter north, the Ram east and the Vanguard south. A unit beside
  // the Tactician has nowhere to be pulled to, and the far Skitter is out of reach.
  expect(abilityTargets(encounter, "tactician", "pull")).toEqual([at(2, 1), at(5, 4), at(2, 6)]);
  const pulled = useAbility(encounter, "tactician", "pull", at(2, 1));
  expect(hpAt(pulled, 2, 2)).toBe(swarmRoles.skitter.hp);
  expect(pulled.events).toEqual([{ type: "pull", unit: "Skitter", from: at(2, 1), to: at(2, 2), blocked: false }]);
  expect(unitAt(useAbility(encounter, "tactician", "pull", at(2, 6)), at(2, 5))).toMatchObject({ id: "vanguard" });
});

test("a Pull into Cover or a Relay Node causes a Bump", () => {
  const encounter = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .r .. .. .. ..
    .. .. .. .R .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .T .# .r .. ..
    .. .. .. o. .. .. .. ..
    .. .. .. .k .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  const intoCover = useAbility(encounter, "tactician", "pull", at(5, 4));
  expect(hpAt(intoCover, 5, 4)).toBe(swarmRoles.ram.hp - 1);
  expect(terrainAt(intoCover, at(4, 4)).cover).toBe(coverHp - 1);
  expect(intoCover.events).toEqual([
    { type: "pull", unit: "Ram", from: at(5, 4), to: at(4, 4), blocked: true },
    { type: "hit", at: at(4, 4), target: "Cover", amount: 1, cause: "bump" },
    { type: "hit", at: at(5, 4), target: "Ram", amount: 1, cause: "bump" },
  ]);

  const intoRelay = useAbility(encounter, "tactician", "pull", at(3, 1));
  expect(hpAt(intoRelay, 3, 1)).toBe(swarmRoles.ram.hp - 1);
  expect(intoRelay.gridIntegrity).toBe(fullGridIntegrity - 1);
  expect(intoRelay.events).toEqual([
    { type: "pull", unit: "Ram", from: at(3, 1), to: at(3, 2), blocked: true },
    { type: "hit", at: at(3, 2), target: "Relay Node", amount: 1, cause: "bump" },
    { type: "hit", at: at(3, 1), target: "Ram", amount: 1, cause: "bump" },
  ]);

  // A pit between them takes the unit pulled, as it would a unit pushed.
  const intoPit = useAbility(encounter, "tactician", "pull", at(3, 6));
  expect(intoPit.events.at(-1)).toEqual({ type: "down", id: "skitter-3", unit: "Skitter", at: at(3, 5), cause: "pit" });
});

test("Deploy Cover raises full Cover on a clear tile within 2, twice an Encounter", () => {
  const encounter = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. o. .R
    .. .. .. .. .. .. *. .#
    .. .. .. .. .. .k .M .T`);
  expect(abilityTargets(encounter, "tactician", "cover")).toEqual([]);
  const open = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. .T`);
  expect(abilityTargets(open, "tactician", "cover")).toEqual([at(7, 5), at(6, 6), at(7, 6), at(5, 7), at(6, 7)]);
  const deployed = useAbility(open, "tactician", "cover", at(7, 6));
  expect(terrainAt(deployed, at(7, 6)).cover).toBe(coverHp);
  expect(deployed.events).toEqual([{ type: "deploy", at: at(7, 6) }]);
  expect(deployed.coverCharges).toBe(open.coverCharges - 1);
  expect(abilityTargets({ ...open, coverCharges: 0 }, "tactician", "cover")).toEqual([]);
});

const withPerks = (encounter: Encounter, ...perks: PerkId[]): Encounter => ({ ...encounter, perks });

test("Breaching Bash pushes its target 2 tiles, and whatever stops it short still bumps", () => {
  const column = (...ahead: string[]) => {
    const rows = Array.from({ length: boardSize }, (_, y) => (
      `.. .. .. ${y === boardSize - 1 ? ".V" : ahead[boardSize - 2 - y] ?? ".."} .. .. .. ..`
    ));
    return useAbility(withPerks(drawn(rows.join("\n")), "breaching-bash"), "vanguard", "bash", at(3, 6));
  };
  const clear = column(".r");
  expect(hpAt(clear, 3, 4)).toBe(swarmRoles.ram.hp - 1);
  expect(clear.events).toEqual([
    { type: "hit", at: at(3, 6), target: "Ram", amount: 1, cause: "attack" },
    { type: "push", unit: "Ram", from: at(3, 6), to: at(3, 4), blocked: false },
  ]);

  // One tile of open ground, then Cover: the Ram slides a tile and bumps from there.
  const stopped = column(".r", "..", ".#");
  expect(hpAt(stopped, 3, 5)).toBe(swarmRoles.ram.hp - 2);
  expect(terrainAt(stopped, at(3, 4)).cover).toBe(coverHp - 1);
  expect(stopped.events.slice(1)).toEqual([
    { type: "push", unit: "Ram", from: at(3, 6), to: at(3, 5), blocked: false },
    { type: "push", unit: "Ram", from: at(3, 5), to: at(3, 4), blocked: true },
    { type: "hit", at: at(3, 4), target: "Cover", amount: 1, cause: "bump" },
    { type: "hit", at: at(3, 5), target: "Ram", amount: 1, cause: "bump" },
  ]);

  // A pit takes the unit as it crosses. Fire burns only the unit that stops in it.
  expect(column(".r", "o.").events.at(-1)).toEqual({ type: "down", id: "ram-1", unit: "Ram", at: at(3, 5), cause: "pit" });
  expect(hpAt(column(".r", "*."), 3, 4)).toBe(swarmRoles.ram.hp - 1);
  expect(hpAt(column(".r", "..", "*."), 3, 4)).toBe(swarmRoles.ram.hp - 2);
});

test("Overcharged Rounds adds 1 to every Line Shot, on low ground and high", () => {
  const low = `
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .M .. .r .r .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`;
  const shot = useAbility(withPerks(drawn(low), "overcharged-rounds"), "marksman", "shot", at(2, 3));
  expect(shot.events).toEqual([
    { type: "hit", at: at(2, 3), target: "Ram", amount: 3, cause: "attack" },
    { type: "down", id: "ram-1", unit: "Ram", at: at(2, 3), cause: "damage" },
  ]);
  const high = useAbility(withPerks(drawn(low.replace(".M", "^M")), "overcharged-rounds"), "marksman", "shot", at(2, 3));
  expect(high.events.filter(event => event.type === "hit").map(event => event.amount)).toEqual([4, 4]);
});

test("Extended Range adds a tile to Swap, Pull and Deploy Cover", () => {
  const encounter = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .T .. .. .. .r .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  for (const ability of ["swap", "pull"] as const) {
    expect(abilityTargets(encounter, "tactician", ability)).toEqual([]);
    expect(abilityTargets(withPerks(encounter, "extended-range"), "tactician", ability)).toEqual([at(4, 4)]);
  }
  expect(abilityTargets(encounter, "tactician", "cover")).not.toContainEqual(at(3, 4));
  expect(abilityTargets(withPerks(encounter, "extended-range"), "tactician", "cover")).toContainEqual(at(3, 4));
});

test("Servo Legs moves every squad unit a tile further, and no Perk helps the swarm", () => {
  const encounter = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .M .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .p .. .. .. .V
    .r .T .. .. .. .. .. ..`, ["east", "east"]);
  expect(reachableTiles(encounter, "marksman")).not.toContainEqual(at(4, 4));
  expect(reachableTiles(withPerks(encounter, "servo-legs"), "marksman")).toContainEqual(at(4, 4));
  expect(reachableTiles(withPerks(encounter, "servo-legs"), "marksman")).not.toContainEqual(at(5, 4));

  // The Ram's slam still pushes one tile and the Spitter's spit still deals 2.
  const next = endTurn(withPerks(encounter, "breaching-bash", "overcharged-rounds", "servo-legs"));
  expect(next.events).toEqual([
    { type: "hit", at: at(7, 6), target: "Vanguard", amount: 2, cause: "attack" },
    { type: "hit", at: at(1, 7), target: "Tactician", amount: 1, cause: "attack" },
    { type: "push", unit: "Tactician", from: at(1, 7), to: at(2, 7), blocked: false },
  ]);
});

test("an Encounter starts with what the Operation carries into it", () => {
  const fresh = createEncounter("carry");
  expect(fresh.perks).toEqual([]);
  expect(fresh.coverCharges).toBe(2);

  const carried = createEncounter("carry", {
    gridIntegrity: 4, swarmSize: 6, squad: { vanguard: 2, tactician: 3 }, perks: ["cover-charge", "armor-plating"],
  });
  expect(carried.gridIntegrity).toBe(4);
  expect(carried.coverCharges).toBe(3);
  expect(carried.perks).toEqual(["cover-charge", "armor-plating"]);
  // The Marksman fell in an earlier Encounter and stays down. The others bring the HP they had left.
  expect(squadOf(carried).map(({ role, hp }) => ({ role, hp }))).toEqual([
    { role: "vanguard", hp: 2 }, { role: "tactician", hp: 3 },
  ]);
  const swarm = swarmOf(carried).map(unit => unit.role);
  expect(swarm).toHaveLength(6);
  expect(swarm).toEqual(expect.arrayContaining(["skitter", "ram", "spitter"]));
  expect(createEncounter("carry", { swarmSize: 6 })).toEqual(createEncounter("carry", { swarmSize: 6 }));
});

test("Armor Plating raises every squad unit's full HP by 1, and the swarm's not at all", () => {
  const plated = createEncounter("plate", { perks: ["armor-plating"] });
  expect(squadOf(plated).map(unit => fullHp(plated, unit))).toEqual([6, 4, 4]);
  expect(squadOf(createEncounter("plate")).map(unit => fullHp(plated, unit) - 1)).toEqual([5, 3, 3]);
  for (const unit of swarmOf(plated)) expect(fullHp(plated, unit)).toBe(swarmRoles[unit.role].hp);
  // The Encounter deals the HP it is handed. Patching up a plated squad is the Operation's job.
  expect(squadOf(plated).map(unit => unit.hp)).toEqual([5, 3, 3]);
});

const relayStandoff = () => drawn(`
    .. .. .. .. .. .. .. ..
    .. .p .. .. .. .R .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .R .. .. .. ..
    .. .. .. .k .. .. .. ..
    .. .R .r .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. .V`, ["east", "north", "west"]);

test("End Turn resolves every Intent against the Relay Nodes, exactly as forecast", () => {
  const encounter = relayStandoff();
  const forecast = forecastIntents(encounter);
  expect(forecast.map(({ id, direction, path }) => ({ id, direction, path }))).toEqual([
    { id: "spitter-1", direction: "east", path: [at(2, 1), at(3, 1), at(4, 1), at(5, 1)] },
    { id: "skitter-2", direction: "north", path: [at(3, 3)] },
    { id: "ram-3", direction: "west", path: [at(1, 5)] },
  ]);
  const hits = [
    // However hard the blow, each hit on a Relay Node costs exactly 1 Grid Integrity.
    { type: "hit", at: at(5, 1), target: "Relay Node", amount: 1, cause: "attack" },
    { type: "hit", at: at(3, 3), target: "Relay Node", amount: 1, cause: "attack" },
    { type: "hit", at: at(1, 5), target: "Relay Node", amount: 1, cause: "attack" },
  ];
  expect(forecast.flatMap(intent => intent.events)).toEqual(hits);

  const next = endTurn(encounter);
  expect(next.events).toEqual(hits);
  expect(next.gridIntegrity).toBe(fullGridIntegrity - 3);
  expect(next).toMatchObject({ turn: 2, outcome: null });
});

test("an Intent keeps its direction when the squad displaces its owner, and dies with it", () => {
  const encounter = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .r ..
    .. .. .. .p .. .. .R ..
    .. .. .. .V .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`, ["east", "east"]);
  expect(forecastIntents(encounter)[1].events).toEqual([
    { type: "hit", at: at(6, 4), target: "Relay Node", amount: 1, cause: "attack" },
  ]);
  // Bashed a tile north, the Spitter now fires along the Ram's row instead.
  const bashed = useAbility(encounter, "vanguard", "bash", at(3, 4));
  expect(forecastIntents(bashed)[1]).toMatchObject({
    id: "spitter-2",
    path: [at(4, 3), at(5, 3), at(6, 3)],
    events: [{ type: "hit", at: at(6, 3), target: "Ram", amount: 2, cause: "attack" }],
  });
  const next = endTurn(bashed);
  expect(next.gridIntegrity).toBe(fullGridIntegrity);
  expect(next.units.find(unit => unit.id === "ram-1")).toMatchObject({ hp: swarmRoles.ram.hp - 2 });

  const sniped = useAbility(drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .M .. .. .p .. .. .R ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`, ["east"]), "marksman", "shot", at(3, 4));
  expect(forecastIntents(sniped)).toEqual([]);
  expect(sniped.gridIntegrity).toBe(fullGridIntegrity);
});

test("a Ram's slam pushes a squad unit, with the same bump and hazard rules as Shield Bash", () => {
  const encounter = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .r .M o. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .r .T .V .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`, ["east", "east"]);
  const next = endTurn(encounter);
  expect(next.units.some(unit => unit.id === "marksman")).toBe(false);
  expect(next.events).toContainEqual({ type: "down", id: "marksman", unit: "Marksman", at: at(4, 2), cause: "pit" });
  expect(reachableTiles(next, "marksman")).toEqual([]);
  expect(abilityTargets(next, "marksman", "shot")).toEqual([]);
  expect(next.units.find(unit => unit.id === "tactician"))
    .toMatchObject({ x: 3, y: 4, hp: squadRoles.tactician.hp - 2 });
  expect(next.units.find(unit => unit.id === "vanguard")).toMatchObject({ hp: squadRoles.vanguard.hp - 1 });
});

test("End Turn readies the squad, commits the last move and advances the swarm the same way every time", () => {
  const encounter = createEncounter("advance");
  const moved = moveUnit(encounter, "vanguard", reachableTiles(encounter, "vanguard")[0]);
  const next = endTurn(moved);
  expect(next.turn).toBe(2);
  expect(next.undo).toBeNull();
  for (const unit of next.units) {
    if (unit.side === "squad") expect(unit).toMatchObject({ moved: false, acted: false });
  }
  expect(endTurn(moved)).toEqual(next);
  // Each swarm unit shows the Intent it will strike with from where it now stands.
  expect(forecastIntents(next).map(intent => intent.id))
    .toEqual(next.units.filter(unit => unit.side === "swarm").map(unit => unit.id));
});

test("the swarm closes on what it can hurt and shows its Intent", () => {
  const next = endTurn(drawn(`
    .. .. .. .. .. .. .. ..
    .. .r .. .. .. .. .k ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .R .. .. .. .. .M ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`, ["north", "north"]));
  const [ram, skitter] = forecastIntents(next);
  expect(ram.events).toEqual([{ type: "hit", at: at(1, 4), target: "Relay Node", amount: 1, cause: "attack" }]);
  expect(skitter.events).toEqual([{ type: "hit", at: at(6, 4), target: "Marksman", amount: 2, cause: "attack" }]);
});

test.each(seeds)("Seed %s: the swarm never aims an Intent at its own side", seed => {
  let encounter = createEncounter(seed);
  for (let turn = 1; turn < 3 && !encounter.outcome; turn++) {
    const targets = forecastIntents(encounter).flatMap(intent => intent.events)
      .map(event => event.type === "hit" ? event.target : "");
    expect(targets).not.toContain("Skitter");
    expect(targets).not.toContain("Ram");
    expect(targets).not.toContain("Spitter");
    encounter = endTurn(encounter);
  }
});

test("neutralizing the whole swarm routs it and wins the Encounter", () => {
  const routed = useAbility(drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .M .. .. .k .. .. .R ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`), "marksman", "shot", at(3, 4));
  expect(routed.outcome).toBe("routed");
  expect(() => endTurn(routed)).toThrow(RangeError);
});

test("holding the line through the last turn wins the Encounter with the swarm still standing", () => {
  // Pits wall the Skitter into its corner, so it never reaches anything.
  let encounter = drawn(`
    .k o. .. .. .. .. .. ..
    o. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .R ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. .T`);
  for (let turn = 1; turn < turnLimit; turn++) {
    encounter = endTurn(encounter);
    expect(encounter).toMatchObject({ turn: turn + 1, outcome: null });
  }
  expect(endTurn(encounter)).toMatchObject({ turn: turnLimit, outcome: "held", gridIntegrity: fullGridIntegrity });
  expect(turnLimit).toBe(6);
});

test("losing all Grid Integrity or the whole squad loses the Encounter at once", () => {
  const gridLost = endTurn({ ...relayStandoff(), gridIntegrity: 3 });
  expect(gridLost).toMatchObject({ gridIntegrity: 0, outcome: "grid-lost", turn: 1 });
  expect(reachableTiles(gridLost, "vanguard")).toEqual([]);
  expect(abilityTargets(gridLost, "vanguard", "bash")).toEqual([]);

  const wiped = endTurn(drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .k .. ..
    .. .p .. .. .. .T .R ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`, ["south", "east"]));
  expect(wiped.outcome).toBe("squad-lost");
  // The squad's own push can spend the last Grid Integrity, and that counts at once.
  const ownGoal = useAbility({ ...drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .V .r .R ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`), gridIntegrity: 1 }, "vanguard", "bash", at(5, 4));
  expect(ownGoal.outcome).toBe("grid-lost");
});

test.each(seeds)("Seed %s deploys every squad unit with room to move", seed => {
  const encounter = createEncounter(seed);
  for (const role of ["vanguard", "marksman", "tactician"] as const) {
    expect(reachableTiles(encounter, role).length).toBeGreaterThanOrEqual(4);
  }
});

test("a swarm unit slammed into a pit during End Turn takes its Intent with it", () => {
  // The Tactician swaps the Skitter in front of the Ram, whose slam east knocks it into the pit.
  const swapped = useAbility(drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .r .T o. .. .. ..
    .. .. .. .k .M .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .R ..`, ["east", "south"]), "tactician", "swap", at(3, 5));
  expect(forecastIntents(swapped).map(intent => intent.id)).toEqual(["ram-1"]);
  const next = endTurn(swapped);
  expect(next.units.some(unit => unit.id === "skitter-2")).toBe(false);
  expect(next.events.at(-1)).toEqual({ type: "down", id: "skitter-2", unit: "Skitter", at: at(4, 4), cause: "pit" });
  expect(next.units.find(unit => unit.id === "marksman")).toMatchObject({ hp: squadRoles.marksman.hp });
});

test("the forecast shows what End Turn does when one Intent feeds the next", () => {
  // The Ram slams the Tactician south into the tile the Skitter strikes.
  const encounter = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .r .. .. .. ..
    .. .. .. .T .. .. .. ..
    .. .. .k .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .R .V`, ["south", "east"]);
  const forecast = forecastIntents(encounter);
  expect(forecast[1].events).toEqual([
    { type: "hit", at: at(3, 4), target: "Tactician", amount: 2, cause: "attack" },
    { type: "down", id: "tactician", unit: "Tactician", at: at(3, 4), cause: "damage" },
  ]);
  expect(forecast.flatMap(intent => intent.events)).toEqual(endTurn(encounter).events);
});

test.each(seeds)("Seed %s: every End Turn does exactly what the forecast showed", seed => {
  for (let encounter = createEncounter(seed); !encounter.outcome;) {
    const forecast = forecastIntents(encounter).flatMap(intent => intent.events);
    encounter = endTurn(encounter);
    expect(encounter.events).toEqual(forecast);
  }
});
