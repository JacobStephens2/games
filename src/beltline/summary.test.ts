import { expect, test } from "vitest";
import { stepsPerSecond } from "../kit/timestep";
import { type Contract, createRun, type Run } from "./sim";
import { formatClock, summarize } from "./summary";

const threeContracts: Contract[] = [
  { title: "Contract 1", quotas: { "iron-plate": 2 }, seconds: 60 },
  { title: "Contract 2", quotas: { "copper-wire": 2 }, seconds: 60 },
  { title: "Contract 3", quotas: { "power-core": 1 }, seconds: 60 },
];

/** A Run that ended this way, with `oreLeft` of the 200 ore its one vein was laid with still in the ground. */
function ended(status: Run["status"], contractIndex: number, seconds: number, oreLeft: number) {
  const veins = [{ x: 0, y: 0, ore: "iron-ore" as const, amount: 200 }];
  const run = createRun({ width: 6, height: 4, hub: { x: 2, y: 1 }, veins, obstacles: [] }, threeContracts);
  run.veins[0]!.amount = oreLeft;
  return Object.assign(run, { status, contractIndex, tick: seconds * stepsPerSecond });
}

test("the clock reads whole minutes and seconds", () => {
  expect([0, 9, 60, 342, 600].map(formatClock)).toEqual(["0:00", "0:09", "1:00", "5:42", "10:00"]);
  expect(formatClock(59.98)).toBe("0:59");
});

test("a Victory is summed up by its time and the ore still in the veins", () => {
  expect(summarize(ended("victory", 2, 342, 162))).toEqual({
    headline: "Victory",
    detail: "All 3 Contracts cleared in 5:42 with 81% of the ore still in the veins.",
    metrics: ["Victory: 3/3 Contracts", "Time: 5:42", "Ore left: 81%"],
  });
});

test("a timeout names the Contract that fell due", () => {
  expect(summarize(ended("timeout", 1, 361.5, 180))).toEqual({
    headline: "Out of time",
    detail: "Contract 2 fell due. 1 of 3 Contracts cleared in 6:01 with 90% of the ore still in the veins.",
    metrics: ["Out of time: 1/3 Contracts", "Time: 6:01", "Ore left: 90%"],
  });
});

test("an exhausted Run says the ore left cannot cover the Contracts", () => {
  expect(summarize(ended("exhausted", 0, 45, 7))).toEqual({
    headline: "Out of ore",
    detail: "The ore left cannot cover the Contracts. 0 of 3 Contracts cleared in 0:45 with 4% of the ore still in the veins.",
    metrics: ["Out of ore: 0/3 Contracts", "Time: 0:45", "Ore left: 4%"],
  });
});

test("a Run still under way has no summary", () => {
  expect(() => summarize(ended("running", 0, 10, 200))).toThrow("The Run has not ended");
});
