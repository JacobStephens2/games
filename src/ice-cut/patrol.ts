import { iceSpans, segmentsWithin, type Point } from "./geometry";

export const radius = 1.8;
export const pondSize = 100;

export interface Predator extends Point {
  kind: "Pike" | "Muskie";
  motion: "patrol" | "warning" | "dash";
  left: number;
  right: number;
  speed: number;
  direction: number;
  sweep: [number, number];
}

export function patrol(fish: Predator, dt: number, tick: number): Predator {
  const { x, left, right, speed, direction } = fish;
  const width = right - left;
  if (width <= 0) return { ...fish, sweep: [x, x] };

  // Fold travel back along the lane and include any wall turns in the collision sweep.
  const offset = x - left;
  const phase = direction > 0 ? offset : 2 * width - offset;
  // The Muskie flashes for 24 ticks before a 24-tick burst.
  const cycle = fish.kind === "Muskie" ? tick % 144 : 0;
  const motion = cycle >= 120 ? "dash" : cycle >= 96 ? "warning" : "patrol";
  const moved = phase + speed * dt * (motion === "dash" ? 3 : 1);
  const endLeg = Math.floor(moved / width);
  const turns = endLeg - Math.floor(phase / width);
  const endOffset = moved % (2 * width);
  const nextX = left + Math.min(endOffset, 2 * width - endOffset);
  const min = turns >= 2 || (turns === 1 && endLeg % 2 === 0) ? left : Math.min(x, nextX);
  const max = turns >= 2 || (turns === 1 && endLeg % 2 === 1) ? right : Math.max(x, nextX);
  return { ...fish, motion, x: nextX, direction: endOffset < width ? 1 : -1, sweep: [min, max] };
}

export function hitsCrack({ sweep: [left, right], y }: Predator, from: Point, to: Point) {
  return segmentsWithin(from, to, { x: left, y }, { x: right, y }, radius);
}

export function confine(fish: Predator, ice: Point[]): Predator {
  // A bent Crack can split a lane into several disconnected spans.
  const spans = iceSpans(ice, { x: 0, y: fish.y }, { x: pondSize, y: fish.y });
  const span = spans.find(([a, b]) => a * pondSize <= fish.x && fish.x <= b * pondSize);
  if (!span) return fish;
  const left = span[0] * pondSize + radius;
  const right = span[1] * pondSize - radius;
  return { ...fish, left, right };
}
