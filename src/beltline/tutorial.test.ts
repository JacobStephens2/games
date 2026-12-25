import { expect, test } from "vitest";
import { build, buildingAt, createRun, demolish, extractTicks, generateMap, step, tileAt, veinAt } from "./sim";
import { expansionHint, firstRunSteps, tutorialStep, tutorialText } from "./tutorial";

test("the First Run Checklist walks from ore to the first counted Item", () => {
  const run = createRun(generateMap("tutorial"));
  const vein = tileAt(run, run.veins.findIndex(found => found?.ore === "iron-ore"));
  const open = { x: 10, y: 7 };
  const ticked = () => firstRunSteps.map(({ isComplete }) => isComplete(run));

  // An empty Belt does not feed a Processor or skip the Extractor hint.
  const belt = { kind: "belt", dir: "east", recipe: "iron-plate" } as const;
  expect(build(run, open, belt)?.action).toBe("place");
  expect(ticked()).toEqual([false, false, false, false]);
  expect(tutorialStep(run)).toBe("extract");
  expect(demolish(run, open)).toBe(true);
  expect(build(run, vein, { kind: "extractor", dir: "east", recipe: "iron-plate" })?.action).toBe("place");
  expect(ticked()).toEqual([true, false, false, false]);
  expect(tutorialStep(run)).toBe("belt");
  expect(build(run, open, belt)?.action).toBe("place");
  expect(tutorialStep(run)).toBe("process");
  expect(build(run, open, { kind: "processor", dir: "west", recipe: "iron-plate" })?.action).toBe("replace");
  expect(ticked()).toEqual([true, false, true, false]);
  expect(tutorialStep(run)).toBe("feed");
  run.counted = { "iron-plate": 1 };
  expect(tutorialStep(run)).toBe("done");
  expect(tutorialText.done).toBe("");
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

test("first-Run coaching teaches that a Processor goes onto the Belt line", () => {
  expect(tutorialText.process).toContain("click a Belt in the line");
});

test("coaching asks for a feed after an unfed Processor replaces the supplied one", () => {
  const run = createRun({
    width: 6, height: 3, hub: { x: 4, y: 1 }, obstacles: [],
    veins: [{ x: 0, y: 0, ore: "iron-ore", amount: 100 }],
  }, [{ title: "Contract 1", quotas: { "iron-plate": 1 }, seconds: 100 }]);
  const processor = { kind: "processor", dir: "east", recipe: "iron-plate" } as const;
  expect(build(run, { x: 0, y: 0 }, { ...processor, kind: "extractor" })?.action).toBe("place");
  expect(build(run, { x: 1, y: 0 }, processor)?.action).toBe("place");
  for (let tick = 0; tick < extractTicks; tick++) step(run);
  expect(tutorialStep(run)).toBe("deliver");
  expect(demolish(run, { x: 1, y: 0 })).toBe(true);
  expect(build(run, { x: 3, y: 0 }, processor)?.action).toBe("place");
  expect(tutorialStep(run)).toBe("feed");
});
