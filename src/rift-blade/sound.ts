import { type Note } from "../kit/audio";
import { takeStems } from "../kit/takes";
import { type RoundPhase } from "./simulation";

/** Rift Blade's Sampled Cues (ADR 0005); see public/audio/rift-blade/cues.json. */
export const samples = {
  throw: "/audio/rift-blade/cues/throw.mp3",
  recall: "/audio/rift-blade/cues/recall.mp3",
  dash: "/audio/rift-blade/cues/dash.mp3",
  parry: "/audio/rift-blade/cues/parry.mp3",
  kill: "/audio/rift-blade/cues/kill.mp3",
  blocked: "/audio/rift-blade/cues/blocked.mp3",
};
export type Sample = keyof typeof samples;

/**
 * A Cue plays its Sampled Cue at `volume` once loaded, and its synthesized `fallback` tone
 * (the pre-ADR 0005 sound) before then or under `?audio=classic`.
 */
export type Cue = { sample?: Sample; volume?: number; fallback: readonly Note[] };
const tone = (frequency: number, seconds: number, type: OscillatorType): Note[] => [{ frequency, seconds, type }];

export const cues = {
  // Throws and recalls come every second or two, so they sit under the impacts.
  throw: { sample: "throw", volume: 0.55, fallback: tone(430, 0.08, "triangle") },
  recall: { sample: "recall", volume: 0.55, fallback: tone(580, 0.08, "triangle") },
  dash: { sample: "dash", volume: 0.7, fallback: tone(160, 0.1, "triangle") },
  parry: { sample: "parry", fallback: tone(1320, 0.09, "sine") },
  kill: { sample: "kill", fallback: tone(880, 0.12, "triangle") },
  blocked: { sample: "blocked", fallback: tone(330, 0.16, "sine") },
  // Win and loss are verdicts, not physical sounds, so they stay synthesized.
  victory: { fallback: tone(660, 0.45, "triangle") },
  defeat: { fallback: tone(90, 0.45, "triangle") },
} satisfies Record<string, Cue>;

/** What one step did that the player should hear. */
export type StepSounds = { kill: boolean; parry: boolean; blocked: boolean; threw: boolean; recalled: boolean; dashed: boolean };

/** The Cues for one step, in the order they play. An impact outranks the player's own moves. */
export function cuesFor({ kill, parry, blocked, threw, recalled, dashed }: StepSounds): Cue[] {
  if (parry || kill) return [...(parry ? [cues.parry] : []), ...(kill ? [cues.kill] : [])];
  if (blocked) return [cues.blocked];
  if (threw) return [cues.throw];
  if (recalled) return [cues.recall];
  if (dashed) return [cues.dash];
  return [];
}

/** The Arena Round's Adaptive Stems: the Calm Stem between waves, the Intense Stem while rivals press. */
export type Stem = "calm" | "intense";
export function stemFor(phase: RoundPhase): Stem {
  return phase === "waves" || phase === "warning" || phase === "overtime" ? "intense" : "calm";
}

/** Two takes, alternated Run by Run (see public/audio/rift-blade/README.md). */
export const takes = takeStems("rift-blade", ["calm", "intense"]);
