import { expect, test } from "vitest";
import { wheelGestures } from "./controls";

test("a trackpad burst of wheel events is one weapon swap", () => {
  const startsGesture = wheelGestures();
  const burst = [0, 16, 33, 50, 66, 83].map(startsGesture);
  expect(burst).toEqual([true, false, false, false, false, false]);
});

test("a pause between scrolls starts a new swap", () => {
  const startsGesture = wheelGestures();
  expect([0, 120, 250, 520].map(startsGesture)).toEqual([true, false, false, true]);
});
