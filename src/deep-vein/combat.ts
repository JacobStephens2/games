import { clear, clearPath, distance, type Position } from "./cavern";
import { stepsPerSecond } from "../kit/timestep";
import {
  bodies, eyeHeight, maxHealth, maxShield, reloadTicks, weaponOrder, weapons, type Weapon,
} from "./rules";
import type { Input, Run } from "./run";

function mapWeapons<T>(build: (weapon: Weapon) => T) {
  const result = {} as Record<Weapon, T>;
  for (const weapon of weaponOrder) result[weapon] = build(weapon);
  return result;
}

export function loadout() {
  return mapWeapons(weapon => {
    const ammo = weapons[weapon].capacity;
    return { ammo, reserve: 3 * ammo, cooldown: 0 };
  });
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
      // The first sample is the player's centre, so require the enemy centre
      // to be in front of the aim or a point-blank enemy behind is hit.
      if ((enemy.x - run.player.x) * direction.x + (enemy.z - run.player.z) * direction.z <= 0) continue;
      enemy.health -= weapons[run.weapon].damage * (1 - body.armor);
      enemy.flash = 8;
      enemy.hitstop = run.hitMarker = 3;
      if (enemy.health <= 0) {
        run.kills++;
        if (distance(enemy, run.player) <= 5) {
          run.shards.push({ x: enemy.x, z: enemy.z, life: 12 * stepsPerSecond });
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
    run.player.health = Math.min(maxHealth, run.player.health + 15);
    run.player.shield = Math.min(maxShield, run.player.shield + 15);
    for (const weapon of weaponOrder) run.weapons[weapon].reserve += weapons[weapon].reservePickup;
    run.pickup = stepsPerSecond;
    return false;
  });
}

export function updateWeapon(run: Run, input: Input) {
  let requested = input.weapon;
  if (!requested && input.swapWeapon) {
    requested = weaponOrder[(weaponOrder.indexOf(run.weapon) + 1) % weaponOrder.length];
  }
  if (requested && requested !== run.weapon) {
    run.weapon = requested;
    run.reload = run.flash = 0;
  }
  if (run.flash) run.flash--;
  if (!run.flash) run.impacts = [];
  run.weapons = mapWeapons(weapon => {
    const gun = run.weapons[weapon];
    return { ...gun, cooldown: Math.max(0, gun.cooldown - 1) };
  });

  const gun = run.weapons[run.weapon];
  const { capacity, cooldown, pellets, spreadYaw, spreadPitch } = weapons[run.weapon];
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
    for (let i = 0; i < pellets - 1; i++) {
      const angle = 2 * Math.PI * i / (pellets - 1);
      run.impacts.push(trace(run, aim({
        yaw: run.player.yaw + Math.cos(angle) * spreadYaw,
        pitch: run.player.pitch + Math.sin(angle) * spreadPitch,
      })));
    }
    run.enemies = run.enemies.filter(enemy => enemy.health > 0);
  }
}
