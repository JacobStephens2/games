import type { Note } from "../kit/audio";
import { takeStems } from "../kit/takes";
import { ORDERS_PER_SEASON, type Order, type Run } from "./simulation";

type Cue = readonly (Note & { seconds: number })[];

const note = (frequency: number, seconds: number): Cue[number] => ({ frequency, seconds, type: "sine", volume: 0.12 });

/** The Harvest Cascade's pluck for a step: one semitone higher each time, from A3. */
export const cascadePitch = (step: number) => 220 * 2 ** (step / 12);

/** What spending each Order sounds like. Sine tones, so the Cascade's triangle plucks stand apart. */
export const ORDER_CUES: Readonly<Record<Order["type"], Cue>> = {
  Build: [note(392, 0.06), note(523.25, 0.09)],
  Tend: [note(440, 0.05), note(554.37, 0.05), note(659.25, 0.08)],
  Clear: [note(246.94, 0.07), note(185, 0.09)],
  Redraw: [note(493.88, 0.04), note(369.99, 0.04), note(493.88, 0.06)],
};

/** Picking a Holding from the Draft Hand. */
export const DRAFT_HAND_CUE: Cue = [note(587.33, 0.05)];

/** Drafting a Charter between Seasons. */
export const CHARTER_CUE: Cue = [note(523.25, 0.07), note(659.25, 0.07), note(783.99, 0.12)];

/** Order Ledger's Sampled Cues (ADR 0005); see public/audio/order-ledger/cues.json. */
export const samples = {
  build: "/audio/order-ledger/cues/build.mp3",
  clear: "/audio/order-ledger/cues/clear.mp3",
  redraw: "/audio/order-ledger/cues/redraw.mp3",
  charter: "/audio/order-ledger/cues/charter.mp3",
};
export type Sample = keyof typeof samples;

/**
 * The Orders that sound like the work they do. Tend, a Draft Hand pick and the Cascade's plucks stay
 * synthesized: they are feedback, not a physical act.
 */
export const ORDER_SAMPLES: Readonly<Partial<Record<Order["type"], Sample>>> = {
  Build: "build",
  Clear: "clear",
  Redraw: "redraw",
};

/** Drafting a Charter seals it: a quill and a wax seal. */
export const CHARTER_SAMPLE: Sample = "charter";

/** The Ledger's Adaptive Stems. */
export type Stem = "calm" | "intense";
/** Two takes, alternated Run by Run (see public/audio/order-ledger/README.md). */
export const takes = takeStems("order-ledger", ["calm", "intense"]);

/**
 * The Intense Stem comes in when the Quota is at risk: half the Season's Orders are spent and the
 * projected Harvest still falls short, or a sealed Harvest missed it.
 */
export function stemFor(run: Pick<Run, "orders" | "season" | "harvest">, projected: number): Stem {
  if (run.harvest) return run.harvest.passed ? "calm" : "intense";
  return run.orders <= ORDERS_PER_SEASON / 2 && projected < run.season.quota ? "intense" : "calm";
}
