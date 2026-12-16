import { nextTake as nextTakeFor, takeStems } from "../kit/takes";
import { type Run } from "./run";

/**
 * Deep Vein's two soundtracks, alternated Run by Run. Each holds a Relax Stem and a Peak Stem
 * cut from the same bars. A Run plays one take, so the audio budget counts only the larger.
 */
export const takes = takeStems("deep-vein", ["relax", "peak"]);
export type Stem = "relax" | "peak";
export const nextTake = () => nextTakeFor("games:deep-vein-runs");

/** The Peak Stem rises with the Director's peak and holds through the extraction countdown. */
export function stemFor({ director, extraction }: Pick<Run, "director" | "extraction">): Stem {
  if (extraction !== null) return "peak";
  return director.phase === "Sustain Peak" || director.phase === "Peak Fade" ? "peak" : "relax";
}

/** Alternate the two mining hits tick by tick, so repeated ticks don't sound identical. */
export function miningHitFor(progress: number) {
  return Math.round(progress * 10) % 2 ? "mining-hit-1" : "mining-hit-2";
}

export const samples = {
  "carbine-shot": "/audio/deep-vein/cues/carbine-shot.mp3",
  "scattergun-blast": "/audio/deep-vein/cues/scattergun-blast.mp3",
  "damage-taken": "/audio/deep-vein/cues/damage-taken.mp3",
  "mining-hit-1": "/audio/deep-vein/cues/mining-hit-1.mp3",
  "mining-hit-2": "/audio/deep-vein/cues/mining-hit-2.mp3",
  "vein-cracked": "/audio/deep-vein/cues/vein-cracked.mp3",
};
