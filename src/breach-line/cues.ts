import { takeStems } from "../kit/takes";
import { fullGridIntegrity, turnLimit, type EncounterEvent } from "./encounter";
import { encounterCount, type Operation } from "./operation";

/** A tone for the Slice Kit's `playTone`: frequency in hertz, length in seconds and waveform. */
export type Cue = readonly [frequency: number, seconds: number, type: OscillatorType];

export const cues = {
  select: [520, 0.05, "triangle"],
  move: [330, 0.07, "triangle"],
  undo: [262, 0.07, "triangle"],
  endTurn: [294, 0.08, "triangle"],
  deploy: [392, 0.1, "square"],
  hit: [196, 0.1, "square"],
  bump: [147, 0.14, "sawtooth"],
  down: [98, 0.24, "sawtooth"],
  relay: [932, 0.22, "square"],
  perk: [784, 0.2, "triangle"],
  victory: [660, 0.45, "triangle"],
  defeat: [90, 0.45, "triangle"],
} as const satisfies Record<string, Cue>;

/** The one cue a command sounds. Its gravest event wins, and a Relay Node hit outranks everything. */
export function cueFor(events: EncounterEvent[]): Cue | null {
  const hits = events.filter(event => event.type === "hit");
  if (hits.some(hit => hit.target === "Relay Node")) return cues.relay;
  if (events.some(event => event.type === "down")) return cues.down;
  if (hits.some(hit => hit.cause === "bump")) return cues.bump;
  if (hits.length) return cues.hit;
  if (events.some(event => event.type === "deploy")) return cues.deploy;
  return events.length ? cues.move : null;
}

/** The event that decides a command's cue, so the cue can sound as that event plays. -1 when there is no cue. */
export function cueEventFor(events: EncounterEvent[]): number {
  const cue = cueFor(events);
  return cue ? events.findIndex(event => cueFor([event]) === cue) : -1;
}

/** Breach Line's Sampled Cues (ADR 0005); see public/audio/breach-line/cues.json. */
export const samples = {
  deploy: "/audio/breach-line/cues/deploy.mp3",
  hit: "/audio/breach-line/cues/hit.mp3",
  bump: "/audio/breach-line/cues/bump.mp3",
  down: "/audio/breach-line/cues/down.mp3",
  relay: "/audio/breach-line/cues/relay.mp3",
};
export type Sample = keyof typeof samples;

/**
 * The physical cues a sample replaces: Cover landing, blows, Bumps, a unit going down and a Relay Node
 * struck. Selection, Undo, End Turn, Perks and the result stay synthesized tones.
 */
export const sampleFor = new Map<Cue, Sample>([
  [cues.deploy, "deploy"], [cues.hit, "hit"], [cues.bump, "bump"], [cues.down, "down"], [cues.relay, "relay"],
]);

/** The Operation's Adaptive Stems. */
export type Stem = "calm" | "intense";
/** Two takes, alternated Run by Run (see public/audio/breach-line/README.md). */
export const takes = takeStems("breach-line", ["calm", "intense"]);

/**
 * The Intense Stem comes in when the line is in danger: Grid Integrity at half or less, the last two
 * turns of an Encounter, or the Operation's final Encounter.
 */
export function stemFor({ encounter, encounterNumber }: Pick<Operation, "encounter" | "encounterNumber">): Stem {
  const danger = encounter.gridIntegrity <= fullGridIntegrity / 2 || encounter.turn >= turnLimit - 1
    || encounterNumber === encounterCount;
  return danger ? "intense" : "calm";
}
