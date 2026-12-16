import { existsSync } from "node:fs";
import { expect, test } from "vitest";
import { cascadePitch, CHARTER_CUE, CHARTER_SAMPLE, DRAFT_HAND_CUE, ORDER_CUES, ORDER_SAMPLES, samples, stemFor, takes } from "./cues";
import type { Run } from "./simulation";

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

const at = (orders: number, quota = 100, harvest: Run["harvest"] = null) =>
  ({ orders, season: { quota }, harvest }) as unknown as Pick<Run, "orders" | "season" | "harvest">;

test("the Intense Stem comes in once half the Orders are spent and the projection still misses the Quota", () => {
  expect(stemFor(at(4), 0)).toBe("calm");
  expect(stemFor(at(3), 40)).toBe("calm");
  expect(stemFor(at(2), 99)).toBe("intense");
  expect(stemFor(at(0), 40)).toBe("intense");
  expect(stemFor(at(1), 100)).toBe("calm");
});

test("a sealed Harvest keeps the Intense Stem only when it missed the Quota", () => {
  expect(stemFor(at(0, 100, { passed: false } as Run["harvest"]), 0)).toBe("intense");
  expect(stemFor(at(0, 100, { passed: true } as Run["harvest"]), 0)).toBe("calm");
});

test("every stem and Sampled Cue ships in public/", () => {
  const urls = [...Object.values(takes).flatMap(Object.values), ...Object.values(samples)];
  for (const url of urls) expect(existsSync(new URL(`../../public${url}`, import.meta.url)), url).toBe(true);
});

test("Build, Clear, Redraw and a drafted Charter are sampled; Tend and a Draft Hand pick stay synthesized", () => {
  expect(ORDER_SAMPLES).toEqual({ Build: "build", Clear: "clear", Redraw: "redraw" });
  expect(CHARTER_SAMPLE).toBe("charter");
  expect(Object.keys(samples).sort()).toEqual(["build", "charter", "clear", "redraw"]);
});
