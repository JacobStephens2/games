// Test support: boards drawn as text for the Vitest suites. Nothing in the page imports it.
import { expect } from "vitest";
import {
  boardSize, coverHp, fullGridIntegrity, squadRoles, swarmRoles,
  type Direction, type Encounter, type SquadRole, type SwarmRole, type Terrain,
} from "./encounter";

const squadLetters: Record<string, SquadRole> = { V: "vanguard", M: "marksman", T: "tactician" };
const swarmLetters: Record<string, SwarmRole> = { k: "skitter", r: "ram", p: "spitter" };

// Draws an Encounter, two characters per tile: the ground, then what stands on it.
// Ground: . low, ^ high, o pit, * fire. Standing: . nothing, # Cover, R Relay Node,
// V M T the squad, k Skitter, r Ram, p Spitter. Swarm Intents follow reading order.
export function drawn(layout: string, intents: Direction[] = []): Encounter {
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

