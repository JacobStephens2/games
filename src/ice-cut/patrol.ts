import { bankPath, iceSpans, segmentsWithin, type Point } from "./geometry";

export const radius = 1.8;
export const pondSize = 100;

export interface Predator extends Point {
  kind: "Pike" | "Muskie";
  motion: "patrol" | "warning" | "dash";
  roaming?: { heading: number; phase: number; path: Point[]; wake: Point[] };
  // Bounds and sweep are measured along the swimming axis.
  vertical?: boolean;
  left: number;
  right: number;
  speed: number;
  direction: number;
  sweep: [number, number];
}

// Work in lane coordinates so both directions use the same wall turns and polygon clipping.
function swap<T extends Point>(point: T): T {
  return { ...point, x: point.y, y: point.x };
}

export function patrol(predator: Predator, dt: number, tick: number, ice: Point[]): Predator {
  if (predator.roaming) {
    // Curve gradually over distance so Cold Snap slows the turns along with the fish.
    const { heading, phase, wake } = predator.roaming;
    const distance = predator.speed * dt;
    const nextPhase = phase + distance / 11;
    const bend = 0.28 * (Math.sin(nextPhase) - Math.sin(phase));
    const next = bankPath(ice, predator, heading + bend, distance, radius);
    const last = wake.at(-1);
    const tail = last && Math.hypot(last.x - predator.x, last.y - predator.y) < 0.8
      ? wake : [...wake.slice(-9), next.path[0]];
    return { ...predator, ...next.path.at(-1)!, roaming: { ...next, phase: nextPhase, wake: tail } };
  }
  return predator.vertical ? swap(swim(swap(predator), dt, tick)) : swim(predator, dt, tick);
}

function swim(predator: Predator, dt: number, tick: number): Predator {
  const { x, left, right, speed, direction } = predator;
  const width = right - left;
  if (width <= 0) return { ...predator, sweep: [x, x] };
  // The Muskie flashes for 24 ticks before a 24-tick burst.
  const cycle = predator.kind === "Muskie" ? tick % 144 : 0;
  const motion = cycle >= 120 ? "dash" : cycle >= 96 ? "warning" : "patrol";
  const step = speed * dt * (motion === "dash" ? 3 : 1);

  // A new snow bank can leave the predator overlapping it. Swim away at normal speed.
  if (x < left || x > right) {
    const nextX = x < left ? Math.min(x + step, left) : Math.max(x - step, right);
    const sweep: [number, number] = [Math.min(x, nextX), Math.max(x, nextX)];
    return { ...predator, motion, x: nextX, direction: x < left ? 1 : -1, sweep };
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
  return { ...predator, motion, x: nextX, direction: endOffset < width ? 1 : -1, sweep: [min, max] };
}

export function hitsCrack({ sweep: [left, right], x, y, vertical, roaming }: Predator, from: Point, to: Point) {
  if (roaming) {
    const { path } = roaming;
    return path.some((point, i) => i > 0 && segmentsWithin(from, to, path[i - 1], point, radius));
  }
  if (vertical) return segmentsWithin(from, to, { x, y: left }, { x, y: right }, radius);
  return segmentsWithin(from, to, { x: left, y }, { x: right, y }, radius);
}

const fits = ([start, end]: [number, number]) => end - start > 2 * radius;

function lane(ice: Point[], y: number) {
  return iceSpans(ice, { x: 0, y }, { x: pondSize, y })
    .map(([a, b]): [number, number] => [a * pondSize, b * pondSize]);
}

export function confine(predator: Predator, ice: Point[]): Predator {
  // A successful cut was already tested against the entire body. Its new banks apply next tick.
  if (predator.roaming) return predator;
  return predator.vertical ? swap(confineLane(swap(predator), ice.map(swap))) : confineLane(predator, ice);
}

function confineLane(predator: Predator, ice: Point[]): Predator {
  // A bent Crack can split a lane into several disconnected spans.
  const own = lane(ice, predator.y).find(([a, b]) => a <= predator.x && predator.x <= b);
  if (own && fits(own)) return { ...predator, left: own[0] + radius, right: own[1] - radius };

  // Too narrow to patrol: move to the nearest stretch of the lane with room,
  // or to mid-pond when the whole lane is too narrow.
  let { y } = predator;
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
    const x = Math.max(left, Math.min(predator.x, right));
    if (!nearest || Math.abs(x - predator.x) < Math.abs(nearest.x - predator.x)) {
      nearest = { ...predator, x, y, left, right, sweep: [x, x] };
    }
  }
  return nearest ?? predator;
}
