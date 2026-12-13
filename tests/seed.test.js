import assert from "node:assert/strict";
import test from "node:test";
import * as seed from "../prototypes/shared/seed.js";
import { formatWhatsAppResult } from "../prototypes/shared/share.js";

test("the same seed produces the same sequence of random values", () => {
  const first = seed.createRandom("2026-12-13");
  const second = seed.createRandom("2026-12-13");
  const different = seed.createRandom("2026-12-14");
  const sample = (random) => Array.from({ length: 8 }, () => random());

  const values = sample(first);
  assert.deepEqual(values, sample(second));
  assert.notDeepEqual(values, sample(different));
  assert.ok(values.every((value) => value >= 0 && value < 1));
  assert.ok(new Set(values).size > 1);
});

test("reads a URL seed and uses the local calendar date when the parameter is missing", () => {
  const localDate = new Date(2027, 0, 2, 0, 30);
  assert.equal(seed.getSeed("https://example.test/ice-cut/?seed=first+snow%2B%E2%9D%84", localDate), "first snow+❄");
  assert.equal(seed.getSeed("https://example.test/ice-cut/?mode=practice", localDate), "2027-01-02");
});

test("opens the exact seed from a share card even when the seed is empty", () => {
  const result = formatWhatsAppResult({
    title: "Ice Cut",
    seed: "",
    scores: ["Score: 42"],
    url: "https://fun.stephens.page/ice-cut/",
  });
  const sharedUrl = result.split("\n").at(-1);
  assert.equal(seed.getSeed(sharedUrl, new Date(2027, 0, 2)), "");
});

test("a seed reproduces integer rolls, fractional ranges, and shuffles", () => {
  const original = ["Forest", "Quarry", "Meadow", "Relic Shrine"];
  const sample = () => {
    const random = seed.createRandom("first snow");
    return {
      integers: Array.from({ length: 16 }, () => random.int(2, 8)),
      ranges: Array.from({ length: 16 }, () => random.range(0.25, 0.75)),
      shuffled: random.shuffle(original),
    };
  };

  const first = sample();
  assert.deepEqual(first, sample());
  assert.ok(first.integers.every((value) => Number.isInteger(value) && value >= 2 && value <= 8));
  assert.ok(first.ranges.every((value) => value >= 0.25 && value < 0.75));
  assert.ok(new Set(first.ranges).size > 1);
  assert.notDeepEqual(first.shuffled, original);
  assert.deepEqual([...first.shuffled].sort(), [...original].sort());
  assert.deepEqual(original, ["Forest", "Quarry", "Meadow", "Relic Shrine"]);
});
