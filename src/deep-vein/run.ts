import { isRemix } from "../kit/remix";
import { clear, createCavern, distance, type Point, type Position } from "./cavern";
import { stepsPerSecond } from "../kit/timestep";
import { extractionTicks, eyeHeight, maxHealth, maxShield, weaponOrder, type Weapon } from "./rules";
import { aim, collectShards, loadout, updateWeapon } from "./combat";
import { createDirector } from "./director";
import { updateSwarm, type Enemy, type Acid } from "./swarm";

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
  weapon?: Weapon;
  swapWeapon?: boolean;
}

export const fullStamina = 180;
export const flareRecharge = 300;
export const flareLifetime = 720;

interface Flare extends Position {
  velocity: Position;
  life: number;
}

export function createRun(seed: string) {
  const cave = createCavern(seed);
  return {
    cave,
    remix: isRemix(seed),
    ticks: 0,
    director: createDirector(seed),
    enemies: [] as Enemy[],
    acid: [] as Acid[],
    damageFlash: 0,
    damagePans: [] as number[],
    hitMarker: 0,
    kills: 0,
    shards: [] as (Point & { life: number })[],
    pickup: 0,
    extraction: null as number | null,
    result: null as "Extracted" | "Left behind" | "Overrun" | null,
    progress: cave.veins.map(() => 0),
    flares: [] as Flare[],
    recharge: 0,
    weapon: weaponOrder[0],
    weapons: loadout(),
    reload: 0,
    impacts: [] as Position[],
    flash: 0,
    player: { x: 0, z: 5, yaw: 0, pitch: -0.07, stamina: fullStamina, exhausted: false, health: maxHealth, shield: maxShield },
  };
}

export type Run = ReturnType<typeof createRun>;

export function inFlareLight(run: Run) {
  return run.remix && run.flares.some(flare => distance(run.player, flare) <= 6);
}

function move(run: Run, input: Input) {
  const { player } = run;
  const yaw = player.yaw + (input.turn ?? 0);
  const pitch = Math.max(-1.4, Math.min(1.4, player.pitch + (input.tilt ?? 0)));
  const { forward = 0, right = 0 } = input;
  const sprinting = input.sprint && (forward || right) && !player.exhausted;
  const change = inFlareLight(run) ? 3 : sprinting ? (run.remix ? -2 : -1) : 0.5;
  const stamina = Math.max(0, Math.min(fullStamina, player.stamina + change));
  const exhausted = stamina <= 0 || (player.exhausted && stamina < fullStamina / 3);
  const stride = (sprinting ? 7 : 4) / stepsPerSecond / Math.max(1, Math.hypot(forward, right));
  const dx = (forward * Math.sin(yaw) + right * Math.cos(yaw)) * stride;
  const dz = (right * Math.sin(yaw) - forward * Math.cos(yaw)) * stride;
  const x = clear(run, player.x + dx, player.z, 0.48) ? player.x + dx : player.x;
  const z = clear(run, x, player.z + dz, 0.48) ? player.z + dz : player.z;
  return { ...player, x, z, yaw, pitch, stamina, exhausted };
}

export function nearbyVein({ cave, player, progress }: Run) {
  return cave.veins.findIndex((vein, i) => progress[i] < 1 && distance(player, vein) <= 2.8);
}

export function veinCount({ progress }: Run) {
  return `${progress.filter(value => value === 1).length} / ${progress.length}`;
}

function fly(run: Run, flare: Flare): Flare {
  const life = flare.life - 1;
  if (flare.y <= 0.2) return { ...flare, life };
  const velocity = { ...flare.velocity, y: flare.velocity.y - 12 / stepsPerSecond ** 2 };
  const x = flare.x + velocity.x;
  const z = flare.z + velocity.z;
  let y = Math.max(0.2, Math.min(4.5, flare.y + velocity.y));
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

export function stepRun(run: Run, input: Input): Run {
  if (run.result) return run;
  const next = { ...run, ticks: run.ticks + 1, player: move(run, input), progress: [...run.progress] };
  next.enemies = run.enemies.map(enemy => ({
    ...enemy, flash: Math.max(0, enemy.flash - 1), hitstop: Math.max(0, enemy.hitstop - 1),
  }));
  next.hitMarker = Math.max(0, run.hitMarker - 1);
  next.damageFlash = Math.max(0, run.damageFlash - 1);
  next.damagePans = [];
  next.shards = run.shards.filter(shard => shard.life > 1).map(shard => ({ ...shard, life: shard.life - 1 }));
  updateWeapon(next, input);
  collectShards(next);
  next.flares = run.flares.filter(f => f.life > 1).map(f => fly(run, f));
  next.recharge = Math.max(0, run.recharge - 1);
  if (input.flare && !next.recharge) {
    const { x, y, z } = aim(next.player);
    next.flares.push({
      x: next.player.x, y: eyeHeight, z: next.player.z,
      velocity: { x: x * 11 / stepsPerSecond, y: (y * 11 + 4) / stepsPerSecond, z: z * 11 / stepsPerSecond },
      life: flareLifetime,
    });
    next.recharge = flareRecharge;
  }
  const index = nearbyVein(next);
  if (input.mine && index >= 0) {
    const ticks = Math.round(run.progress[index] * 120) + 1;
    next.progress[index] = ticks / 120;
    if (next.progress.every(value => value === 1)) next.extraction = extractionTicks;
  }
  if (run.extraction !== null) {
    next.extraction = run.extraction - 1;
    if (distance(next.player, next.cave.pod) <= 3) next.result = "Extracted";
    else if (next.extraction === 0) next.result = "Left behind";
  }
  if (!next.result) updateSwarm(next, next.kills - run.kills);
  return next;
}
