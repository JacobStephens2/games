import assert from "node:assert/strict";
import test from "node:test";
import * as seed from "../prototypes/shared/seed.js";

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

test("reads a URL seed and uses the local calendar date when the seed is missing or empty", () => {
  const localDate = new Date(2027, 0, 2, 0, 30);
  assert.equal(seed.getSeed("https://example.test/ice-cut/?seed=first+snow%2B%E2%9D%84", localDate), "first snow+❄");
  assert.equal(seed.getSeed("https://example.test/ice-cut/?mode=practice", localDate), "2027-01-02");
  assert.equal(seed.getSeed("https://example.test/ice-cut/?seed=", localDate), "2027-01-02");
});
