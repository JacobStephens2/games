import { createCavern, hasFloor, veinHeight, veinRadius, type Point } from "./cavern";

export interface Input {
  turn?: number;
  tilt?: number;
  forward?: number;
  right?: number;
  sprint?: boolean;
  mine?: boolean;
  flare?: boolean;
  fire?: boolean;
  reload?: boolean;
}

export const fullStamina = 180;
export const eyeHeight = 1.65;
export const flareRecharge = 300;
export const flareLifetime = 720;
export const capacity = 24;
export const reloadTicks = 90;

interface Position extends Point {
  y: number;
}

interface Flare extends Position {
  velocity: Position;
  life: number;
}

export function createRun(seed: string) {
  const cave = createCavern(seed);
  return {
    cave,
    progress: cave.veins.map(() => 0),
    flares: [] as Flare[],
    recharge: 0,
    ammo: capacity,
    reload: 0,
    cooldown: 0,
    impact: null as Position | null,
    player: { x: 0, z: 5, yaw: 0, pitch: -0.07, stamina: fullStamina, exhausted: false },
  };
}

export type Run = ReturnType<typeof createRun>;

function clear({ cave, progress }: Run, x: number, z: number, radius: number, y = eyeHeight) {
  return hasFloor(cave, x - radius, z - radius) && hasFloor(cave, x + radius, z - radius)
    && hasFloor(cave, x - radius, z + radius) && hasFloor(cave, x + radius, z + radius)
    && (y > 4 || Math.hypot(x - cave.pod.x, z - cave.pod.z) > 1.35 + radius)
    && (y > veinHeight || cave.veins.every((vein, i) =>
      progress[i] === 1 || Math.hypot(x - vein.x, z - vein.z) > veinRadius + radius));
}

function move(run: Run, input: Input, dt: number) {
  const { player } = run;
  const yaw = player.yaw + (input.turn ?? 0);
  const pitch = Math.max(-1.4, Math.min(1.4, player.pitch + (input.tilt ?? 0)));
  const { forward = 0, right = 0 } = input;
  const sprinting = input.sprint && (forward || right) && !player.exhausted;
  const stamina = sprinting ? Math.max(0, player.stamina - 1) : Math.min(fullStamina, player.stamina + 0.5);
  const exhausted = stamina <= 0 || (player.exhausted && stamina < fullStamina / 3);
  const distance = (sprinting ? 7 : 4) * dt / Math.max(1, Math.hypot(forward, right));
  const dx = (forward * Math.sin(yaw) + right * Math.cos(yaw)) * distance;
  const dz = (right * Math.sin(yaw) - forward * Math.cos(yaw)) * distance;
  const x = clear(run, player.x + dx, player.z, 0.48) ? player.x + dx : player.x;
  const z = clear(run, x, player.z + dz, 0.48) ? player.z + dz : player.z;
  return { x, z, yaw, pitch, stamina, exhausted };
}

export function nearbyVein({ cave, player, progress }: Run) {
  return cave.veins.findIndex(({ x, z }, i) =>
    progress[i] < 1 && Math.hypot(player.x - x, player.z - z) <= 2.8);
}

function aim({ yaw, pitch }: Run["player"]) {
  return {
    x: Math.sin(yaw) * Math.cos(pitch),
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * Math.cos(pitch),
  };
}

function fly(run: Run, flare: Flare, dt: number): Flare {
  const life = flare.life - 1;
  if (flare.y <= 0.2) return { ...flare, life };
  const velocity = { ...flare.velocity, y: flare.velocity.y - 12 * dt };
  const x = flare.x + velocity.x * dt;
  const z = flare.z + velocity.z * dt;
  let y = Math.max(0.2, Math.min(4.5, flare.y + velocity.y * dt));
  if (y === 4.5) velocity.y = 0;
  // Resolve the vertical step separately so a throw over a Core Vein can
  // land on its crown without falling through it.
  if (!clear(run, flare.x, flare.z, 0.1, y)) {
    y = flare.y;
    velocity.y = 0;
  }
  if (!clear(run, x, z, 0.1, y)) {
    return { x: flare.x, z: flare.z, y, velocity: { x: 0, y: velocity.y, z: 0 }, life };
  }
  return { x, y, z, velocity, life };
}

function trace(run: Run): Position {
  const { player } = run;
  const direction = aim(player);
  let { x, z } = player;
  let y = eyeHeight;
  while (clear(run, x, z, 0, y) && y > 0 && y < 5) {
    x += direction.x * 0.08;
    y += direction.y * 0.08;
    z += direction.z * 0.08;
  }
  return { x, y, z };
}

function updateCarbine(run: Run, input: Input) {
  let { cooldown, reload, ammo, impact } = run;
  if (cooldown > 0) cooldown--;
  if (cooldown < 5) impact = null;
  if (reload > 0) {
    if (--reload === 0) ammo = capacity;
  } else if (input.reload && ammo < capacity) {
    reload = reloadTicks;
  } else if (input.fire && !cooldown && ammo) {
    ammo--;
    cooldown = 9;
    impact = trace(run);
  }
  return { cooldown, reload, ammo, impact };
}

export function isComplete(run: Run) {
  return run.progress.every(value => value === 1);
}

export function stepRun(run: Run, input: Input, dt: number): Run {
  if (isComplete(run)) return run;
  const moved = { ...run, player: move(run, input, dt) };
  const next = { ...moved, ...updateCarbine(moved, input), progress: [...run.progress] };
  next.flares = run.flares.filter(f => f.life > 1).map(f => fly(run, f, dt));
  next.recharge = Math.max(0, run.recharge - 1);
  if (input.flare && !next.recharge) {
    const { x, y, z } = aim(next.player);
    next.flares.push({
      x: next.player.x, y: eyeHeight, z: next.player.z,
      velocity: { x: x * 11, y: y * 11 + 4, z: z * 11 }, life: flareLifetime,
    });
    next.recharge = flareRecharge;
  }
  const index = nearbyVein(next);
  if (input.mine && index >= 0) {
    const ticks = Math.round(run.progress[index] * 120) + 1;
    next.progress[index] = ticks / 120;
  }
  return next;
}
