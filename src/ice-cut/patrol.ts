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
  // The Muskie flashes for 24 ticks before a 24-tick burst.
  const cycle = fish.kind === "Muskie" ? tick % 144 : 0;
  const motion = cycle >= 120 ? "dash" : cycle >= 96 ? "warning" : "patrol";
  const step = speed * dt * (motion === "dash" ? 3 : 1);

  // A new snow bank can leave the fish overlapping it. Swim away at normal speed.
  if (x < left || x > right) {
    const nextX = x < left ? Math.min(x + step, left) : Math.max(x - step, right);
    const sweep: [number, number] = [Math.min(x, nextX), Math.max(x, nextX)];
    return { ...fish, motion, x: nextX, direction: x < left ? 1 : -1, sweep };
  }

  // Fold travel back along the lane and include any wall turns in the collision sweep.
  const offset = x - left;
  const phase = direction > 0 ? offset : 2 * width - offset;
  const moved = phase + step;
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

const fits = ([start, end]: [number, number]) => end - start > 2 * radius;

function lane(ice: Point[], y: number) {
  return iceSpans(ice, { x: 0, y }, { x: pondSize, y })
    .map(([a, b]): [number, number] => [a * pondSize, b * pondSize]);
}

export function confine(fish: Predator, ice: Point[]): Predator {
  // A bent Crack can split a lane into several disconnected spans.
  const own = lane(ice, fish.y).find(([a, b]) => a <= fish.x && fish.x <= b);
  if (own && fits(own)) return { ...fish, left: own[0] + radius, right: own[1] - radius };

  // Too narrow to patrol: move to the nearest stretch of the lane with room,
  // or to mid-pond when the whole lane is too narrow.
  let { y } = fish;
  let spans = lane(ice, y).filter(fits);
  if (!spans.length) {
    const heights = ice.map(point => point.y);
    y = (Math.min(...heights) + Math.max(...heights)) / 2;
    const middle = lane(ice, y);
    spans = middle.some(fits) ? middle.filter(fits) : middle;
  }
  let nearest: Predator | undefined;
  for (const span of spans) {
    const inset = fits(span) ? radius : (span[1] - span[0]) / 4;
    const left = span[0] + inset;
    const right = span[1] - inset;
    const x = Math.max(left, Math.min(fish.x, right));
    if (!nearest || Math.abs(x - fish.x) < Math.abs(nearest.x - fish.x)) {
      nearest = { ...fish, x, y, left, right, sweep: [x, x] };
    }
  }
  return nearest ?? fish;
}
