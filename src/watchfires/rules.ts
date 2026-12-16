import { stepsPerSecond } from "../kit/timestep";
import type { Hex } from "./ridge";

export const sides = [0, 1] as const;
export type Side = typeof sides[number];
export const second = stepsPerSecond;

// The rule numbers the page restates in words and pictures. The simulation, describe.ts and render.ts
// read them here, and how-to-play.test.ts holds the static How to play list to them.
export const watchSeconds = 90;
/** Pre-Dawn (Watch 4) multiplies the Fuel cost of new Hearth orders by this. */
export const preDawnHearthMultiplier = 2;
/** How long a completed Douse leaves a hex Charred. */
export const charSeconds = 15;
export const flareFuelCost = 2;
export const flareWindupSeconds = 3;
/** How long a Flare lasts after its wind-up, without and with a linked Pitch. */
export const flareSeconds = 12;
export const pitchFlareSeconds = 18;
export const flarePushMultiplier = 2;
/** How long a Dark Bonfire lasts before it collapses. */
export const graceSeconds = 10;
/** How long a posted Guard stays where it stands. */
export const guardSeconds = 10;
/** A side wins at once when it reaches this many Feats. */
export const winningFeats = 5;
/** A Camp shelters the hexes beside it while its owner holds fewer Feats than this. */
export const shelterFeats = 2;

export const crafts = ["Bellows", "Stone Rings", "Pitch"] as const;
export type Craft = typeof crafts[number];
export const avenues = ["Hearth", "Torch", "Forge"] as const;
export type Avenue = typeof avenues[number];
export interface Action {
  kind: "light" | "stoke" | "douse" | "flare" | Craft;
  target: number;
}

/** A Hearth count that earns a Feat the first time a side reaches it. */
export type Milestone = "12 hexes" | "18 hexes" | "2 Bonfires" | "4 Bonfires";
/** What earned a Feat: a Hearth milestone, the first Craft of its kind, a rival Bonfire's collapse or the Beacon Hills at a Horn. */
export type FeatCause = Milestone | Craft | "collapse" | "hills";

export interface Clock {
  readyAt: number;
  tell: (Action & { start: number; end: number; cost: number }) | null;
}

export interface Site extends Hex {
  owner: Side | null;
  linked: boolean;
  push: [number, number];
  charredUntil: number;
  flareUntil: number;
  fire: { kind: "Camp" | "Watchfire" | "Bonfire"; side: Side; darkSince: number | null } | null;
  craft: { kind: Craft; side: Side; dark: boolean } | null;
}

export interface Player {
  camp: number;
  fuel: number;
  fuelTwelfthsPerSecond: number;
  feats: number;
  controlled: number;
  milestones: Milestone[];
  guard: { target: number; readyAt: number } | null;
  clocks: Record<Avenue, Clock>;
}

/** What one step resolved. `side` is the side that acted, or for a collapse the Bonfire's owner. */
export type NightEvent =
  | { type: "lit"; side: Side; target: number; fire: "Watchfire" | "Bonfire" }
  | { type: "doused" | "flared" | "collapsed"; side: Side; target: number }
  | { type: "caught"; side: Side; target: number; fine: number }
  | { type: "crafted"; side: Side; target: number; craft: Craft }
  // A tell that reached its end on ground the order no longer fits. Its Fuel stays spent.
  | { type: "fizzled"; side: Side; target: number; kind: Action["kind"] }
  | { type: "feat"; side: Side; by: FeatCause }
  | { type: "horn"; watch: number };

export interface Night {
  seed: string;
  tutorial: boolean;
  tick: number;
  /** The latest step's events. The next step clears them. */
  events: NightEvent[];
  result: { winner: Side | null; reason: "five Feats" | "Dawn" } | null;
  nextChange: number;
  hexes: Site[];
  hills: number[];
  sides: [Player, Player];
}
