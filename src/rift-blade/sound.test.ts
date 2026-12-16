import { existsSync } from "node:fs";
import { expect, test } from "vitest";
import { cues, cuesFor, samples, stemFor, takes, type StepSounds } from "./sound";

const quiet: StepSounds = { kill: false, parry: false, blocked: false, threw: false, recalled: false, dashed: false };
const step = (sounds: Partial<StepSounds>) => cuesFor({ ...quiet, ...sounds });

test("the Intense Stem plays while rivals press, the Calm Stem between waves and after a clear", () => {
  expect((["waves", "warning", "overtime"] as const).map(stemFor)).toEqual(["intense", "intense", "intense"]);
  expect((["hold", "nextWave", "cleared"] as const).map(stemFor)).toEqual(["calm", "calm", "calm"]);
});

test("an impact outranks the player's own moves, and a parry that kills plays both", () => {
  expect(step({})).toEqual([]);
  expect(step({ parry: true, kill: true, threw: true })).toEqual([cues.parry, cues.kill]);
  expect(step({ kill: true, dashed: true })).toEqual([cues.kill]);
  expect(step({ blocked: true, recalled: true })).toEqual([cues.blocked]);
  expect(step({ threw: true, dashed: true })).toEqual([cues.throw]);
  expect(step({ recalled: true })).toEqual([cues.recall]);
  expect(step({ dashed: true })).toEqual([cues.dash]);
});

test("the physical Cues are sampled; the verdicts stay synthesized; every Cue keeps its old tone", () => {
  expect([cues.throw, cues.recall, cues.dash, cues.parry, cues.kill, cues.blocked].map(cue => cue.sample))
    .toEqual(["throw", "recall", "dash", "parry", "kill", "blocked"]);
  expect([cues.victory, cues.defeat].map(cue => "sample" in cue)).toEqual([false, false]);
  expect(Object.values(cues).map(cue => cue.fallback[0].frequency)).toEqual([430, 580, 160, 1320, 880, 330, 660, 90]);
});

test("every stem and Sampled Cue ships in public/", () => {
  const urls = [...Object.values(takes).flatMap(Object.values), ...Object.values(samples)];
  for (const url of urls) expect(existsSync(new URL(`../../public${url}`, import.meta.url)), url).toBe(true);
});
