import { expect, test } from "vitest";
import { createRandom } from "../kit/seed";
import type { Action } from "./rules";
import { createNight, order, preview, step } from "./simulation";

// Harmless local payloads only: malformed in-memory orders against the
// headless simulation. No deployed site or third-party service is touched.

test("an out-of-domain Craft kind cannot mint a Forge Feat", () => {
  const night = createNight("gold");
  const fake = { kind: "Free Feat", target: 5 } as unknown as Action;
  expect(preview(night, 0, fake)).toBeNull();
  expect(order(night, 0, fake)).toBe(false);
  for (let i = 0; i < 1200; i++) step(night);
  expect(night.hexes[5].craft).toBeNull();
  expect(night.sides[0].feats).toBe(0);
});

test("seed and order payloads do not pollute Object.prototype", () => {
  const night = createNight("__proto__");
  const action = JSON.parse('{"kind":"light","target":5,"__proto__":{"polluted":"yes"}}') as Action;
  order(night, 0, action);
  const polluted = (Object.prototype as Record<string, unknown>).polluted;
  delete (Object.prototype as Record<string, unknown>).polluted;
  expect(polluted).toBeUndefined();
  expect(createRandom("__proto__").pick([1, 2])).toBeGreaterThan(0);
});
