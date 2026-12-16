import { stepsPerSecond } from "../kit/timestep";
import { takeStems } from "../kit/takes";

/** Beltline's Sampled Cues (ADR 0005); see public/audio/beltline/cues.json. */
export const samples = {
  place: "/audio/beltline/cues/place.mp3",
  demolish: "/audio/beltline/cues/demolish.mp3",
  delivery: "/audio/beltline/cues/delivery.mp3",
  stall: "/audio/beltline/cues/stall.mp3",
  "factory-hum": "/audio/beltline/cues/factory-hum.mp3",
};
export type Sample = keyof typeof samples;

/** The Cues a physical change in the factory sounds through a sample; the rest stay synthesized. */
export const sampledCues = ["place", "demolish", "delivery", "stall"] as const satisfies readonly Sample[];

/** How loud the Factory Hum sits under the music. */
export const humVolume = 0.5;

/** The Run's Adaptive Stems: calm while a Contract has time, intense in its last 30 seconds. */
export type Stem = "calm" | "intense";
export const intenseTicks = 30 * stepsPerSecond;
export function stemFor(ticksLeft: number): Stem {
  return ticksLeft < intenseTicks ? "intense" : "calm";
}

/** Three takes, rotated Run by Run (see public/audio/beltline/README.md). */
export const takeOrder = ["a", "b", "c"] as const;
export const takes = takeStems("beltline", ["calm", "intense"], takeOrder);
export const runsKey = "games:beltline-runs";
