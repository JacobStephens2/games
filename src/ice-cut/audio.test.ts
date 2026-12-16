import { existsSync } from "node:fs";
import { expect, test, vi } from "vitest";
import type { Note } from "../kit/audio";
import { stepsPerSecond } from "../kit/timestep";
import { createCueFor, createCues, cues, samples, stemFor, takes } from "./audio";
import { advanceRun, createRun } from "./simulation";

const dt = 1 / stepsPerSecond;
const fresh = createRun("first snow");
const cutting = advanceRun(fresh, dt, [{ type: "start", x: -5, y: 22 }, { type: "move", x: 30, y: 22 }]);
const captured = advanceRun(fresh, dt, [
  { type: "start", x: -5, y: 22 }, { type: "move", x: 0, y: 22 }, { type: "move", x: 50, y: 12 }, { type: "release", x: 100, y: 22 },
]);

test("the Intense Stem plays while a Crack is being cut and on the last life", () => {
  expect(stemFor(fresh)).toBe("calm");
  expect(stemFor(cutting)).toBe("intense");
  // Pressing on the snow bank without moving onto the ice is not yet a Crack.
  expect(stemFor({ crack: { cursor: { x: -5, y: 22 }, points: [] }, lives: 3 })).toBe("calm");
  expect(stemFor({ crack: null, lives: 1 })).toBe("intense");
  expect(stemFor({ crack: null, lives: 2 })).toBe("calm");
});

test("every stem and Sampled Cue ships in public/", () => {
  const urls = [...Object.values(takes).flatMap(Object.values), ...Object.values(samples)];
  for (const url of urls) expect(existsSync(new URL(`../../public${url}`, import.meta.url)), url).toBe(true);
});

test("the ice's snap, shatter and scrape are Sampled Cues; the catch chime stays synthesized over the shatter", () => {
  expect([cues.snap.sample, cues.shatter.sample, cues.scrape.sample]).toEqual(["ice-snap", "ice-shatter", "ice-scrape"]);
  const cue = createCueFor()(fresh, captured);
  expect(cue?.sample).toBe("ice-shatter");
  expect(cue?.over?.map(note => note.frequency)).toEqual([988, 1319]);
  expect(createCueFor()(fresh, cutting)).toBe(cues.scrape);
});

test("a loaded sample plays with the chime on top; without it the synthesized notes play", () => {
  const playNotes = vi.fn(async (_notes: readonly Note[]) => true);
  const play = vi.fn(async () => true);
  createCues({ playNotes }, { has: () => true, play })(fresh, captured);
  expect(play).toHaveBeenCalledWith("ice-shatter", cues.shatter.notes, { volume: undefined });
  expect(playNotes.mock.calls[0]![0].map(note => note.frequency)).toEqual([988, 1319]);

  playNotes.mockClear();
  play.mockClear();
  createCues({ playNotes }, { has: () => false, play })(fresh, captured);
  expect(play).not.toHaveBeenCalled();
  expect(playNotes.mock.calls[0]![0].map(note => note.frequency)).toEqual([1160, 650, 988, 1319]);
});
