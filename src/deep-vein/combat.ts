import { clear, clearPath, distance, type Position } from "./cavern";
import { bodies, eyeHeight, maxShield, reloadTicks, ticksPerSecond, weapons, type Weapon } from "./rules";
import type { Input, Run } from "./run";

export function loadout() {
  function load(weapon: Weapon) {
    const ammo = weapons[weapon].capacity;
    return { ammo, reserve: 3 * ammo, cooldown: 0 };
  }
  return { carbine: load("carbine"), scattergun: load("scattergun") };
}

export function aim({ yaw, pitch }: { yaw: number; pitch: number }) {
  return {
    x: Math.sin(yaw) * Math.cos(pitch),
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * Math.cos(pitch),
  };
}

function trace(run: Run, direction: Position): Position {
  let { x, z } = run.player;
  let y = eyeHeight;
  while (clear(run, x, z, 0, y) && y > 0 && y < 5) {
    for (const enemy of run.enemies) {
      const body = bodies[enemy.kind];
      if (enemy.health <= 0 || y > body.height || distance({ x, z }, enemy) > body.radius) continue;
      enemy.health -= (run.weapon === "carbine" ? 25 : 14) * (1 - body.armor);
      enemy.flash = 8;
      run.hitstop = 3;
      if (enemy.health <= 0) {
        run.kills++;
        if (distance(enemy, run.player) <= 5) {
          run.shards.push({ x: enemy.x, z: enemy.z, life: 12 * ticksPerSecond });
        }
      }
      return { x, y, z };
    }
    x += direction.x * 0.08;
    y += direction.y * 0.08;
    z += direction.z * 0.08;
  }
  return { x, y, z };
}

export function collectShards(run: Run) {
  if (run.pickup) run.pickup--;
  run.shards = run.shards.filter(shard => {
    if (distance(shard, run.player) > 1.5 || !clearPath(run, shard, run.player, 0)) return true;
    run.player.shield = Math.min(maxShield, run.player.shield + 15);
    run.weapons.carbine.reserve += 8;
    run.weapons.scattergun.reserve += 2;
    run.pickup = ticksPerSecond;
    return false;
  });
}

export function updateWeapon(run: Run, input: Input) {
  if (input.weapon && input.weapon !== run.weapon) {
    run.weapon = input.weapon === "swap" ? (run.weapon === "carbine" ? "scattergun" : "carbine") : input.weapon;
    run.reload = run.flash = 0;
  }
  if (run.flash) run.flash--;
  if (!run.flash) run.impacts = [];
  run.weapons = { carbine: { ...run.weapons.carbine }, scattergun: { ...run.weapons.scattergun } };
  for (const gun of Object.values(run.weapons)) {
    if (gun.cooldown) gun.cooldown--;
  }

  const gun = run.weapons[run.weapon];
  const { capacity, cooldown } = weapons[run.weapon];
  if (run.reload) {
    if (--run.reload === 0) {
      const rounds = Math.min(capacity - gun.ammo, gun.reserve);
      gun.ammo += rounds;
      gun.reserve -= rounds;
    }
  } else if (input.reload && gun.ammo < capacity && gun.reserve) {
    run.reload = reloadTicks;
  } else if (input.fire && !gun.cooldown && gun.ammo) {
    gun.ammo--;
    gun.cooldown = cooldown;
    run.flash = 5;
    run.impacts = [trace(run, aim(run.player))];
    if (run.weapon === "scattergun") {
      for (let i = 0; i < 8; i++) {
        const angle = Math.PI * i / 4;
        run.impacts.push(trace(run, aim({
          yaw: run.player.yaw + Math.cos(angle) * 0.135,
          pitch: run.player.pitch + Math.sin(angle) * 0.1,
        })));
      }
    }
    run.enemies = run.enemies.filter(enemy => enemy.health > 0);
  }
}
