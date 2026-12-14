import { expect, test } from "vitest";
import { layoutFor, tileAtPoint, tileCenter } from "./layout";

test("the board keeps 44px tiles down to a 320px phone and spends the rest on the shore", () => {
  // 382px is a 390px phone less the page padding: 7 tiles of 47.75px and a 23.875px shore each side.
  expect(layoutFor(382)).toEqual({ size: 382, tile: 47.75, shore: 23.875 });
  expect(layoutFor(680)).toEqual({ size: 680, tile: 85, shore: 42.5 });
  // Below 352px the shore gives way first, so the tiles stay 44px.
  expect(layoutFor(312)).toEqual({ size: 312, tile: 44, shore: 2 });
  expect(layoutFor(300).tile).toBeCloseTo(300 / 7);
});

test("a point maps to the tile under it, and to nothing on the shore", () => {
  const layout = layoutFor(680);
  expect(tileCenter(layout, 0)).toEqual([85, 85]);
  expect(tileCenter(layout, 24)).toEqual([340, 340]);
  expect(tileCenter(layout, 48)).toEqual([595, 595]);
  for (const tile of [0, 6, 24, 30, 48]) expect(tileAtPoint(layout, ...tileCenter(layout, tile))).toBe(tile);
  expect(tileAtPoint(layout, 20, 340)).toBeNull();
  expect(tileAtPoint(layout, 340, 660)).toBeNull();
});
