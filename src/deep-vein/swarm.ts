import { createRandom } from "../kit/seed";
import { clear, clearPath, distance, neighbors, tileSize, type Point } from "./cavern";
import { stepDirector, type Archetype } from "./director";
import { bodies, ticksPerSecond } from "./rules";
import type { Run } from "./run";

export interface Enemy extends Point {
  kind: Archetype;
  health: number;
  flash: number;
  cooldown: number;
  charge: Point | null;
  path: Point[];
}

export function createEnemy(kind: Archetype, point: Point): Enemy {
  return { ...point, kind, health: bodies[kind].health, flash: 0, cooldown: 0, charge: null, path: [] };
}

export interface Acid extends Point {
  dx: number;
  dz: number;
}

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

function hurt(run: Run, damage: number) {
  const { player } = run;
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
  const step = Math.min(1, speed / ticksPerSecond / distance(enemy, target));
  const x = enemy.x + (target.x - enemy.x) * step;
  const z = enemy.z + (target.z - enemy.z) * step;
  if (!clearPath(run, enemy, { x, z }, bodies[enemy.kind].radius)) return false;
  enemy.x = x;
  enemy.z = z;
  return true;
}

function pursue(run: Run, enemy: Enemy) {
  const speed = enemy.kind === "Runner" ? 5 : 3;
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

function rush(run: Run, enemy: Enemy) {
  const target = enemy.charge!;
  if (enemy.cooldown) return;
  if (distance(enemy, run.player) <= 1.5) {
    hurt(run, 28);
  } else if (distance(enemy, target) > 0.1) {
    if (approach(run, enemy, target, 14)) return;
  }
  enemy.charge = null;
  enemy.cooldown = 105;
}

function attack(run: Run) {
  const { player } = run;
  run.acid = run.acid.flatMap(shot => {
    const next = { ...shot, x: shot.x + shot.dx, z: shot.z + shot.dz };
    if (!clear(run, next.x, next.z, 0.15)) return [];
    if (distance(next, player) > 0.65) return [next];
    hurt(run, 10);
    return [];
  });
  for (const enemy of run.enemies) {
    if (enemy.cooldown) enemy.cooldown--;
    const range = distance(enemy, player);
    if (enemy.charge) {
      rush(run, enemy);
      continue;
    }
    if (enemy.kind === "Charger" && range <= 10 && canReach(run, enemy, bodies[enemy.kind].radius)) {
      if (!enemy.cooldown) {
        enemy.charge = { x: player.x, z: player.z };
        enemy.cooldown = 40;
      }
      continue;
    }
    if (enemy.kind === "Spitter" && range <= 12 && clearPath(run, enemy, player, 0.15)) {
      if (enemy.cooldown) continue;
      if (range < 0.65) hurt(run, 10);
      else {
        const scale = 8 / ticksPerSecond / range;
        run.acid.push({ x: enemy.x, z: enemy.z, dx: (player.x - enemy.x) * scale, dz: (player.z - enemy.z) * scale });
      }
      enemy.cooldown = 135;
    } else if (range > 1.6 || !clearPath(run, enemy, player, 0)) pursue(run, enemy);
    else if (!enemy.cooldown) {
      hurt(run, 12);
      enemy.cooldown = 60;
    }
  }
}

export function updateSwarm(run: Run, kills: number) {
  const { player } = run;
  const before = player.health + player.shield;
  if (!run.hitstop) attack(run);
  const nearby = run.enemies.filter(enemy => distance(enemy, player) < 7).length;
  const pressure = nearby * 0.35 + kills * 18 + 2 * (before - player.health - player.shield);
  run.director = stepDirector(run.director, pressure, run.extraction);
  if (run.director.spawn && run.enemies.length < 18) spawn(run, run.director.spawn);
}
