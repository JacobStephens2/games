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
type Blade = Point & {
  phase: "out" | "return" | "stuck";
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

function move(p: Point, direction: Point, speed: number) {
  return { x: p.x + direction.x * speed * dt, y: p.y + direction.y * speed * dt };
}

function offset(from: Point, to: Point) {
  return { x: to.x - from.x, y: to.y - from.y };
}

function contact(p: Point, radius: number, pillars: Point[]) {
  const x = Math.max(radius, Math.min(width - radius, p.x));
  const y = Math.max(radius, Math.min(height - radius, p.y));
  if (x !== p.x || y !== p.y) return { x, y };
  const limit = pillarRadius + radius;
  for (const pillar of pillars) {
    const delta = offset(pillar, p);
    if (Math.hypot(delta.x, delta.y) < limit) {
      const normal = unit(delta);
      return { x: pillar.x + normal.x * limit, y: pillar.y + normal.y * limit };
    }
  }
  return null;
}

function fly({ player, aim, blade, pillars }: Run, action = false): Blade | null {
  if (!blade) {
    if (!action) return null;
    blade = { ...player, phase: "out", direction: aim, bounced: false };
  } else if (action || blade.phase === "return") {
    const delta = offset(blade, player);
    if (Math.hypot(delta.x, delta.y) <= 1080 * dt) return null;
    const direction = unit(delta);
    return { ...blade, ...move(blade, direction, 1080), phase: "return", direction };
  }
  if (blade.phase === "stuck") return blade;
  const direction = blade.bounced ? blade.direction : unit({
    x: blade.direction.x + aim.x * dt,
    y: blade.direction.y + aim.y * dt,
  });
  const next = move(blade, direction, 720);
  const hit = contact(next, bladeRadius, pillars);
  if (!hit) return { ...blade, ...next, direction };
  const normal = unit(offset(next, hit));
  const { x, y } = direction;
  const projection = 2 * (x * normal.x + y * normal.y);
  return {
    ...hit,
    direction: { x: x - projection * normal.x, y: y - projection * normal.y },
    bounced: true,
    phase: blade.bounced ? "stuck" : "out",
  };
}

type Path = { from: Point; to: Point };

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
  const next = move(p, unit(direction), speed);
  return contact(next, fighterRadius, pillars) ?? next;
}

const recharge = 60;

export function dashing(run: Run) {
  return run.cooldown > recharge - 10;
}

export function parrying(run: Run) {
  return run.cooldown > recharge - 5;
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

function pursue(rival: Rival, run: Run): Rival {
  const fireIn = rival.fireIn - 1;
  if (fireIn <= 30) {
    const target = rival.target ?? run.player;
    if (fireIn > 0) return { ...rival, fireIn, target };
    return { ...rival, fireIn: 142, target: null };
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
  return { ...rival, ...walk(rival, direction, 66, run.pillars), fireIn };
}

function resolveShots(next: Run, player: Path) {
  const shots: Shot[] = [];
  const reflected: Path[] = [];
  let defeated = false;
  for (const shot of next.shots) {
    const end = move(shot, shot.direction, shot.parried ? 600 : 310);
    const wall = contact(end, bladeRadius, next.pillars);
    const path = { from: shot, to: wall ?? end };
    if (shot.parried) reflected.push(path);
    if (!shot.parried && hits(path, player)) {
      if (!parrying(next)) defeated = true;
      else shots.push({ ...path.to, direction: { x: -shot.direction.x, y: -shot.direction.y }, parried: true });
    } else if (!wall) {
      shots.push({ ...shot, ...end });
    }
  }
  return { shots, reflected, defeated };
}

export function step(run: Run, input: Input): Run {
  if (run.outcome) return run;
  const next = movePlayer(run, input);
  const blade = fly(next, input.blade);
  const player = { from: run.player, to: next.player };
  const { shots, reflected: strikes, defeated } = resolveShots(next, player);
  if ((blade || run.blade) && (run.blade?.phase !== "stuck" || input.blade)) {
    strikes.push({ from: run.blade ?? next.player, to: blade ?? next.player });
  }

  const rivals: Rival[] = [];
  for (const rival of run.rivals) {
    const moved = pursue(rival, next);
    const target = { from: rival, to: moved };
    if (dashing(next) && hits(player, target, fighterRadius * 2)) continue;
    if (strikes.some(strike => hits(strike, target))) continue;
    rivals.push(moved);
    if (rival.fireIn === 1 && rival.target) {
      const direction = unit(offset(rival, rival.target));
      shots.push({ x: rival.x, y: rival.y, direction, parried: false });
    }
  }
  const outcome = defeated ? "defeat" : rivals.length ? null : "victory";
  return { ...next, blade, shots, rivals, outcome };
}
