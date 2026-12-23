import { expect, test } from "vitest";
import { buildingAt, createRun, demolish, generateMap, place, replaceBelt, tileAt, veinAt } from "./sim";
import { expansionHint, firstRunSteps } from "./tutorial";

test("the tutorial walks from ore to the first counted Item, reading each step off the factory", () => {
  const run = createRun(generateMap("tutorial"));
  const vein = tileAt(run, run.veins.findIndex(found => found?.ore === "iron-ore"));
  const open = { x: 10, y: 7 };
  const ticked = () => firstRunSteps.map(({ isComplete }) => isComplete(run));

  // A Belt built first earns its own tick without skipping the Extractor.
  expect(place(run, "belt", open, "east")).toBe(true);
  expect(ticked()).toEqual([false, true, false, false]);
  expect(demolish(run, open)).toBe(true);
  expect(ticked()).toEqual([false, false, false, false]);
  expect(place(run, "extractor", vein, "east")).toBe(true);
  expect(ticked()).toEqual([true, false, false, false]);
  expect(place(run, "belt", open, "east")).toBe(true);
  expect(ticked()).toEqual([true, true, false, false]);
  expect(replaceBelt(run, "processor", open, "iron-plate")).toBe(true);
  expect(ticked()).toEqual([true, false, true, false]);
  run.counted = { "iron-plate": 1 };
  expect(ticked()).toEqual([true, true, true, true]);
  veinAt(run, vein)!.amount = 70;
  expect(expansionHint(run)).toContain("Short by 1 plate.");
  const processor = buildingAt(run, open);
  if (processor?.kind !== "processor") throw new Error("Missing Processor");
  processor.crafting = true;
  expect(expansionHint(run)).toBe("");
  processor.crafting = false;
  run.contractIndex++;
  expect(expansionHint(run)).toBe("");
});

test("the tutorial teaches that a Processor goes onto the Belt line", () => {
  expect(firstRunSteps[2].hint).toContain("click a Belt in the line");
});
