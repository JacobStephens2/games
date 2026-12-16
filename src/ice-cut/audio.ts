import type { Note } from "../kit/audio";
import type { mountHud } from "../kit/hud";
import { takeStems } from "../kit/takes";
import type { Run } from "./simulation";

/** Ice Cut's Sampled Cues (ADR 0005); see public/audio/ice-cut/cues.json. */
export const samples = {
  "ice-snap": "/audio/ice-cut/cues/ice-snap.mp3",
  "ice-shatter": "/audio/ice-cut/cues/ice-shatter.mp3",
  "ice-scrape": "/audio/ice-cut/cues/ice-scrape.mp3",
  "pond-ambience": "/audio/ice-cut/cues/pond-ambience.mp3",
};
export type Sample = keyof typeof samples;

/** One take, the Nordic soundtrack, on every Run (see public/audio/ice-cut/README.md). */
export const takeOrder = ["a"] as const;
export const takes = takeStems("ice-cut", ["calm", "intense"], takeOrder);
export type Stem = "calm" | "intense";

/** The Intense Stem plays while a Crack is being cut and on the last life. */
export function stemFor(run: Pick<Run, "crack" | "lives">): Stem {
  return run.crack?.points.length || run.lives === 1 ? "intense" : "calm";
}

const scrape: Note[] = [
  { frequency: 260, endFrequency: 84, seconds: 0.055, type: "sawtooth", volume: 0.08 },
];
const shatter: Note[] = [
  { frequency: 1160, endFrequency: 360, seconds: 0.045, type: "triangle", volume: 0.16 },
  { frequency: 650, endFrequency: 95, seconds: 0.12, type: "sawtooth", volume: 0.09 },
];
const chime = [{ frequency: 988, seconds: 0.08 }, { frequency: 1319, seconds: 0.15 }];
const fanfare: Note[] = [392, 494, 587, 784].map((frequency, index) => ({
  frequency, seconds: index === 3 ? 0.24 : 0.085, type: "triangle",
}));
const snap: Note[] = [
  { frequency: 220, endFrequency: 58, seconds: 0.085, type: "square", volume: 0.12 },
  { frequency: 82, endFrequency: 45, seconds: 0.15, type: "triangle", volume: 0.19 },
];

/**
 * A Cue for the Slice Kit. The physical sounds of the ice (`sample`) play a Sampled Cue once it has
 * loaded and their synthesized `notes` otherwise; the catch chime and trap fanfare (`over`) always
 * play as notes, after the ice.
 */
export interface Cue { sample?: Sample; volume?: number; notes: readonly Note[]; over?: readonly Note[]; waitForActivation?: boolean }

export const cues = {
  snap: { sample: "ice-snap", notes: snap },
  shatter: { sample: "ice-shatter", notes: shatter },
  // The blade scrapes every few ticks while cutting, so it sits under the music.
  scrape: { sample: "ice-scrape", volume: 0.35, notes: scrape, waitForActivation: false },
} satisfies Record<string, Cue>;

/** Which Cue, if any, a step from `before` to `run` sounds. */
export function createCueFor() {
  let lastScrape = -Infinity;
  return (before: Run, run: Run): Cue | null => {
    if (before.pondNumber !== run.pondNumber) lastScrape = -Infinity;
    if (run.hitstop > before.hitstop) return cues.snap;
    if (run.cleared > before.cleared) {
      const caught = run.fishCaught > before.fishCaught;
      const trapped = run.predators.length < before.predators.length;
      const over = [...(caught ? chime : []), ...(trapped ? fanfare : [])];
      return over.length ? { ...cues.shatter, over } : cues.shatter;
    }
    if (run.crack?.points.length && run.crack !== before.crack && run.tick - lastScrape >= 6) {
      lastScrape = run.tick;
      return cues.scrape;
    }
    return null;
  };
}

type Hud = ReturnType<typeof mountHud>;

/** The part of the Slice Kit's sample bank the Cues use. */
export interface SampledCues {
  has(name: Sample): boolean;
  play(name: Sample, fallback: readonly Note[], options?: { volume?: number }): Promise<boolean>;
}

export function createCues(hud: Pick<Hud, "playNotes">, sampled: SampledCues) {
  const cueFor = createCueFor();
  return (before: Run, run: Run) => {
    const cue = cueFor(before, run);
    if (!cue) return;
    const waitForActivation = cue.waitForActivation ?? true;
    if (cue.sample && sampled.has(cue.sample)) {
      void sampled.play(cue.sample, cue.notes, { volume: cue.volume });
      if (cue.over) void hud.playNotes(cue.over, { waitForActivation });
    } else {
      void hud.playNotes([...cue.notes, ...(cue.over ?? [])], { waitForActivation });
    }
  };
}
