import { expect, test } from "vitest";
import { cascadePitch, CHARTER_CUE, DRAFT_HAND_CUE, ORDER_CUES } from "./cues";

test("the Harvest Cascade climbs one semitone per step from A3", () => {
  expect(cascadePitch(0)).toBe(220);
  expect(cascadePitch(12)).toBeCloseTo(440, 9);
  expect(cascadePitch(1) / cascadePitch(0)).toBeCloseTo(2 ** (1 / 12), 12);
  expect(cascadePitch(24)).toBeGreaterThan(cascadePitch(23));
});

test("each Order, a Draft Hand pick and a drafted Charter has its own short cue", () => {
  expect(Object.keys(ORDER_CUES).sort()).toEqual(["Build", "Clear", "Redraw", "Tend"]);
  const cues = [...Object.values(ORDER_CUES), DRAFT_HAND_CUE, CHARTER_CUE];
  expect(new Set(cues.map(cue => JSON.stringify(cue))).size).toBe(cues.length);
  for (const cue of cues) {
    expect(cue.length).toBeGreaterThan(0);
    // Short enough to finish before the next tap, and never the triangle pluck the Cascade owns.
    expect(cue.reduce((total, note) => total + note.seconds, 0)).toBeLessThanOrEqual(0.3);
    for (const note of cue) {
      expect(note.frequency).toBeGreaterThanOrEqual(110);
      expect(note.frequency).toBeLessThanOrEqual(1200);
      expect(note.type).toBe("sine");
    }
  }
});
