import { isRemix } from "../kit/remix";
import { createRandom } from "../kit/seed";
import { forEachRelic, relicBonus, relics, type Relic } from "./relics";

export const width = 720;
export const height = 480;
export const pillarRadius = 32;
export const iceRadius = 42;
export const pitRadius = 27;
export const frostRadius = 24;
export const bladeRadius = 10;
export const rounds = 7;

const ticksPerSecond = 60;
const dt = 1 / ticksPerSecond;
const lastWaveTick = 25 * ticksPerSecond;
const overtimeTick = 30 * ticksPerSecond;
const endTick = 45 * ticksPerSecond;
export const center = { x: width / 2, y: height / 2 };
const outerRadius = Math.hypot(center.x, center.y);
const fighterRadius = 16;
const throwSpeed = 720;
const fanAngle = 0.28;
const recallSpeed = 1080;
const dashSpeed = 720;
const walkSpeed = 210;
const iceDrag = 0.93;
const deflectedSpeed = 600;
const recharge = ticksPerSecond;
const dashTicks = 10;
const parryTicks = 5;
const aimTicks = 30;
const shotStagger = 48;
const firstShotTicks = 120;
const reloadTicks = 142;
const rivalShotSpeed = 310;
const playerSpawnClearance = 155;
const rivalSpawnClearance = 50;

function difficulty(round: number) {
  const level = round - 1;
  return {
    firstShot: firstShotTicks - 8 * level,
    reload: reloadTicks - 7 * level,
    shotSpeed: rivalShotSpeed + 12 * level,
    rivalSpeed: 66 + 6 * level,
    waveTicks: 5 * ticksPerSecond - 25 * level,
    waveSize: round >= 5 ? 2 : 1,
    maxRivals: 3 + Math.floor(level / 2),
  };
}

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
  recalled?: boolean;
};

export interface Run {
  seed: string;
  round: number;
  ticks: number;
  draft: Relic[];
  relics: Partial<Record<Relic, number>>;
  kills: number;
  killPositions: Point[];
  deflections: number;
  shields: number;
  player: Point;
  momentum: Point;
  ice: Point[];
  pits: Point[];
  cause: "pit" | "shot" | "ring" | null;
  aim: Point;
  dashDirection: Point;
  cooldown: number;
  pillars: Point[];
  rivals: Rival[];
  shots: Shot[];
  blades: Blade[];
  blasts: { at: Point; radius: number }[];
  frost: Path | null;
  outcome: "victory" | "defeat" | null;
}

export function startRun(seed: string): Run {
  return startRound({
    seed, round: 1, kills: 0, deflections: 0,
    relics: isRemix(seed) ? { "Multi-Blade": 1, "Explosive Recall": 1 } : {},
  });
}

type Progress = Pick<Run, "seed" | "round" | "relics" | "kills" | "deflections">;

function startRound(progress: Progress): Run {
  const { seed, round } = progress;
  const random = createRandom(round === 1 ? seed : `${seed}:arena:${round}`);
  const pillars = [132, 348].flatMap(y => [200, 520].map(x => ({
    x: x + random.nextInt(-32, 32),
    y: y + random.nextInt(-26, 26),
  })));
  const run: Run = {
    ...progress,
    killPositions: [],
    shields: round === 1 && !isRemix(seed) ? 1 : 0,
    ticks: 0,
    draft: [],
    pillars,
    player: { x: width / 2, y: 405 },
    momentum: { x: 0, y: 0 },
    cause: null,
    aim: { x: 0, y: -1 },
    dashDirection: { x: 0, y: -1 },
    cooldown: 0,
    blades: [],
    blasts: [],
    frost: null,
    shots: [],
    outcome: null,
    rivals: [
      { x: width / 2, y: 72 },
      { x: 76, y: random.nextInt(155, 225) },
      { x: width - 76, y: random.nextInt(155, 225) },
    ].map((spawn, id) => ({ ...spawn, id, fireIn: difficulty(round).firstShot + shotStagger * id, target: null })),
    ice: [210, 510].map(x => ({ x: x + random.nextInt(-24, 24), y: 240 + random.nextInt(-4, 4) })),
    pits: [80, 640].map(x => ({ x: x + random.nextInt(-14, 14), y: 345 + random.nextInt(-20, 20) })),
  };
  forEachRelic(run, (relic, stacks) => relic.onRoundStart?.(run, stacks));
  return run;
}

export function chooseRelic(run: Run, relic: Relic): Run {
  if (!run.draft.includes(relic)) return run;
  return startRound({
    seed: run.seed,
    round: run.round + 1,
    kills: run.kills,
    deflections: run.deflections,
    relics: { ...run.relics, [relic]: (run.relics[relic] ?? 0) + 1 },
  });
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

function traceBlade(
  from: Point, direction: Point, speed: number, pillars: Point[], pillarClearance = pillarRadius + bladeRadius,
) {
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
  // marks the first contact at the requested clearance.
  for (const pillar of pillars) {
    const { x, y } = offset(from, pillar);
    const along = x * direction.x + y * direction.y;
    const across = x * direction.y - y * direction.x;
    const halfChordSquared = pillarClearance ** 2 - across ** 2;
    if (along <= 0 || halfChordSquared < 0) continue;
    const entry = along - Math.sqrt(halfChordSquared);
    if (entry > distance) continue;
    distance = Math.max(0, entry);
    normal = unit(offset(pillar, move(from, direction, distance)));
  }
  return { to: move(from, direction, distance), normal };
}

type Path = { from: Point; to: Point };
type Strike = Path & { radius: number };
type Flight = { blade: Blade | null; strike?: Path };

// Only the cutting edge grows. The core still banks off the same surfaces.
export function cuttingRadius(run: Run) {
  return bladeRadius + relicBonus(run, "extraReach");
}

function throwBlades(run: Run): Blade[] {
  const { player, aim } = run;
  const count = 1 + relicBonus(run, "extraBlades");
  return Array.from({ length: count }, (_, index) => {
    const angle = Math.ceil(index / 2) * (index % 2 ? fanAngle : -fanAngle);
    const direction = {
      x: aim.x * Math.cos(angle) - aim.y * Math.sin(angle),
      y: aim.x * Math.sin(angle) + aim.y * Math.cos(angle),
    };
    return { ...player, phase: "out", direction, bounced: false };
  });
}

function fly({ player, aim, pillars }: Run, blade: Blade, recall: boolean): Flight {
  if (recall || blade.phase === "return") {
    const delta = offset(blade, player);
    const distance = recallSpeed * dt;
    if (Math.hypot(delta.x, delta.y) <= distance) {
      return { blade: null, strike: { from: blade, to: player } };
    }
    const direction = unit(delta);
    // Only the pillar body blocks recall, even if the blade's edge grazes it.
    const { to, normal } = traceBlade(blade, direction, recallSpeed, pillars, pillarRadius);
    const phase = normal ? "stuck" : "return";
    return { blade: { ...blade, ...to, phase, direction, recalled: true }, strike: { from: blade, to } };
  }
  if (blade.phase === "stuck") return { blade };
  const direction = blade.bounced ? blade.direction : unit({
    x: blade.direction.x + aim.x * dt,
    y: blade.direction.y + aim.y * dt,
  });
  const { to, normal } = traceBlade(blade, direction, throwSpeed, pillars);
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

export function cooldownSeconds(run: Run) {
  return Math.ceil(run.cooldown * dt * 10) / 10;
}

export function dashing(run: Run) {
  return run.cooldown > recharge - dashTicks;
}

export function parrying(run: Run) {
  return run.cooldown > recharge - parryTicks;
}

function within(a: Point, b: Point, radius: number) {
  return Math.hypot(a.x - b.x, a.y - b.y) <= radius;
}

export function blinkTarget(run: Run) {
  return !run.cooldown && relicBonus(run, "blinkRadius") ? run.blades[0] : undefined;
}

function movePlayer(run: Run, input: Input) {
  const aim = input.aim ? unit(input.aim) : run.aim;
  const launch = input.dash && !run.cooldown;
  const dashDirection = launch ? unit(input.move ?? aim) : run.dashDirection;
  const cooldown = launch ? recharge : Math.max(0, run.cooldown - 1);
  const next: Run = { ...run, aim, dashDirection, cooldown, blasts: [], killPositions: [] };
  const target = input.dash && blinkTarget(run);
  if (target) {
    next.dashDirection = next.momentum = { x: 0, y: 0 };
    next.player = walk(target, next.dashDirection, 0, run.pillars);
    next.blades = run.blades.slice(1);
    next.blasts.push({ at: next.player, radius: relicBonus(run, "blinkRadius") });
    return next;
  }
  const direction = dashing(next) ? dashDirection : unit(input.move ?? { x: 0, y: 0 });
  next.momentum = direction;
  if (!dashing(next) && run.ice.some(p => within(p, run.player, iceRadius))) {
    next.momentum = {
      x: run.momentum.x * iceDrag + direction.x * (1 - iceDrag),
      y: run.momentum.y * iceDrag + direction.y * (1 - iceDrag),
    };
  }
  const speed = dashing(next) ? dashSpeed : walkSpeed * Math.hypot(next.momentum.x, next.momentum.y);
  if (speed) next.player = walk(run.player, next.momentum, speed, run.pillars);
  return next;
}

function reinforce(run: Run, rivals: Rival[]) {
  const { waveTicks, firstShot, waveSize, maxRivals } = difficulty(run.round);
  if (run.ticks >= lastWaveTick || run.ticks % waveTicks !== 0) return;
  const random = createRandom(`${run.seed}:wave:${run.round}:${run.ticks}`);
  const entrances = random.shuffle([
    { x: 60, y: 60 }, { x: width - 60, y: 60 }, { x: width / 2, y: 50 },
    { x: 60, y: 210 }, { x: width - 60, y: 210 },
    { x: 60, y: height - 45 }, { x: width - 60, y: height - 45 },
  ]);
  let remaining = Math.min(waveSize, maxRivals - rivals.length);
  for (const entrance of entrances) {
    if (!remaining) break;
    if (within(entrance, run.player, playerSpawnClearance) ||
      rivals.some(r => within(entrance, r, rivalSpawnClearance))) continue;
    remaining--;
    rivals.push({ ...entrance, id: run.ticks + remaining, fireIn: firstShot + remaining * shotStagger, target: null });
  }
}

function pursue(rival: Rival, run: Run): { moved: Rival; shot?: Shot } {
  const fireIn = rival.fireIn - 1;
  if (fireIn <= aimTicks) {
    const target = rival.target ?? run.player;
    if (fireIn > 0) return { moved: { ...rival, fireIn, target } };
    return {
      moved: { ...rival, fireIn: difficulty(run.round).reload, target: null },
      shot: { x: rival.x, y: rival.y, direction: unit(offset(rival, target)), parried: false },
    };
  }
  // Approach from alternating sides and circle once in range.
  const delta = offset(rival, run.player);
  const distance = Math.hypot(delta.x, delta.y);
  const approach = distance > 190 ? 1 : distance < 115 ? -1 : 0;
  const strafe = rival.id % 2 ? -0.6 : 0.6;
  const direction = {
    x: approach * delta.x - strafe * delta.y,
    y: approach * delta.y + strafe * delta.x,
  };
  const chilled = run.frost && hits(run.frost, { from: rival, to: rival }, frostRadius);
  const slow = chilled ? 1 + relicBonus(run, "frostSlow") : 1;
  const speed = difficulty(run.round).rivalSpeed / slow;
  return { moved: { ...rival, ...walk(rival, direction, speed, run.pillars), fireIn } };
}

function resolveShots(next: Run, player: Path) {
  const shots: Shot[] = [];
  const reflected: Strike[] = [];
  let defeated = false;
  for (const shot of next.shots) {
    const speed = shot.parried ? deflectedSpeed : difficulty(next.round).shotSpeed;
    const { to, normal } = traceBlade(shot, shot.direction, speed, next.pillars);
    const path = { from: shot, to };
    if (shot.parried) reflected.push({ ...path, radius: bladeRadius });
    if (!shot.parried && hits(path, player)) {
      if (parrying(next)) {
        next.deflections++;
        if (isRemix(next.seed) && next.shields < 3) next.shields++;
        shots.push({ ...path.to, direction: { x: -shot.direction.x, y: -shot.direction.y }, parried: true });
      } else if (next.shields) next.shields--;
      else defeated = true;
    } else if (!normal) {
      shots.push({ ...shot, ...to });
    }
  }
  return { shots, reflected, defeated };
}

export function ringRadius(run: Run) {
  if (run.ticks < overtimeTick) return Infinity;
  return outerRadius * (endTick - run.ticks) / (endTick - overtimeTick);
}

export type RoundPhase = "waves" | "nextWave" | "hold" | "warning" | "overtime" | "cleared";

export function roundClock(run: Run): { phase: RoundPhase; seconds: number } {
  if (run.draft.length || run.outcome === "victory") return { phase: "cleared", seconds: 0 };
  if (run.ticks < lastWaveTick) {
    const left = lastWaveTick - run.ticks;
    const { waveTicks } = difficulty(run.round);
    const untilWave = waveTicks - run.ticks % waveTicks;
    if (!run.rivals.length && untilWave < left) return { phase: "nextWave", seconds: Math.ceil(untilWave * dt) };
    return { phase: run.rivals.length ? "waves" : "hold", seconds: Math.ceil(left * dt) };
  }
  if (run.ticks < overtimeTick) return { phase: "warning", seconds: Math.ceil((overtimeTick - run.ticks) * dt) };
  return { phase: "overtime", seconds: Math.ceil((endTick - run.ticks) * dt) };
}

// A dashing player is airborne: pits only take them once the Dash-Slice ends.
function hazard(run: Run, path: Path, airborne = false) {
  if (!airborne && run.pits.some(p => hits(path, { from: p, to: p }, pitRadius))) return "pit";
  if (run.ticks >= endTick || !within(path.to, center, ringRadius(run))) return "ring";
  return null;
}

// A blade can only be recalled once it has come to rest. With Multi-Blade,
// every throw must have stopped flying so one press brings them back together.
export function recallable({ blades }: Run) {
  return blades.some(blade => blade.phase === "stuck") && !blades.some(blade => blade.phase === "out");
}

export function step(run: Run, input: Input): Run {
  if (run.outcome || run.draft.length) return run;
  const next = movePlayer(run, input);
  next.ticks++;
  const blinked = next.blades.length < run.blades.length;
  const player = { from: blinked ? next.player : run.player, to: next.player };
  if (!next.cooldown) next.frost = null;
  if (dashing(next)) forEachRelic(next, (relic, stacks) => relic.onDashTick?.(next, player.from, stacks));
  const { shots, reflected: strikes, defeated } = resolveShots(next, player);
  const throwing = input.blade && !blinked && !next.blades.length;
  const recall = !!input.blade && !blinked && !throwing && recallable(next);
  const blades: Blade[] = [];
  for (const blade of throwing ? throwBlades(next) : next.blades) {
    if (recall && !blade.recalled) {
      forEachRelic(next, (relic, stacks) => relic.onFirstRecall?.(next, blade, stacks));
    }
    const flight = fly(next, blade, recall);
    if (flight.blade) blades.push(flight.blade);
    if (flight.strike) strikes.push({ ...flight.strike, radius: cuttingRadius(next) });
  }
  for (const { at, radius } of next.blasts) strikes.push({ from: at, to: at, radius });

  const rivals: Rival[] = [];
  for (const rival of run.rivals) {
    const { moved, shot } = pursue(rival, next);
    const target = { from: rival, to: moved };
    if (hazard(next, target)) continue;
    if ((dashing(next) && hits(player, target, fighterRadius * 2)) ||
      strikes.some(strike => hits(strike, target, strike.radius + fighterRadius))) {
      next.killPositions.push(moved);
      continue;
    }
    rivals.push(moved);
    if (shot) shots.push(shot);
  }
  next.kills += next.killPositions.length;
  next.cause = hazard(next, player, dashing(next)) ?? (defeated ? "shot" : null);
  if (next.cause) next.outcome = "defeat";
  else if (next.ticks < lastWaveTick) reinforce(next, rivals);
  else if (!rivals.length) {
    if (next.round === rounds) next.outcome = "victory";
    else next.draft = createRandom(`${run.seed}:draft:${run.round}`).shuffle(relics).slice(0, 3);
  }
  return { ...next, blades, shots, rivals };
}
