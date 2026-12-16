import { existsSync } from "node:fs";
import { expect, test } from "vitest";
import { createDirector } from "./director";
import { miningHitFor, nextTake, samples, stemFor, takeForRun, takes } from "./soundtrack";

const director = (phase: ReturnType<typeof createDirector>["phase"]) => ({ ...createDirector("quartz"), phase });

test("the Relax Stem plays through Relax and Build Up, the Peak Stem through the Director's peak", () => {
  expect(stemFor({ director: director("Relax"), extraction: null })).toBe("relax");
  expect(stemFor({ director: director("Build Up"), extraction: null })).toBe("relax");
  expect(stemFor({ director: director("Sustain Peak"), extraction: null })).toBe("peak");
  expect(stemFor({ director: director("Peak Fade"), extraction: null })).toBe("peak");
});

test("the Peak Stem holds for the whole extraction countdown, even in Relax", () => {
  expect(stemFor({ director: director("Relax"), extraction: 1 })).toBe("peak");
  expect(stemFor({ director: director("Build Up"), extraction: 3600 })).toBe("peak");
});

test("every stem and Sampled Cue ships in public/", () => {
  for (const url of [...Object.values(takes).flatMap(Object.values), ...Object.values(samples)]) {
    expect(existsSync(new URL(`../../public${url}`, import.meta.url)), url).toBe(true);
  }
});

test("successive mining ticks alternate between the two mining hits", () => {
  expect([0.1, 0.2, 0.3, 0.4].map(miningHitFor)).toEqual(["mining-hit-1", "mining-hit-2", "mining-hit-1", "mining-hit-2"]);
});

test("the first Run plays Take A, then Runs alternate B, A, B", () => {
  expect([0, 1, 2, 3].map(takeForRun)).toEqual(["a", "b", "a", "b"]);
});

test("the alternation carries across visits through localStorage", () => {
  const saved = new Map<string, string>();
  const storage = { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => void saved.set(key, value) };
  expect([nextTake(storage), nextTake(storage)]).toEqual(["a", "b"]);
  // A later visit reads the same storage and carries on.
  expect(nextTake(storage)).toBe("a");
});

test("blocked storage still alternates within the visit", () => {
  const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => {} };
  const first = nextTake(blocked);
  expect(nextTake(blocked)).not.toBe(first);
});
