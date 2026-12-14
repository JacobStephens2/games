import { expect, test } from "vitest";
import { describeEvents, describeTile } from "./describe";
import {
  boardSize, endTurn, fullGridIntegrity, squadRoles, swarmRoles,
  type Direction, type Encounter, type SquadRole, type SwarmRole, type Terrain, type Tile,
} from "./encounter";

const at = (x: number, y: number): Tile => ({ x, y });

test("a bash into Cover reads as the hit, the blocked push and both bumps", () => {
  expect(describeEvents([
    { type: "hit", at: at(3, 6), target: "Ram", amount: 1, cause: "attack" },
    { type: "push", unit: "Ram", from: at(3, 6), to: at(3, 5), blocked: true },
    { type: "hit", at: at(3, 5), target: "Cover", amount: 1, cause: "bump" },
    { type: "hit", at: at(3, 6), target: "Ram", amount: 1, cause: "bump" },
  ])).toBe("Ram takes 1. Ram is pushed but blocked. Cover takes 1 from the bump. Ram takes 1 from the bump.");
});

test("a Relay Node hit names the Grid Integrity it costs, and a pit or a kill names the loss", () => {
  expect(describeEvents([
    { type: "hit", at: at(1, 4), target: "Relay Node", amount: 1, cause: "attack" },
    { type: "down", unit: "Skitter", at: at(4, 4), cause: "pit" },
    { type: "down", unit: "Marksman", at: at(2, 2), cause: "damage" },
    { type: "deploy", at: at(5, 5) },
  ])).toBe("Relay Node hit, Grid Integrity −1. Skitter falls into the pit. Marksman is neutralized. Cover goes up.");
});

test("a Swap reads as one trade, a lone move says nothing, and no events say nothing", () => {
  expect(describeEvents([
    { type: "move", unit: "Tactician", from: at(1, 4), to: at(4, 4) },
    { type: "move", unit: "Ram", from: at(4, 4), to: at(1, 4) },
    { type: "hit", at: at(1, 4), target: "Ram", amount: 1, cause: "fire" },
  ])).toBe("Tactician and Ram trade places. Ram takes 1 from fire.");
  expect(describeEvents([{ type: "move", unit: "Vanguard", from: at(1, 4), to: at(2, 4) }])).toBe("");
  expect(describeEvents([])).toBe("");
});

/**
 * One board that shows every sentence a tile can say. The Ram slams the Skitter into the pit before the
 * Skitter's turn comes, the Spitter has the Vanguard in line, a second Ram faces a Relay Node and a second
 * Skitter faces the board edge.
 */
function scene(): Encounter {
  const board = Array.from({ length: boardSize ** 2 }, (): Terrain => (
    { high: false, hazard: null, cover: 0, relay: false }
  ));
  const ground = (x: number, y: number) => board[y * boardSize + x];
  ground(4, 2).hazard = "pit";
  ground(5, 5).hazard = "fire";
  ground(0, 6).relay = true;
  ground(2, 5).cover = 2;
  ground(4, 7).high = true;
  const squad = (role: SquadRole, x: number, y: number, moved: boolean, acted: boolean) => (
    { id: role, side: "squad" as const, role, x, y, hp: squadRoles[role].hp, moved, acted }
  );
  const swarm = (role: SwarmRole, n: number, x: number, y: number, intent: Direction) => (
    { id: `${role}-${n}`, side: "swarm" as const, role, x, y, hp: swarmRoles[role].hp, intent }
  );
  return {
    turn: 1, gridIntegrity: fullGridIntegrity, coverCharges: 2, board, outcome: null, events: [], undo: null,
    units: [
      squad("vanguard", 6, 4, false, false),
      squad("marksman", 5, 7, true, false),
      squad("tactician", 4, 7, true, true),
      swarm("ram", 1, 2, 2, "east"),
      swarm("skitter", 2, 3, 2, "south"),
      swarm("spitter", 3, 6, 0, "south"),
      swarm("ram", 4, 0, 5, "south"),
      swarm("skitter", 5, 7, 7, "east"),
    ],
  };
}

test("each swarm unit's tile says what its own Intent will do on End Turn", () => {
  const encounter = scene();
  expect(describeTile(encounter, at(2, 2)))
    .toBe("Ram, 3 HP. Intent: Slam east. Skitter takes 1. Skitter is pushed. Skitter falls into the pit.");
  expect(describeTile(encounter, at(3, 2)))
    .toBe("Skitter, 2 HP. Intent: Strike south. It is neutralized before it can attack.");
  expect(describeTile(encounter, at(6, 0))).toBe("Spitter, 2 HP. Intent: Spit south. Vanguard takes 2.");
  expect(describeTile(encounter, at(0, 5)))
    .toBe("Ram, 3 HP. Intent: Slam south. Relay Node hit, Grid Integrity −1.");
  expect(describeTile(encounter, at(7, 7)))
    .toBe("Skitter, 2 HP. Intent: Strike east. It hits nothing as things stand.");
  // The tiles together say exactly what End Turn then reports.
  expect(describeEvents(endTurn(encounter).events)).toBe(
    "Skitter takes 1. Skitter is pushed. Skitter falls into the pit. Vanguard takes 2. "
    + "Relay Node hit, Grid Integrity −1.",
  );
});

test("a squad unit's tile says whether it can still move or act, then what it stands on", () => {
  const encounter = scene();
  expect(describeTile(encounter, at(6, 4))).toBe("Vanguard, 5 HP. Ready.");
  expect(describeTile(encounter, at(5, 7))).toBe("Marksman, 3 HP. Has moved and can still act.");
  expect(describeTile(encounter, at(4, 7)))
    .toBe("Tactician, 3 HP. Has acted this turn. High ground: climbing costs 2 and pushes cannot go up it.");
});

test("an empty tile says what the ground or the thing built on it does", () => {
  const encounter = scene();
  expect(describeTile(encounter, at(0, 6))).toBe("Relay Node. Every hit on it costs 1 Grid Integrity.");
  expect(describeTile(encounter, at(2, 5))).toBe("Cover, 2 HP. Blocks moves, pushes and shots.");
  expect(describeTile(encounter, at(4, 2))).toBe("Pit: neutralizes any unit pushed in.");
  expect(describeTile(encounter, at(5, 5))).toBe("Fire: burns 1 when a unit lands in it.");
  expect(describeTile(encounter, at(0, 0))).toBe("Open ground.");
});
