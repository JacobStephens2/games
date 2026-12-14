import { boardSize, columnOf, rowOf, tileAt } from "./rules";

/** The square board in CSS pixels: 7 tiles across with a strip of shore on every side. */
export interface Layout {
  size: number;
  tile: number;
  shore: number;
}

/** Smallest tile a finger hits comfortably. */
const touchTarget = 44;

export function layoutFor(size: number): Layout {
  // Half a tile of shore each side where there is room. A narrow phone gives up shore before tile size.
  const tile = Math.min(size / boardSize, Math.max(touchTarget, size / (boardSize + 1)));
  return { size, tile, shore: (size - tile * boardSize) / 2 };
}

/** The tile under a point measured from the board's top-left corner, or null on the shore. */
export function tileAtPoint({ tile, shore }: Layout, x: number, y: number) {
  const column = Math.floor((x - shore) / tile);
  const row = Math.floor((y - shore) / tile);
  const inside = column >= 0 && column < boardSize && row >= 0 && row < boardSize;
  return inside ? tileAt(row, column) : null;
}

export function tileCenter({ tile, shore }: Layout, index: number): [x: number, y: number] {
  return [
    shore + (columnOf(index) + 0.5) * tile,
    shore + (rowOf(index) + 0.5) * tile,
  ];
}
