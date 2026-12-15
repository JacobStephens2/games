import { expect, test } from "vitest";
import { hexAtPoint, hexCenter, layoutFor, stepFrom } from "./layout";
import { createRidge } from "./ridge";

const { hexes } = createRidge("gold");
const at = (q: number, r: number) => hexes.find(hex => hex.q === q && hex.r === r)!;

test("the ridge fills its frame's narrower side and keeps 44px hexes on a phone", () => {
  // 11.6 hex radii across: seven flat-topped columns and a margin for the glows.
  const laptop = layoutFor(580, 640);
  expect(laptop.size).toBeCloseTo(50);
  expect(hexCenter(laptop, at(0, 0))).toEqual([290, 320]);
  const [eastX, eastY] = hexCenter(laptop, at(1, 0));
  expect([eastX, eastY]).toEqual([365, expect.closeTo(363.3, 1)]);
  const [campX, campY] = hexCenter(laptop, at(-3, 0));
  expect([campX, campY]).toEqual([65, expect.closeTo(190.1, 1)]);
  // A short frame is fitted by its height: seven hexes of √3 radii and the same margin.
  expect(layoutFor(580, 318.1).size).toBeCloseTo(25);
  // A 390px phone less its padding: neighbouring hexes sit 57px apart.
  expect(layoutFor(382, 420).size * Math.sqrt(3)).toBeGreaterThan(56);
});

test("a point maps to the hex under it, and to nothing off the ridge", () => {
  const layout = layoutFor(580, 640);
  for (const hex of hexes) expect(hexAtPoint(layout, hexes, ...hexCenter(layout, hex))).toBe(hex.id);
  // 40px east of the center is still the center hex. 50px on is its eastern corner, 10px past it a neighbour.
  expect(hexAtPoint(layout, hexes, 330, 320)).toBe(at(0, 0).id);
  expect(hexAtPoint(layout, hexes, 350, 330)).toBe(at(1, 0).id);
  expect(hexAtPoint(layout, hexes, 350, 310)).toBe(at(1, -1).id);
  expect(hexAtPoint(layout, hexes, 6, 320)).toBeNull();
  expect(hexAtPoint(layout, hexes, 65, 60)).toBeNull();
  expect(hexAtPoint(layout, hexes, 290, 636)).toBeNull();
});

test("arrow steps run down a column, zigzag along a row and stop at the ridge's edge", () => {
  const step = (q: number, r: number, key: Parameters<typeof stepFrom>[2]) => {
    const { q: toQ, r: toR } = hexes[stepFrom(hexes, at(q, r).id, key)];
    return [toQ, toR];
  };
  expect(step(0, 0, "ArrowUp")).toEqual([0, -1]);
  expect(step(0, 0, "ArrowDown")).toEqual([0, 1]);
  // East and back again lands on the hex it left, so a row holds its line.
  expect(step(0, 0, "ArrowRight")).toEqual([1, -1]);
  expect(step(1, -1, "ArrowLeft")).toEqual([0, 0]);
  expect(step(0, 0, "ArrowLeft")).toEqual([-1, 0]);
  expect(step(-1, 0, "ArrowRight")).toEqual([0, 0]);
  // The west column's north end has no hex above it and none to its west.
  expect(step(-3, 0, "ArrowUp")).toEqual([-3, 0]);
  expect(step(-3, 0, "ArrowLeft")).toEqual([-3, 0]);
  // Where the preferred diagonal is off the ridge, the other one is taken.
  expect(step(2, -3, "ArrowRight")).toEqual([3, -3]);
});
