import { type EncounterEvent } from "./encounter";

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
