import { expect, test } from "vitest";
import { createRandom, freshSeed, getSeed } from "./seed";

test("uses the exact non-empty URL Seed", () => {
  expect(getSeed("https://example.test/?seed=first+snow%2B%E2%9D%84")).toBe("first snow+❄");
});

test.each(["?mode=daily", "?seed="])("uses the local calendar day for %s", query => {
  for (const hour of [0, 23]) {
    expect(getSeed(`https://example.test/${query}`, new Date(2027, 0, 2, hour, 30))).toBe("2027-01-02");
  }
});

test("fresh Seeds differ and round-trip through a Run link", () => {
  const seed = freshSeed();
  expect(seed).toMatch(/^[0-9a-f]{16}$/);
  expect(getSeed(`https://example.test/?seed=${seed}`)).toBe(seed);
  expect(freshSeed()).not.toBe(seed);
});

test("every helper consumes the same reproducible Mulberry32 stream", () => {
  const items = ["a", "b", "c", "d"] as const;
  const sample = (seed: string) => {
    const random = createRandom(seed);
    return [
      random.nextFloat(), random.nextInt(2, 8), random.range(0.25, 0.75),
      random.pick(items), random.shuffle(items),
    ];
  };

  // Reference sequence from the independent Round 1 generator.
  const expected = [0.3581873953808099, 4, 0.3448303692275658, "a", ["b", "a", "c", "d"]];
  expect(sample("first snow+❄")).toEqual(expected);
  expect(sample("first snow+❄")).toEqual(expected);
  expect(sample("second snow")).not.toEqual(expected);
  expect(items).toEqual(["a", "b", "c", "d"]);
});
