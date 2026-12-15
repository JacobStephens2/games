// Sunset Claim's content tables. A new structure, raider archetype or Night is a row here.
import { stepsPerSecond } from "../kit/timestep";

export const boardSize = 7;
export const middle = Math.floor(boardSize / 2);
export const rowOf = (tile: number) => Math.floor(tile / boardSize);
export const columnOf = (tile: number) => tile % boardSize;
export const tileAt = (row: number, column: number) => row * boardSize + column;
export const campfireTile = tileAt(middle, middle);
/** Daylight actions in one day. */
export const fullDaylight = 6;
export const fullCampfire = 3;
/** Fixed steps between Night ticks: long enough to read a volley, short enough to keep the raid tense. */
export const beatSteps = Math.round(0.62 * stepsPerSecond);

export type Resource = "Wood" | "Stone" | "Relics";
export type Terrain = "Campfire" | "Meadow" | "Forest" | "Quarry" | "Relic Shrine";
export type StructureKind = "Palisade" | "Watchtower" | "Brazier";
export type RaiderKind = "Skirmisher" | "Ram";

/** What the Seed deals to each tile beyond the Campfire's neighbours, as a weighted deck. */
export const terrainDeck: readonly Terrain[] = [
  "Meadow", "Meadow", "Forest", "Forest", "Quarry", "Quarry", "Relic Shrine",
];

export const harvests: Partial<Record<Terrain, { resource: Resource; amount: number }>> = {
  Forest: { resource: "Wood", amount: 3 },
  Quarry: { resource: "Stone", amount: 2 },
  "Relic Shrine": { resource: "Relics", amount: 1 },
};

export interface StructureRule {
  cost: { Wood: number; Stone: number };
  /** Raider strikes it takes before it falls. */
  health: number;
  /** How far a volley reaches, in tiles walked. Zero never fires. */
  range: number;
  /** Raiders one volley drives off before armor. */
  volley: number;
  /** Reach of its light in every direction, diagonals included. Zero sheds none. */
  aura: number;
  /** Volley bonus for each Watchtower in its aura. */
  empower: number;
}

export const structures: Record<StructureKind, StructureRule> = {
  Palisade: { cost: { Wood: 1, Stone: 1 }, health: 2, range: 0, volley: 0, aura: 0, empower: 0 },
  Watchtower: { cost: { Wood: 2, Stone: 1 }, health: 1, range: 2, volley: 1, aura: 0, empower: 0 },
  Brazier: { cost: { Wood: 1, Stone: 2 }, health: 1, range: 0, volley: 0, aura: 1, empower: 1 },
};
export const structureKinds = Object.keys(structures) as StructureKind[];

export interface RaiderRule {
  /** Where on the shore it lands: the middle of a side, to march straight in, or anywhere else, to zigzag. */
  landing: "mid-shore" | "off-center";
  /** Tiles marched each Night tick. */
  speed: number;
  /** Damage one strike deals to the structure in its way. */
  strike: number;
  /** Raiders each volley fails to drive off. */
  armor: number;
}

export const raiders: Record<RaiderKind, RaiderRule> = {
  Skirmisher: { landing: "off-center", speed: 2, strike: 1, armor: 0 },
  Ram: { landing: "mid-shore", speed: 1, strike: 2, armor: 1 },
};
export const raiderKinds = Object.keys(raiders) as RaiderKind[];

/** One raid of a Night: how many raiders of which archetype. */
export interface RaidRule {
  kind: RaiderKind;
  count: number;
}

/**
 * The raids of each Night. The nth raid of a kind always lands on that kind's nth attack vector,
 * so a vector raided on one Night is raided on every later Night too.
 */
export const nights: readonly (readonly RaidRule[])[] = [
  [{ kind: "Skirmisher", count: 2 }],
  [{ kind: "Skirmisher", count: 2 }, { kind: "Ram", count: 1 }],
  [{ kind: "Skirmisher", count: 3 }, { kind: "Ram", count: 2 }],
  [{ kind: "Skirmisher", count: 3 }, { kind: "Ram", count: 2 }, { kind: "Skirmisher", count: 2 }],
  [
    { kind: "Skirmisher", count: 3 }, { kind: "Ram", count: 2 },
    { kind: "Skirmisher", count: 3 }, { kind: "Ram", count: 2 },
  ],
];
export const nightCount = nights.length;

/** Run score: Relics count most, then Nights survived, then what still stands. */
export const scoring = { relic: 100, night: 50, structure: 10, victory: 100 };
