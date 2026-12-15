import { stepsPerSecond } from "../kit/timestep";
import type { Hex } from "./ridge";

export const sides = [0, 1] as const;
export type Side = typeof sides[number];
export const second = stepsPerSecond;

export const crafts = ["Bellows", "Stone Rings", "Pitch"] as const;
export type Craft = typeof crafts[number];
export const avenues = ["Hearth", "Torch", "Forge"] as const;
export type Avenue = typeof avenues[number];
export interface Action {
  kind: "light" | "stoke" | "douse" | "flare" | Craft;
  target: number;
}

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
  milestones: string[];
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
  | { type: "feat"; side: Side; by: string }
  | { type: "horn"; watch: number };

export interface Night {
  seed: string;
  tick: number;
  /** The latest step's events. The next step clears them. */
  events: NightEvent[];
  result: { winner: Side | null; reason: "five Feats" | "Dawn" } | null;
  nextChange: number;
  hexes: Site[];
  hills: number[];
  sides: [Player, Player];
}
