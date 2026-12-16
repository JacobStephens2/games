import { isRemix } from "../kit/remix";
import { createRandom } from "../kit/seed";
import {
  along, crossesCrack, iceArea, iceSpans, insideIce, remainingIceAfterCut, samePoint, type Point,
} from "./geometry";
import { confine, hitsCrack, patrol, pondSize, radius, type Predator } from "./patrol";

const ponds = [
  { lanes: [32, 58], speed: 17, value: 100 },
  { lanes: [24, 48, 72], speed: 25, value: 150 },
  { lanes: [17, 36, 55, 74], speed: 33, value: 200 },
];
export const pondCount = ponds.length;
export const clearGoal = 80;
export const predatorBonus = 100;
export const perks = ["Golden Lure", "Safe Anchor", "Cold Snap"] as const;
export type Perk = typeof perks[number];
type Drag = ({ type: "start" | "move" | "release" } & Point) | { type: "cancel" };
export type Input = Drag | { type: "choose"; perk: Perk };

export interface Run {
  seed: string;
  phase: "playing" | "draft" | "victory" | "defeat";
  pondNumber: number;
  tick: number;
  pondsCleared: number;
  perks: Perk[];
  anchors: number;
  ice: Point[];
  fish: Point[];
  fishValue: number;
  predators: Predator[];
  lives: number;
  hitstop: number;
  crack: { cursor: Point; points: Point[] } | null;
  notice: "ready" | "start-on-snow" | "drawing" | "canceled" | "captured" | "broken" | "saved";
  score: number;
  cleared: number;
  biggestSlice: number;
  fishCaught: number;
  pikeTrapped: number;
  muskieTrapped: number;
}

function roam(pike: Predator, seed: string, pond: number, index: number): Predator {
  // Use a separate stream so the existing deals and Muskie timing stay the same.
  const random = createRandom(JSON.stringify([seed, "Pike", pond, index]));
  const angle = random.range(0.48, 0.99) * (random.nextFloat() < 0.5 ? -1 : 1);
  const heading = (pike.direction < 0 ? Math.PI : 0) + angle;
  const phase = random.range(0, 2 * Math.PI);
  const point = { x: pike.x, y: pike.y };
  return { ...pike, roaming: { heading, phase, path: [point, point], wake: [] } };
}

function dealPond(seed: string, pondNumber: number, perks: Perk[]) {
  const { lanes, speed, value } = ponds[pondNumber - 1];
  const count = (name: Perk) => perks.filter(perk => perk === name).length;
  const pace = 0.8 ** count("Cold Snap");
  const fishValue = value * 2 ** count("Golden Lure");
  const random = createRandom(pondNumber === 1 ? seed : JSON.stringify([seed, pondNumber]));
  const ice = [
    { x: 0, y: 0 }, { x: pondSize, y: 0 },
    { x: pondSize, y: pondSize }, { x: 0, y: pondSize },
  ];
  const fish = Array.from({ length: 7 }, () => ({
    x: random.range(8, 92), y: random.range(8, 92),
  }));
  const predators = lanes.map((lane, index): Predator => {
    const along = random.range(12, 88);
    const across = lane + random.range(0, 12);
    const vertical = isRemix(seed) && pondNumber > 1 && index % 2 === 1;
    const predator: Predator = {
      kind: pondNumber > 1 && index === lanes.length - 1 ? "Muskie" : "Pike",
      motion: "patrol",
      x: vertical ? across : along, y: vertical ? along : across,
      vertical, left: radius, right: pondSize - radius,
      speed: random.range(speed, speed + 7) * pace, direction: random.nextInt(0, 1) ? 1 : -1, sweep: [along, along],
    };
    const roams = pondNumber > 1 && predator.kind === "Pike" && (isRemix(seed) || index > 0);
    return roams ? roam(predator, seed, pondNumber, index) : predator;
  });
  const anchors = count("Safe Anchor");
  return { ice, fish, fishValue, predators, pondNumber, tick: 0, cleared: 0, perks, anchors };
}

export function createRun(seed: string): Run {
  return {
    seed, ...dealPond(seed, 1, []), crack: null, notice: "ready", phase: "playing",
    lives: isRemix(seed) ? 2 : 3, hitstop: 0, pondsCleared: 0,
    score: 0, biggestSlice: 0, fishCaught: 0, pikeTrapped: 0, muskieTrapped: 0,
  };
}

function breakCrack(run: Run): Run {
  if (run.anchors) return { ...run, anchors: run.anchors - 1, crack: null, notice: "saved", hitstop: 11 };
  const lives = run.lives - 1;
  return { ...run, lives, phase: lives ? "playing" : "defeat", crack: null, notice: "broken", hitstop: 11 };
}

function cancel(run: Run): Run {
  return { ...run, crack: null, notice: run.crack?.points.length ? "canceled" : "ready" };
}

function capture(run: Run, points: Point[]): Run {
  const ice = remainingIceAfterCut(run.ice, points);
  if (!ice) return cancel(run);
  // Round away floating-point noise before comparing a cut with the clear goal.
  const cleared = Number(((1 - iceArea(ice) / pondSize ** 2) * 100).toFixed(8));
  const chunk = Number((cleared - run.cleared).toFixed(8));
  const fish = run.fish.filter(point => insideIce(ice, point));
  const caught = run.fish.length - fish.length;
  const predators: Predator[] = [];
  let { pikeTrapped, muskieTrapped } = run;
  for (const predator of run.predators) {
    if (insideIce(ice, predator)) {
      // Keep the first drag safe for as long as it takes to learn. The lower Pike then leaves its lane.
      const leavesLane = run.pondNumber === 1 && !run.cleared && predator === run.predators[1];
      predators.push(leavesLane ? roam(predator, run.seed, 1, 1) : confine(predator, ice));
    } else if (predator.kind === "Pike") pikeTrapped++;
    else muskieTrapped++;
  }
  const finished = cleared >= clearGoal;
  return {
    ...run, ice, cleared, fish, predators, crack: null, notice: "captured",
    lives: isRemix(run.seed) && caught >= 2 ? Math.min(3, run.lives + 1) : run.lives,
    phase: !finished ? "playing" : run.pondNumber === pondCount ? "victory" : "draft",
    pondsCleared: finished ? run.pondNumber : run.pondsCleared,
    score: run.score + Math.round(caught * run.fishValue * chunk / 100) + (run.predators.length - predators.length) * predatorBonus,
    pikeTrapped, muskieTrapped,
    biggestSlice: Math.max(run.biggestSlice, chunk),
    fishCaught: run.fishCaught + caught,
  };
}

function cut(run: Run, input: Drag): Run {
  const { crack, ice } = run;
  if (input.type === "cancel") return crack ? cancel(run) : run;
  const cursor = { x: input.x, y: input.y };
  if (input.type === "start") {
    if (insideIce(ice, cursor)) return { ...run, notice: "start-on-snow" };
    return { ...run, crack: { cursor, points: [] }, notice: "ready" };
  }
  if (!crack) return run;
  const [span] = iceSpans(ice, crack.cursor, cursor);
  if (!span || samePoint(crack.cursor, cursor)) {
    if (input.type === "release") return cancel(run);
    return { ...run, crack: { ...crack, cursor } };
  }
  const [entry, exit] = span;
  const points = crack.points.length ? crack.points : [along(crack.cursor, cursor, entry)];
  const tip = along(crack.cursor, cursor, exit);
  if (crossesCrack(points, tip)) return cancel(run);
  if (run.predators.some(predator => hitsCrack(predator, points.at(-1)!, tip))) return breakCrack(run);
  const path = [...points, tip];
  if (exit < 1 || !insideIce(ice, cursor)) return capture(run, path);
  if (input.type === "release") return cancel(run);
  return { ...run, crack: { cursor, points: path }, notice: "drawing" };
}

export function advanceRun(run: Run, dt: number, inputs: readonly Input[] = []): Run {
  if (run.hitstop) return { ...run, hitstop: run.hitstop - 1 };
  if (run.phase === "draft") {
    const choice = inputs.find(input => input.type === "choose");
    if (!choice) return run;
    return {
      ...run, ...dealPond(run.seed, run.pondNumber + 1, [...run.perks, choice.perk]),
      notice: "ready", phase: "playing",
    };
  }
  if (run.phase !== "playing") return run;
  const predators = run.predators.map(predator => patrol(predator, dt, run.tick, run.ice));
  let next = { ...run, predators, tick: run.tick + 1 };
  const points = run.crack?.points ?? [];
  if (predators.some(predator => points.some((point, i) => i > 0 && hitsCrack(predator, points[i - 1], point)))) {
    return breakCrack(next);
  }
  for (const input of inputs) {
    if (input.type === "choose") continue;
    next = cut(next, input);
    if (next.hitstop || next.phase !== "playing") break;
  }
  return next;
}
