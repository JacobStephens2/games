import { expect, test } from "vitest";
import { type Camera, fitGrid } from "./render";
import { createRun, generateMap } from "./sim";

test("fitGrid keeps zoom inside the wheel zoom bounds", () => {
  const run = createRun(generateMap("first snow"));
  const camera: Camera = { x: 0, y: 0, zoom: 1 };
  const margin = { horizontal: 160, vertical: 80 };
  fitGrid(camera, run, 3840, 2160, margin);
  expect(camera.zoom).toBeLessThanOrEqual(3);
  fitGrid(camera, run, 320, 240, margin);
  expect(camera.zoom).toBeGreaterThanOrEqual(0.4);
});
