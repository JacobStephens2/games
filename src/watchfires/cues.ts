import { type Note } from "../kit/audio";
import { player } from "./input";
import type { Night, NightEvent } from "./rules";

/** A cue for the Slice Kit: a `playNotes` sequence, or one `playPluck` frequency in hertz. */
export type Cue = { notes: readonly Note[] } | { pluck: number };

const run = (frequencies: readonly number[], type: OscillatorType = "triangle", seconds = 0.09): Cue =>
  ({ notes: frequencies.map(frequency => ({ frequency, seconds, type })) });

const bell = (frequency: number): Note => ({ frequency, seconds: 0.42, type: "sine", volume: 0.2 });
const horn: readonly Note[] = [bell(392), bell(294)];
const fanfare: readonly Note[] = [523, 659, 784, 1047].map(frequency => ({ frequency, seconds: 0.11, type: "triangle" }));

export const cues = {
  tool: { pluck: 587 },
  // An order accepted: the tell starts winding up.
  order: { pluck: 392 },
  guard: { pluck: 494 },
  refuse: { notes: [{ frequency: 150, seconds: 0.08, type: "square", volume: 0.1 }] },
  spark: run([330, 494, 659], "triangle", 0.1),
  // A fire catching: a crackle that rises. A Bonfire starts lower and climbs further.
  watchfire: { notes: [{ frequency: 260, endFrequency: 620, seconds: 0.18, type: "sawtooth", volume: 0.12 }] },
  bonfire: { notes: [{ frequency: 130, endFrequency: 520, seconds: 0.34, type: "sawtooth", volume: 0.14 }] },
  rivalFire: { notes: [{ frequency: 520, endFrequency: 780, seconds: 0.12, type: "sine", volume: 0.08 }] },
  // A Douse smoulders out: a hiss falling away.
  douse: { notes: [{ frequency: 480, endFrequency: 70, seconds: 0.4, type: "sawtooth", volume: 0.13 }] },
  flare: { notes: [{ frequency: 330, endFrequency: 1320, seconds: 0.26, type: "triangle", volume: 0.16 }] },
  // The Guard's catch: two quick knocks, then the fine.
  caught: run([880, 880, 587], "square", 0.07),
  craft: run([196, 392, 294], "square", 0.1),
  collapse: { notes: [{ frequency: 180, endFrequency: 55, seconds: 0.45, type: "sawtooth", volume: 0.18 }] },
  fizzle: { notes: [{ frequency: 240, endFrequency: 160, seconds: 0.14, type: "triangle", volume: 0.1 }] },
  horn: { notes: horn },
  feat: { notes: fanfare },
  // A Horn that pays the player a Feat rings first, then the fanfare.
  hornFeat: { notes: [...horn, ...fanfare] },
  rivalFeat: run([440, 370, 311], "triangle", 0.13),
  victory: run([523, 659, 784, 1047, 1319], "triangle", 0.16),
  defeat: run([330, 247, 196, 165], "triangle", 0.2),
  draw: run([392, 392, 330], "sine", 0.18),
} as const satisfies Record<string, Cue>;

/** The one cue a step sounds. The Night's end outranks a Feat, a Feat a Horn, and a Horn every fire. */
export function cueFor({ events, result }: Pick<Night, "events" | "result">): Cue | null {
  if (result) return result.winner === null ? cues.draw : result.winner === player ? cues.victory : cues.defeat;
  const first = (test: (event: NightEvent) => boolean) => events.find(test);
  const feat = first(event => event.type === "feat" && event.side === player);
  const rang = first(event => event.type === "horn");
  if (feat) return rang ? cues.hornFeat : cues.feat;
  if (rang) return cues.horn;
  if (first(event => event.type === "feat")) return cues.rivalFeat;
  if (first(event => event.type === "caught")) return cues.caught;
  if (first(event => event.type === "collapsed")) return cues.collapse;
  if (first(event => event.type === "doused")) return cues.douse;
  if (first(event => event.type === "flared")) return cues.flare;
  if (first(event => event.type === "crafted")) return cues.craft;
  const lit = first(event => event.type === "lit" && event.side === player);
  if (lit?.type === "lit") return lit.fire === "Bonfire" ? cues.bonfire : cues.watchfire;
  if (first(event => event.type === "lit")) return cues.rivalFire;
  return first(event => event.type === "fizzled" && event.side === player) ? cues.fizzle : null;
}
