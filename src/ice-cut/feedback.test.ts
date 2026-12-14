import { expect, test } from "vitest";
import { stepsPerSecond } from "../kit/timestep";
import { captureFeedback } from "./feedback";
import { advanceRun, createRun, type Run } from "./simulation";

const dt = 1 / stepsPerSecond;

function across(run: Run, y: number) {
  return advanceRun(run, dt, [{ type: "start", x: -5, y }, { type: "release", x: 105, y }]);
}

test("a Chunk of Golden Fish shows a +N reward tag and nothing else", () => {
  const before = createRun("first snow");
  const after = advanceRun(before, dt, [
    { type: "start", x: -5, y: 22 }, { type: "move", x: 0, y: 22 },
    { type: "move", x: 50, y: 12 }, { type: "release", x: 100, y: 22 },
  ]);
  expect(captureFeedback(before, after)).toEqual({
    rewards: [{ text: "4 Golden Fish × 17%  +68", predator: false }],
    splashes: [],
    shatter: null,
  });
});

test("a trapped Pike gets its own +100 tag and a splash where it was caught", () => {
  const before = createRun("first snow");
  const after = advanceRun(before, dt, [
    { type: "start", x: 0, y: 80 }, { type: "move", x: 2, y: 60 },
    { type: "release", x: 100, y: 60 },
  ]);
  const feedback = captureFeedback(before, after)!;
  expect(feedback.rewards).toEqual([
    { text: "3 Golden Fish × 39.8%  +119", predator: false },
    { text: "1 Pike trapped  +100", predator: true },
  ]);
  expect(feedback.splashes).toEqual([{ x: before.predators[1].x, y: before.predators[1].y }]);
  expect(feedback.shatter).toBeNull();
});

test("the cut that clears a Pond shatters the ice that was left", () => {
  const before = [20, 40, 60].reduce(across, createRun("first snow"));
  const after = across(before, 80);
  expect(after.phase).toBe("draft");
  expect(captureFeedback(before, after)!.shatter).toEqual(before.ice);
});

test("steps without a capture give no feedback", () => {
  const run = createRun("first snow");
  expect(captureFeedback(run, advanceRun(run, dt))).toBeNull();
  const draft = [20, 40, 60, 80].reduce(across, run);
  const next = advanceRun(draft, dt, [{ type: "choose", perk: "Cold Snap" }]);
  expect(captureFeedback(draft, next)).toBeNull();
});
