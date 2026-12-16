import { takeStems } from "../kit/takes";
import { countClockShrines, SHRINE_VICTORY_REQUIRED, type SimEvent, type SkirmishState } from "./rules";

/**
 * Crown & Frontier's two soundtracks, alternated Run by Run. Each holds a Muster Stem (the melody)
 * and a Clash Stem (the full mix, drums added), cut from the same bars.
 */
export const takes = takeStems("crown-and-frontier", ["calm", "intense"]);
export type Stem = "calm" | "intense";

/** How long the Clash Stem holds after the last blow, so a skirmish does not flicker the music. */
export const clashHoldSeconds = 8;

/** Events that mark a clash: any blow landing, any unit falling, or a Keep under attack. */
export function isClash(event: SimEvent) {
  return event.type === "combatHit" || event.type === "unitSlain" || event.type === "keepUnderAttack";
}

/** Whether either side's Sacred Shrine victory clock is running right now. */
export function shrineClockRunning(state: Pick<SkirmishState, "shrines" | "sides" | "result">) {
  if (state.result) return false;
  return (["player", "rival"] as const).some(side => countClockShrines(state.shrines, side) >= SHRINE_VICTORY_REQUIRED);
}

/**
 * The Clash Stem plays while a Sacred Shrine clock runs, or within `clashHoldSeconds` of a clash;
 * the Muster Stem otherwise. `lastClash` is the Run's elapsed seconds at the last clash.
 */
export function stemFor(state: Pick<SkirmishState, "shrines" | "sides" | "result" | "elapsed">, lastClash: number): Stem {
  if (state.result) return "calm";
  return shrineClockRunning(state) || state.elapsed - lastClash < clashHoldSeconds ? "intense" : "calm";
}

/** Crown & Frontier's Sampled Cues (ADR 0005); see public/audio/crown-and-frontier/cues.json. */
export const samples = {
  "melee-hit": "/audio/crown-and-frontier/cues/melee-hit.mp3",
  "arrow-hit": "/audio/crown-and-frontier/cues/arrow-hit.mp3",
  "unit-slain": "/audio/crown-and-frontier/cues/unit-slain.mp3",
  "keep-alarm": "/audio/crown-and-frontier/cues/keep-alarm.mp3",
  "building-built": "/audio/crown-and-frontier/cues/building-built.mp3",
};
export type Sample = keyof typeof samples;
