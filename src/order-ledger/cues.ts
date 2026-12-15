import type { Note } from "../kit/audio";
import type { Order } from "./simulation";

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
