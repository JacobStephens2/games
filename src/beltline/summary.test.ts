import { expect, test } from "vitest";
import { stepsPerSecond } from "../kit/timestep";
import { type Contract, createRun, place, type Run, step } from "./sim";
import { formatClock, summarize } from "./summary";

// Iron Ore down row 1, Copper Ore down a shorter row 2 and Coal straight into the top of a Hub at (8, 1).
// Iron lands at ticks 165, 225, 285…, Copper at 150, 210, 270… and Coal at 60, 120, 180…
function oreLines(contracts: Contract[], amount: number) {
  const run = createRun({
    width: 10, height: 4, hub: { x: 8, y: 1 }, obstacles: [],
    veins: [
      { x: 0, y: 1, ore: "iron-ore", amount },
      { x: 1, y: 2, ore: "copper-ore", amount },
      { x: 9, y: 0, ore: "coal", amount },
    ],
  }, contracts);
  place(run, "extractor", { x: 0, y: 1 }, "east");
  for (let x = 1; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  place(run, "extractor", { x: 1, y: 2 }, "east");
  for (let x = 2; x < 8; x++) place(run, "belt", { x, y: 2 }, "east");
  place(run, "extractor", { x: 9, y: 0 }, "south");
  return run;
}

function finish(run: Run) {
  for (let i = 0; i < 60 * stepsPerSecond && run.status === "running"; i++) step(run);
  return run;
}

test("the clock reads whole minutes and seconds", () => {
  expect([0, 9, 60, 342, 600].map(formatClock)).toEqual(["0:00", "0:09", "1:00", "5:42", "10:00"]);
  expect(formatClock(59.98)).toBe("0:59");
});

test("a Victory is summed up by its time and the ore still in the veins", () => {
  // The third Contract clears at tick 465, by when each Extractor has mined 7 of its 10 ore.
  const run = finish(oreLines([
    { title: "Contract 1", quotas: { "iron-ore": 3 }, seconds: 20 },
    { title: "Contract 2", quotas: { "copper-ore": 2, coal: 2 }, seconds: 20 },
    { title: "Contract 3", quotas: { "iron-ore": 2 }, seconds: 20 },
  ], 10));
  expect(summarize(run)).toEqual({
    headline: "Victory",
    detail: "All 3 Contracts cleared in 0:07 with 30% of the ore still in the veins.",
    metrics: ["Victory: 3/3 Contracts", "Time: 0:07", "Ore left: 30%"],
  });
});

test("a timeout names the Contract that fell due", () => {
  // Contract 1 clears at tick 285 and Contract 2 falls due 5 s later, with 27 of the 150 ore mined.
  const run = finish(oreLines([
    { title: "Contract 1", quotas: { "iron-ore": 3 }, seconds: 5 },
    { title: "Contract 2", quotas: { "power-core": 1 }, seconds: 5 },
  ], 50));
  expect(summarize(run)).toEqual({
    headline: "Out of time",
    detail: "Contract 2 fell due. 1 of 2 Contracts cleared in 0:09 with 82% of the ore still in the veins.",
    metrics: ["Out of time: 1/2 Contracts", "Time: 0:09", "Ore left: 82%"],
  });
});

test("an exhausted Run says the ore left cannot cover the Contracts", () => {
  // 24 Iron Ore for 24 Iron Plates, and the first ore goes into the Hub raw at tick 165 with 2 mined.
  const run = createRun({
    width: 10, height: 4, hub: { x: 8, y: 1 }, obstacles: [], veins: [{ x: 0, y: 1, ore: "iron-ore", amount: 24 }],
  }, [{ title: "Contract 1", quotas: { "iron-plate": 24 }, seconds: 600 }]);
  place(run, "extractor", { x: 0, y: 1 }, "east");
  for (let x = 1; x < 8; x++) place(run, "belt", { x, y: 1 }, "east");
  expect(summarize(finish(run))).toEqual({
    headline: "Out of ore",
    detail: "The ore left cannot cover the Contracts. 0 of 1 Contracts cleared in 0:02 with 92% of the ore still in the veins.",
    metrics: ["Out of ore: 0/1 Contracts", "Time: 0:02", "Ore left: 92%"],
  });
});
