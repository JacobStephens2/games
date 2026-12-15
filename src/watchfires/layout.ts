import type { Hex } from "./ridge";

/** The ridge in CSS pixels: flat-topped hexes in seven columns, west to east. */
export interface Layout {
  width: number;
  height: number;
  /** A hex's center-to-corner radius. Neighbouring centers sit √3 radii apart. */
  size: number;
}

const root3 = Math.sqrt(3);
/** Room around the ridge for a fire's glow, in hex radii. */
const margin = 0.3;
const radiiAcross = 11 + 2 * margin;
const radiiDown = 7 * root3 + 2 * margin;
/** The frame shape the ridge fills exactly. */
export const aspectRatio = radiiAcross / radiiDown;

export function layoutFor(width: number, height: number): Layout {
  return { width, height, size: Math.min(width / radiiAcross, height / radiiDown) };
}

type Coordinates = Pick<Hex, "q" | "r">;

export function hexCenter({ width, height, size }: Layout, { q, r }: Coordinates): [x: number, y: number] {
  return [width / 2 + 1.5 * size * q, height / 2 + root3 * size * (r + q / 2)];
}

/** The hex under a point measured from the frame's top-left corner, or null off the ridge. */
export function hexAtPoint({ width, height, size }: Layout, hexes: readonly Hex[], x: number, y: number) {
  const q = (x - width / 2) / (1.5 * size);
  const r = (y - height / 2) / (root3 * size) - q / 2;
  // Round in cube coordinates, then give the largest rounding error back to its axis.
  let [nearQ, nearR, nearS] = [Math.round(q), Math.round(r), Math.round(-q - r)];
  const [offQ, offR, offS] = [Math.abs(nearQ - q), Math.abs(nearR - r), Math.abs(nearS + q + r)];
  if (offQ > offR && offQ > offS) nearQ = -nearR - nearS;
  else if (offR > offS) nearR = -nearQ - nearS;
  return hexes.find(hex => hex.q === nearQ && hex.r === nearR)?.id ?? null;
}

const arrowSteps = {
  ArrowUp: () => [[0, -1]],
  ArrowDown: () => [[0, 1]],
  // A flat-topped row zigzags: an even column steps up to its neighbour and an odd one steps down.
  ArrowLeft: (q: number) => q % 2 ? [[-1, 1], [-1, 0]] : [[-1, 0], [-1, 1]],
  ArrowRight: (q: number) => q % 2 ? [[1, 0], [1, -1]] : [[1, -1], [1, 0]],
} satisfies Record<string, (q: number) => number[][]>;
export type ArrowKey = keyof typeof arrowSteps;
export const isArrowKey = (key: string): key is ArrowKey => Object.hasOwn(arrowSteps, key);

/** The hex an arrow key moves the cursor to: the neighbour that way, or the same hex at the ridge's edge. */
export function stepFrom(hexes: readonly Hex[], from: number, key: ArrowKey) {
  const { q, r } = hexes[from];
  for (const [dq, dr] of arrowSteps[key](q)) {
    const next = hexes.find(hex => hex.q === q + dq && hex.r === r + dr);
    if (next) return next.id;
  }
  return from;
}
