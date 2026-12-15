import { type Note } from "../kit/audio";
import { isDark, structureRule, type Island } from "./island";

/** A cue for the Slice Kit: a `playNotes` sequence, or one `playPluck` frequency in hertz. */
export type Cue = { notes: readonly Note[] } | { pluck: number };

const run = (frequencies: readonly number[], type: OscillatorType = "triangle", seconds = 0.09): Cue =>
  ({ notes: frequencies.map(frequency => ({ frequency, seconds, type })) });

export const cues = {
  tool: { pluck: 587 },
  refuse: { notes: [{ frequency: 150, seconds: 0.08, type: "square", volume: 0.1 }] },
  explore: run([530, 750]),
  wood: run([260, 375]),
  stone: run([245, 190], "square"),
  relic: run([660, 880, 1100], "sine"),
  build: run([330, 495]),
  brazier: { notes: [{ frequency: 220, endFrequency: 660, seconds: 0.3, type: "sawtooth", volume: 0.12 }] },
  nightfall: run([390, 260, 195], "sine", 0.16),
  dawn: run([392, 523, 659], "sine", 0.14),
  boon: run([523, 784, 1047], "sine", 0.12),
  // A bowstring, and the same string turned by armor.
  volley: { pluck: 880 },
  glance: { pluck: 1480 },
  // A hiss of sparks.
  embers: { notes: [{ frequency: 990, endFrequency: 330, seconds: 0.18, type: "sawtooth", volume: 0.08 }] },
  strike: { notes: [{ frequency: 160, seconds: 0.1, type: "square" }] },
  smash: { notes: [{ frequency: 220, endFrequency: 70, seconds: 0.22, type: "sawtooth" }] },
  breach: { notes: [{ frequency: 145, endFrequency: 60, seconds: 0.34, type: "sawtooth", volume: 0.24 }] },
  victory: run([523, 659, 784, 1047], "triangle", 0.16),
  defeat: run([330, 247, 165], "triangle", 0.2),
} as const satisfies Record<string, Cue>;

const harvestCues = { Wood: cues.wood, Stone: cues.stone, Relics: cues.relic };

/** The one cue the latest command or Night tick sounds. Its gravest event wins. */
export function cueFor(island: Island): Cue | null {
  const { events } = island;
  const has = (test: (event: Island["events"][number]) => boolean) => events.some(test);
  if (has(event => event.type === "breach")) return cues.breach;
  if (has(event => event.type === "strike" && event.broke)) return cues.smash;
  if (has(event => event.type === "strike")) return cues.strike;
  if (has(event => event.type === "volley" && event.routed > 0)) return cues.volley;
  if (has(event => event.type === "embers")) return cues.embers;
  if (has(event => event.type === "volley")) return cues.glance;
  // A Daylight action that brings Nightfall still sounds for the action. Nightfall alone is End Day.
  const [first] = events;
  switch (first?.type) {
    case "explore": return cues.explore;
    case "harvest": return harvestCues[first.resource];
    // A structure that sheds light catches with the Brazier's cue.
    case "build": return structureRule(island, first.structure).aura ? cues.brazier : cues.build;
    case "nightfall": return cues.nightfall;
    case "dawn": return cues.dawn;
    case "draft": return cues.boon;
    default: return null;
  }
}

/** Island Watch's two Adaptive Stems, as the Slice Kit's stem player takes them: loops cut from the same bars. */
export const stems = { day: "/audio/sunset-claim/day-calm.mp3", night: "/audio/sunset-claim/night-raid.mp3" };
export type Stem = keyof typeof stems;

/** The stem a Run is heard under: the Night Stem while night lies on the island, the Day Stem otherwise. */
export const stemFor = (island: Island): Stem => isDark(island) ? "night" : "day";
