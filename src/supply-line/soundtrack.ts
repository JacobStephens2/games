import { nextTake as nextTakeFor, takeStems } from "../kit/takes";
import type { Run } from "./simulation";

/**
 * Supply Line's two soundtracks, alternated Run by Run. Each holds a Calm Stem and an Intense Stem
 * cut from the same bars (see public/audio/supply-line/README.md).
 */
export const takes = takeStems("supply-line", ["calm", "intense"]);
export type Stem = "calm" | "intense";
export const nextTake = () => nextTakeFor("games:supply-line-runs");

/** The march turns intense once either stronghold is struck, or the rival holds two Milepost Flags. */
export function stemFor(run: Pick<Run, "sides" | "flags">): Stem {
  const struck = run.sides.player.hp < run.sides.player.maxHp || run.sides.enemy.hp < run.sides.enemy.maxHp;
  const rivalFlags = run.flags.filter(flag => flag.owner === "enemy").length;
  return struck || rivalFlags >= 2 ? "intense" : "calm";
}

/** Supply Line's Sampled Cues (ADR 0005); see public/audio/supply-line/cues.json. */
export const samples = {
  "clash-1": "/audio/supply-line/cues/clash-1.mp3",
  "clash-2": "/audio/supply-line/cues/clash-2.mp3",
  "stronghold-hit": "/audio/supply-line/cues/stronghold-hit.mp3",
  "barricade-break": "/audio/supply-line/cues/barricade-break.mp3",
  fortify: "/audio/supply-line/cues/fortify.mp3",
  mill: "/audio/supply-line/cues/mill.mp3",
};
export type Sample = keyof typeof samples;

/** Melee clashes come often, so they sit under the rest; the two takes alternate so a skirmish doesn't machine-gun one sound. */
export const sampleVolume: Partial<Record<Sample, number>> = { "clash-1": 0.7, "clash-2": 0.55 };
