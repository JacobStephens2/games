import { expect, test } from "vitest";
import { stepsPerSecond } from "../kit/timestep";
import { bankPath, iceSpans, insideIce, type Point } from "./geometry";
import { confine, hitsCrack, patrol, pondSize, radius, type Predator } from "./patrol";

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
  for (let tick = 0; tick < count; tick++) path.push(patrol(path.at(-1)!, dt, tick, ice));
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
    for (let tick = 0; tick < 240; tick++) path.push(patrol(path.at(-1)!, dt, tick, ice));
    path.slice(1).forEach((step, i) => {
      expect(Math.abs(step.x - path[i].x)).toBeLessThanOrEqual(start.speed * dt + 1e-9);
    });
    expect(path.slice(10).every(step => fitsInIce(step, ice))).toBe(true);
  }
});

test("a vertical patrol sweeps along y and turns at the new snow bank", () => {
  const fish = { ...pike(65, 48), vertical: true, sweep: [48, 48] as [number, number] };
  const moved = patrol(fish, 0.5, 0, []);
  expect(moved).toMatchObject({ x: 65, y: 58, sweep: [48, 58] });
  expect(hitsCrack(moved, { x: 60, y: 52 }, { x: 70, y: 52 })).toBe(true);
  expect(hitsCrack(moved, { x: 48, y: 65 }, { x: 58, y: 65 })).toBe(false);
  const cut = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 65 }, { x: 0, y: 65 }];
  const turned = patrol(confine(moved, cut), 0.5, 0, cut);
  expect(turned.direction).toBe(-1);
  expect(turned.sweep[1]).toBeCloseTo(65 - radius);
});

test("a roaming Pike reflects off a slanted cut and travels the rest of the tick", () => {
  const ice = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 100 }];
  const { path, heading } = bankPath(ice, { x: 44, y: 50 }, 0, 6, radius);
  expect(path).toHaveLength(3);
  expect(path[1].x).toBeCloseTo(50 - radius * Math.SQRT2);
  expect(path[2].y).toBeCloseTo(50 - radius * Math.SQRT2);
  expect(heading).toBeCloseTo(-Math.PI / 2);
});

test("a Pike turns around an inward corner without crossing a cut or jumping", () => {
  const ice = [
    { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 },
    { x: 50, y: 100 }, { x: 50, y: 50 }, { x: 0, y: 50 },
  ];
  const start = { x: 60, y: 40 };
  const { path, heading } = bankPath(ice, start, 3 * Math.PI / 4, 14, radius);
  expect(Math.hypot(path[1].x - 50, path[1].y - 50)).toBeCloseTo(radius);
  expect(heading).toBeCloseTo(-Math.PI / 4);
  let fish: Predator = { ...pike(start.x, start.y), roaming: { heading, phase: 0, path: [], wake: [] } };
  for (let tick = 0; tick < 1200; tick++) {
    const next = patrol(fish, dt, tick, ice);
    expect(insideIce(ice, next)).toBe(true);
    expect(Math.hypot(next.x - fish.x, next.y - fish.y)).toBeLessThanOrEqual(fish.speed * dt + 1e-8);
    fish = next;
  }
});

test("a crack touching only the turning point of a roaming Pike still breaks", () => {
  const ice = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  const turn = bankPath(ice, { x: 97.9, y: 50 }, 0, 0.6, radius);
  const fish = { ...pike(97.9, 50), roaming: { ...turn, phase: 0, wake: [] } };
  expect(hitsCrack(fish, { x: 99.9, y: 40 }, { x: 99.9, y: 60 })).toBe(true);
  expect(hitsCrack(fish, { x: 90, y: 40 }, { x: 90, y: 60 })).toBe(false);
});
