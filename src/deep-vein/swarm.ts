import { createRandom } from "../kit/seed";
import { stepsPerSecond } from "../kit/timestep";
import { clear, clearPath, distance, neighbors, tileSize, type Point } from "./cavern";
import { stepDirector } from "./director";
import { bodies, type Archetype, type Body, type Charge } from "./rules";
import type { Run } from "./run";

export interface Enemy extends Point {
  kind: Archetype;
  health: number;
  flash: number;
  hitstop: number;
  cooldown: number;
  chargeTarget: Point | null;
  path: Point[];
}

export function createEnemy(kind: Archetype, point: Point): Enemy {
  return { ...point, kind, health: bodies[kind].health, flash: 0, hitstop: 0, cooldown: 0, chargeTarget: null, path: [] };
}

export interface Acid extends Point {
  origin: Point;
  damage: number;
  dx: number;
  dz: number;
}

const acidRadius = 0.15;
const acidContact = 0.65;

function spawn(run: Run, kind: Archetype) {
  const { seed, spawned } = run.director;
  const sites = [...run.cave.floor.values()].filter(p => {
    const range = distance(p, run.player);
    return range >= 9 && range <= 14 && clear(run, p.x, p.z, bodies[kind].radius)
      && run.enemies.every(enemy => distance(p, enemy) > bodies[kind].radius + bodies[enemy.kind].radius);
  });
  if (!sites.length) return;
  const site = createRandom(`${seed}/swarm/${spawned}`).pick(sites);
  run.enemies.push(createEnemy(kind, site));
}

function hurt(run: Run, damage: number, source: Point) {
  const { player } = run;
  // Project the direction to the threat onto the player's right axis.
  const range = distance(player, source);
  const right = (source.x - player.x) * Math.cos(player.yaw) + (source.z - player.z) * Math.sin(player.yaw);
  run.damagePans.push(range ? right / range : 0);
  const absorbed = Math.min(damage, player.shield);
  player.shield -= absorbed;
  player.health = Math.max(0, player.health - (damage - absorbed));
  run.damageFlash = 15;
  if (!player.health) run.result = "Overrun";
}

// Aim for melee reach. The player's center may be too close to a wall for
// the wider enemy to stand there, even when the route up to it is clear.
function canReach(run: Run, from: Point, radius: number) {
  const { player } = run;
  const t = Math.min(1, 1 / distance(from, player));
  const contact = { x: player.x + (from.x - player.x) * t, z: player.z + (from.z - player.z) * t };
  return clearPath(run, from, contact, radius) && clearPath(run, contact, player, 0);
}

// Only search when a wall or prop cuts off direct pursuit. Follow the
// shortest connected chain of floor tiles until the player is visible again.
function detour(run: Run, enemy: Enemy) {
  const { radius } = bodies[enemy.kind];
  const queue: Point[] = [];
  const from = new Map<Point, Point>();
  for (const tile of run.cave.floor.values()) {
    if (distance(tile, enemy) <= tileSize && clearPath(run, enemy, tile, radius)) {
      queue.push(tile);
      from.set(tile, enemy);
    }
  }
  for (const tile of queue) {
    if (distance(tile, run.player) <= tileSize && canReach(run, tile, radius)) {
      const path: Point[] = [];
      for (let p = tile; p !== enemy; p = from.get(p)!) path.push(p);
      return path.reverse();
    }
    for (const next of neighbors(run.cave, tile)) {
      if (!from.has(next) && clearPath(run, tile, next, radius)) {
        from.set(next, tile);
        queue.push(next);
      }
    }
  }
  return [];
}

function approach(run: Run, enemy: Enemy, target: Point, speed: number) {
  const step = Math.min(1, speed / stepsPerSecond / distance(enemy, target));
  const x = enemy.x + (target.x - enemy.x) * step;
  const z = enemy.z + (target.z - enemy.z) * step;
  if (!clearPath(run, enemy, { x, z }, bodies[enemy.kind].radius)) return false;
  enemy.x = x;
  enemy.z = z;
  return true;
}

function pursue(run: Run, enemy: Enemy) {
  const speed = bodies[enemy.kind].speed;
  if (canReach(run, enemy, bodies[enemy.kind].radius) && approach(run, enemy, run.player, speed)) {
    enemy.path = [];
    return;
  }
  if (!enemy.path.length) enemy.path = detour(run, enemy);
  const target = enemy.path[0];
  if (!target) return;
  const moved = approach(run, enemy, target, speed);
  if (!moved || distance(enemy, target) < 0.01) enemy.path = enemy.path.slice(1);
}

function rush(run: Run, enemy: Enemy, charge: Charge, target: Point) {
  if (enemy.cooldown) return;
  if (distance(enemy, run.player) <= charge.reach) {
    hurt(run, charge.damage, enemy);
  } else if (distance(enemy, target) > 0.1) {
    if (approach(run, enemy, target, charge.speed)) return;
  }
  enemy.chargeTarget = null;
  enemy.cooldown = charge.cooldown;
}

function attack(run: Run) {
  const { player } = run;
  run.acid = run.acid.flatMap(shot => {
    const next = { ...shot, x: shot.x + shot.dx, z: shot.z + shot.dz };
    if (!clear(run, next.x, next.z, acidRadius)) return [];
    if (distance(next, player) > acidContact) return [next];
    hurt(run, shot.damage, shot.origin);
    return [];
  });
  for (const enemy of run.enemies) {
    if (enemy.hitstop) continue;
    if (enemy.cooldown) enemy.cooldown--;
    const { radius, charge, acid, melee }: Body = bodies[enemy.kind];
    const range = distance(enemy, player);
    if (charge && enemy.chargeTarget) {
      rush(run, enemy, charge, enemy.chargeTarget);
      continue;
    }
    if (charge && range <= charge.range && canReach(run, enemy, radius)) {
      if (!enemy.cooldown) {
        enemy.chargeTarget = { x: player.x, z: player.z };
        enemy.cooldown = charge.windup;
      }
      continue;
    }
    if (acid && range <= acid.range && clearPath(run, enemy, player, acidRadius)) {
      if (enemy.cooldown) continue;
      if (range < acidContact) hurt(run, acid.damage, enemy);
      else {
        const scale = acid.speed / stepsPerSecond / range;
        const origin = { x: enemy.x, z: enemy.z };
        run.acid.push({
          ...origin, origin, damage: acid.damage,
          dx: (player.x - enemy.x) * scale, dz: (player.z - enemy.z) * scale,
        });
      }
      enemy.cooldown = acid.cooldown;
    } else if (range > melee.range || !clearPath(run, enemy, player, 0)) pursue(run, enemy);
    else if (!enemy.cooldown) {
      hurt(run, melee.damage, enemy);
      enemy.cooldown = melee.cooldown;
    }
  }
}

export function updateSwarm(run: Run, newKills: number) {
  const { player } = run;
  const before = player.health + player.shield;
  attack(run);
  const nearby = run.enemies.filter(enemy => distance(enemy, player) < 7).length;
  const pressure = nearby * 0.35 + newKills * 18 + 2 * (before - player.health - player.shield);
  run.director = stepDirector(run.director, pressure, run.extraction);
  if (run.director.spawn && run.enemies.length < 18) spawn(run, run.director.spawn);
}
