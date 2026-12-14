import { expect, test } from "vitest";
import { stepsPerSecond } from "../kit/timestep";
import { iceSpans, type Point } from "./geometry";
import { confine, patrol, pondSize, radius, type Predator } from "./patrol";

const dt = 1 / stepsPerSecond;

function pike(x: number, y: number, direction = 1): Predator {
  return {
    kind: "Pike", motion: "patrol", x, y, left: radius, right: pondSize - radius,
    speed: 20, direction, sweep: [x, x],
  };
}

// The Pike's whole body sits in one stretch of open ice on its lane.
function fitsInIce(predator: Predator, ice: Point[]) {
  const spans = iceSpans(ice, { x: 0, y: predator.y }, { x: pondSize, y: predator.y });
  return spans.some(([a, b]) => a * pondSize <= predator.x - radius && predator.x + radius <= b * pondSize);
}

function swim(predator: Predator, ice: Point[], count: number) {
  const path = [predator];
  for (let tick = 0; tick < count; tick++) path.push(patrol(path.at(-1)!, dt, tick));
  for (const step of path.slice(1)) expect(fitsInIce(step, ice)).toBe(true);
  return path;
}

test("a Pike left in a 2-unit sliver moves to wider open ice on its lane", () => {
  // A U-shaped Pond: at y = 70 the lane holds a 2-unit sliver and a 40-unit stretch.
  const ice = [
    { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 60, y: 100 },
    { x: 60, y: 50 }, { x: 2, y: 50 }, { x: 2, y: 100 }, { x: 0, y: 100 },
  ];
  const moved = confine(pike(1, 70), ice);
  expect(moved).toMatchObject({ x: 60 + radius, y: 70, left: 60 + radius, right: 100 - radius });
  swim(moved, ice, 240);
});

test("a Pike whose lane has no room left moves to mid-pond", () => {
  // An L-shaped Pond: below y = 60 only a 2-unit sliver remains.
  const ice = [
    { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 60 }, { x: 2, y: 60 },
    { x: 2, y: 100 }, { x: 0, y: 100 },
  ];
  const moved = confine(pike(1, 80), ice);
  expect(moved).toMatchObject({ x: radius, y: 50, left: radius, right: 100 - radius });
  swim(moved, ice, 240);
});

test("a Pike beside a new snow bank swims clear without jumping", () => {
  const ice = [{ x: 49, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 49, y: 100 }];
  for (const direction of [1, -1]) {
    const start = pike(50, 40, direction);
    const confined = confine(start, ice);
    expect(confined.x).toBe(start.x);
    const path = [confined];
    for (let tick = 0; tick < 240; tick++) path.push(patrol(path.at(-1)!, dt, tick));
    path.slice(1).forEach((step, i) => {
      expect(Math.abs(step.x - path[i].x)).toBeLessThanOrEqual(start.speed * dt + 1e-9);
    });
    expect(path.slice(10).every(step => fitsInIce(step, ice))).toBe(true);
  }
});
