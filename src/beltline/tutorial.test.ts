import { expect, test } from "vitest";
import { createRun, demolish, extractTicks, generateMap, place, step } from "./sim";
import { expansionHint, tutorialStep, tutorialText } from "./tutorial";

test("the tutorial walks from ore to the first counted Item, reading each step off the factory", () => {
  const run = createRun(generateMap("tutorial"));
  const vein = run.veins.findIndex(found => found?.ore === "iron-ore");
  const at = (index: number) => ({ x: index % run.width, y: Math.floor(index / run.width) });
  const open = run.veins.findIndex((found, index) => !found && !run.obstacles[index] && place(run, "belt", at(index), "east"));

  // The Belt above came first, yet the tutorial still asks for an Extractor before anything else.
  expect(tutorialStep(run)).toBe("extract");
  run.buildings[open] = null;
  expect(tutorialStep(run)).toBe("extract");
  expect(place(run, "extractor", at(vein), "east")).toBe(true);
  expect(tutorialStep(run)).toBe("belt");
  expect(place(run, "belt", at(open), "east")).toBe(true);
  expect(tutorialStep(run)).toBe("process");
  run.buildings[open] = null;
  expect(place(run, "processor", at(open), "east", "iron-plate")).toBe(true);
  expect(tutorialStep(run)).toBe("feed");
  run.counted = { "iron-plate": 1 };
  expect(tutorialStep(run)).toBe("done");
  expect(tutorialText.done).toBe("");
  run.veins[vein]!.amount = 70;
  expect(expansionHint(run)).toContain("Short by 1 plate.");
  const processor = run.buildings.at(open);
  if (processor?.kind !== "processor") throw new Error("Missing Processor");
  processor.crafting = true;
  expect(expansionHint(run)).toBe("");
  processor.crafting = false;
  run.contractIndex++;
  expect(expansionHint(run)).toBe("");
});

test("the tutorial teaches that a Processor goes onto the Belt line", () => {
  expect(tutorialText.process).toContain("click a Belt in the line");
});

test("coaching asks for a feed after an unfed Processor replaces the supplied one", () => {
  const run = createRun({
    width: 6, height: 3, hub: { x: 4, y: 1 }, obstacles: [],
    veins: [{ x: 0, y: 0, ore: "iron-ore", amount: 100 }],
  }, [{ title: "Contract 1", quotas: { "iron-plate": 1 }, seconds: 100 }]);
  expect(place(run, "extractor", { x: 0, y: 0 }, "east")).toBe(true);
  expect(place(run, "processor", { x: 1, y: 0 }, "east")).toBe(true);
  for (let tick = 0; tick < extractTicks; tick++) step(run);
  expect(tutorialStep(run)).toBe("deliver");
  expect(demolish(run, { x: 1, y: 0 })).toBe(true);
  expect(place(run, "processor", { x: 3, y: 0 }, "east")).toBe(true);
  expect(tutorialStep(run)).toBe("feed");
});
