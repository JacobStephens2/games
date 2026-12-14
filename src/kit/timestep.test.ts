import { expect, test } from "vitest";
import { createStepper } from "./timestep";

test.each([60, 120, 144])("advances a Run by 60 fixed steps in one second at %i Hz", (hz) => {
  const steps: number[] = [];
  const advance = createStepper(dt => steps.push(dt));
  for (let i = 0; i < hz; i++) advance(1 / hz);
  expect(steps).toEqual(Array(60).fill(1 / 60));
});

test("clamps a long frame to 250 ms and carries only the fractional step forward", () => {
  let ticks = 0;
  const advance = createStepper(() => ticks++);
  advance(1 / 120);
  expect(ticks).toBe(0);
  advance(10);
  expect(ticks).toBe(15);
  advance(1 / 120);
  expect(ticks).toBe(16);
});

test("a speed-up multiplies after the frame clamp, so slow frames keep it", () => {
  let ticks = 0;
  const advance = createStepper(() => ticks++);
  advance(0.2, 2);
  expect(ticks).toBe(24);
  advance(10, 2);
  expect(ticks).toBe(24 + 30);
});
