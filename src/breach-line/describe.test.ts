import { expect, test } from "vitest";
import { describeEvents, describeTile } from "./describe";
import { boardSize, createEncounter, endTurn, forecastIntents, swarmOf, type Tile } from "./encounter";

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

test("a tile reads as what stands on it, with a swarm unit's Intent and what it will do", () => {
  const encounter = createEncounter("first-snow");
  const [intent] = forecastIntents(encounter);
  const owner = swarmOf(encounter).find(unit => unit.id === intent.id)!;
  expect(describeTile(encounter, owner)).toMatch(
    new RegExp(`^(Skitter|Ram|Spitter), ${owner.hp} HP\\. Intent: (Strike|Slam|Spit) ${intent.direction}\\. `),
  );
  const relay = encounter.board.findIndex(terrain => terrain.relay);
  expect(describeTile(encounter, at(relay % boardSize, Math.floor(relay / boardSize))))
    .toBe("Relay Node. Every hit on it costs 1 Grid Integrity.");
  expect(describeTile(encounter, encounter.units[0])).toMatch(/^Vanguard, 5 HP\. Ready\./);
  expect(describeTile(endTurn(encounter), at(0, 0))).not.toContain("  ");
});
