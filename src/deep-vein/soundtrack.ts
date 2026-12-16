import { type Run } from "./run";

/**
 * Deep Vein's two soundtracks, alternated Run by Run. Each holds a Relax Stem and a Peak Stem
 * cut from the same bars. A Run plays one take, so the audio budget counts only the larger.
 */
export const takes = {
  a: { relax: "/audio/deep-vein/take-a/relax.mp3", peak: "/audio/deep-vein/take-a/peak.mp3" },
  b: { relax: "/audio/deep-vein/take-b/relax.mp3", peak: "/audio/deep-vein/take-b/peak.mp3" },
};
export type Take = keyof typeof takes;
export type Stem = keyof typeof takes.a;

const runsKey = "games:deep-vein-runs";

/** A player's first Run plays Take A, the next Take B, alternating across Runs and visits. */
export function takeForRun(runsBefore: number): Take {
  return runsBefore % 2 ? "b" : "a";
}

/** Picks this Run's take and counts the Run, remembered in localStorage when it is available. */
export function nextTake(storage: Pick<Storage, "getItem" | "setItem"> | undefined = globalThis.localStorage): Take {
  let runs = 0;
  try {
    runs = Number.parseInt(storage?.getItem(runsKey) ?? "0", 10) || 0;
    storage?.setItem(runsKey, String(runs + 1));
  } catch {
    // Without storage every visit starts on Take A, and Runs still alternate within it.
    runs = fallbackRuns++;
  }
  return takeForRun(runs);
}
let fallbackRuns = 0;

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
