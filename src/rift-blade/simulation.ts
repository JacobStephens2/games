import { createRandom } from "../kit/seed";

export const width = 720;
export const height = 480;
export const pillarRadius = 32;

const dt = 1 / 60;
const bladeRadius = 10;
const fighterRadius = 16;

export type Point = { x: number; y: number };
export type Input = { move?: Point; aim?: Point; blade?: boolean; dash?: boolean };
type Shot = Point & { direction: Point; parried: boolean };
type Rival = Point & {
  id: number;
  fireIn: number;
  target: Point | null;
};
export type BladePhase = "out" | "return" | "stuck";
type Blade = Point & {
  phase: BladePhase;
  direction: Point;
  bounced: boolean;
};

export interface Run {
  player: Point;
  aim: Point;
  dashDirection: Point;
  cooldown: number;
  pillars: Point[];
  rivals: Rival[];
  shots: Shot[];
  blade: Blade | null;
  outcome: "victory" | "defeat" | null;
}

export function startRun(seed: string): Run {
  const random = createRandom(seed);
  const pillars = [132, 348].flatMap(y => [200, 520].map(x => ({
    x: x + random.nextInt(-32, 32),
    y: y + random.nextInt(-26, 26),
  })));
  return {
    pillars,
    player: { x: width / 2, y: 405 },
    aim: { x: 0, y: -1 },
    dashDirection: { x: 0, y: -1 },
    cooldown: 0,
    blade: null,
    shots: [],
    outcome: null,
    rivals: [
      { x: width / 2, y: 72 },
      { x: 76, y: random.nextInt(155, 225) },
      { x: width - 76, y: random.nextInt(155, 225) },
    ].map((spawn, id) => ({ ...spawn, id, fireIn: 120 + 48 * id, target: null })),
  };
}

export function unit({ x, y }: Point): Point {
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}

function move(p: Point, direction: Point, distance: number) {
  return { x: p.x + direction.x * distance, y: p.y + direction.y * distance };
}

function offset(from: Point, to: Point) {
  return { x: to.x - from.x, y: to.y - from.y };
}

function wallDistance(start: number, component: number, size: number) {
  if (component === 0) return Infinity;
  const edge = component > 0 ? size - bladeRadius : bladeRadius;
  return (edge - start) / component;
}

function traceBlade(from: Point, direction: Point, speed: number, pillars: Point[]) {
  const horizontal = wallDistance(from.x, direction.x, width);
  const vertical = wallDistance(from.y, direction.y, height);
  let distance = speed * dt;
  let normal: Point | undefined;
  if (Math.min(horizontal, vertical) <= distance) {
    distance = Math.min(horizontal, vertical);
    normal = horizontal === vertical ? direction :
      horizontal < vertical ? { x: 1, y: 0 } : { x: 0, y: 1 };
  }
  // Project each pillar center onto the ray. The near end of the chord
  // through the expanded pillar is where the blade's leading edge touches.
  for (const pillar of pillars) {
    const { x, y } = offset(from, pillar);
    const along = x * direction.x + y * direction.y;
    const across = x * direction.y - y * direction.x;
    const halfChordSquared = (pillarRadius + bladeRadius) ** 2 - across ** 2;
    if (along <= 0 || halfChordSquared < 0) continue;
    const entry = along - Math.sqrt(halfChordSquared);
    if (entry > distance) continue;
    distance = Math.max(0, entry);
    normal = unit(offset(pillar, move(from, direction, distance)));
  }
  return { to: move(from, direction, distance), normal };
}

type Path = { from: Point; to: Point };
type Flight = { blade: Blade | null; strike?: Path };

function fly({ player, aim, blade, pillars }: Run, action = false): Flight {
  if (!blade) {
    if (!action) return { blade: null };
    blade = { ...player, phase: "out", direction: aim, bounced: false };
  } else if (action || blade.phase === "return") {
    const delta = offset(blade, player);
    const distance = 1080 * dt;
    if (Math.hypot(delta.x, delta.y) <= distance) {
      return { blade: null, strike: { from: blade, to: player } };
    }
    const direction = unit(delta);
    // Cover lodges a returning blade until it is recalled from a clear line.
    const { to, normal } = traceBlade(blade, direction, 1080, pillars);
    const phase = normal ? "stuck" : "return";
    return { blade: { ...blade, ...to, phase, direction }, strike: { from: blade, to } };
  }
  if (blade.phase === "stuck") return { blade };
  const direction = blade.bounced ? blade.direction : unit({
    x: blade.direction.x + aim.x * dt,
    y: blade.direction.y + aim.y * dt,
  });
  const { to, normal } = traceBlade(blade, direction, 720, pillars);
  const strike = { from: blade, to };
  if (!normal) return { blade: { ...blade, ...to, direction }, strike };
  const { x, y } = direction;
  const projection = 2 * (x * normal.x + y * normal.y);
  const bank: Blade = {
    ...to,
    direction: { x: x - projection * normal.x, y: y - projection * normal.y },
    bounced: true,
    phase: blade.bounced ? "stuck" : "out",
  };
  return { blade: bank, strike };
}

// In the target's frame, find the closest point on the relative path this tick.
function hits(strike: Path, target: Path, radius = bladeRadius + fighterRadius) {
  const start = offset(target.from, strike.from);
  const end = offset(target.to, strike.to);
  const { x, y } = offset(start, end);
  const along = -(x * start.x + y * start.y) / (x * x + y * y || 1);
  const t = Math.max(0, Math.min(1, along));
  return Math.hypot(start.x + x * t, start.y + y * t) <= radius;
}

function walk(p: Point, direction: Point, speed: number, pillars: Point[]) {
  const next = move(p, unit(direction), speed * dt);
  const limit = pillarRadius + fighterRadius;
  for (const pillar of pillars) {
    const delta = offset(pillar, next);
    if (Math.hypot(delta.x, delta.y) < limit) return move(pillar, unit(delta), limit);
  }
  return {
    x: Math.max(fighterRadius, Math.min(width - fighterRadius, next.x)),
    y: Math.max(fighterRadius, Math.min(height - fighterRadius, next.y)),
  };
}

const recharge = 60;

export function dashing(run: Run) {
  return run.cooldown > recharge - 10;
}

export function parrying(run: Run) {
  return run.cooldown > recharge - 5;
}

export function slainRivals(previous: Run, next: Run) {
  return previous.rivals.filter(rival => !next.rivals.some(candidate => candidate.id === rival.id));
}

function movePlayer(run: Run, input: Input) {
  const aim = input.aim ? unit(input.aim) : run.aim;
  const launch = input.dash && !run.cooldown;
  const dashDirection = launch ? unit(input.move ?? aim) : run.dashDirection;
  const cooldown = launch ? recharge : Math.max(0, run.cooldown - 1);
  const next = { ...run, aim, dashDirection, cooldown };
  const direction = dashing(next) ? dashDirection : input.move;
  if (direction) next.player = walk(run.player, direction, dashing(next) ? 720 : 210, run.pillars);
  return next;
}

function pursue(rival: Rival, run: Run): { moved: Rival; shot?: Shot } {
  const fireIn = rival.fireIn - 1;
  if (fireIn <= 30) {
    const target = rival.target ?? run.player;
    if (fireIn > 0) return { moved: { ...rival, fireIn, target } };
    return {
      moved: { ...rival, fireIn: 142, target: null },
      shot: { x: rival.x, y: rival.y, direction: unit(offset(rival, target)), parried: false },
    };
  }
  // Approach from alternating sides and circle once in range.
  const delta = offset(rival, run.player);
  const distance = Math.hypot(delta.x, delta.y);
  const approach = distance > 190 ? 1 : distance < 115 ? -1 : 0;
  const strafe = rival.id === 1 ? -0.6 : 0.6;
  const direction = {
    x: approach * delta.x - strafe * delta.y,
    y: approach * delta.y + strafe * delta.x,
  };
  return { moved: { ...rival, ...walk(rival, direction, 66, run.pillars), fireIn } };
}

function resolveShots(next: Run, player: Path) {
  const shots: Shot[] = [];
  const reflected: Path[] = [];
  let defeated = false;
  for (const shot of next.shots) {
    const { to, normal } = traceBlade(shot, shot.direction, shot.parried ? 600 : 310, next.pillars);
    const path = { from: shot, to };
    if (shot.parried) reflected.push(path);
    if (!shot.parried && hits(path, player)) {
      if (!parrying(next)) defeated = true;
      else shots.push({ ...path.to, direction: { x: -shot.direction.x, y: -shot.direction.y }, parried: true });
    } else if (!normal) {
      shots.push({ ...shot, ...to });
    }
  }
  return { shots, reflected, defeated };
}

export function step(run: Run, input: Input): Run {
  if (run.outcome) return run;
  const next = movePlayer(run, input);
  const { blade, strike } = fly(next, input.blade);
  const player = { from: run.player, to: next.player };
  const { shots, reflected: strikes, defeated } = resolveShots(next, player);
  if (strike) strikes.push(strike);

  const rivals: Rival[] = [];
  for (const rival of run.rivals) {
    const { moved, shot } = pursue(rival, next);
    const target = { from: rival, to: moved };
    if (dashing(next) && hits(player, target, fighterRadius * 2)) continue;
    if (strikes.some(strike => hits(strike, target))) continue;
    rivals.push(moved);
    if (shot) shots.push(shot);
  }
  const outcome = defeated ? "defeat" : rivals.length ? null : "victory";
  return { ...next, blade, shots, rivals, outcome };
}
