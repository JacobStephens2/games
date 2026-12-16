import { expect, test } from "vitest";
import { Raycaster, Vector3 } from "three";
import { rock } from "./geometry";
import { clear, veinHeight, veinRadius } from "./cavern";
import { createRun, stepRun, type Input } from "./run";
import { bodies, eyeHeight, weapons } from "./rules";
import { createEnemy } from "./swarm";

function advance(run: ReturnType<typeof createRun>, ticks: number, input: Input = {}) {
  for (let i = 0; i < ticks; i++) run = stepRun(run, input);
  return run;
}

test("movement follows the view, slides along rock and cannot leave the cavern", () => {
  const start = createRun("basalt");
  const walk = advance(start, 60, { forward: 1 });
  expect(walk.player.z).toBeLessThan(start.player.z);
  const turned = advance(start, 1, { turn: Math.PI });
  const wall = advance(turned, 120, { forward: 1 });
  expect(wall.player.z).toBeGreaterThan(start.player.z);
  const slide = advance(wall, 5, { forward: 1, right: 1 });
  expect(advance(wall, 60, { forward: 1 }).player.z).toBe(wall.player.z);
  expect(slide.player.z).toBeCloseTo(wall.player.z, 1);
  expect(slide.player.x).toBeLessThan(wall.player.x);
});

test("sprinting is faster until stamina is exhausted and resting restores it", () => {
  const start = createRun("basalt");
  const sprint = { forward: 1, sprint: true };
  expect(advance(start, 30, sprint).player.z).toBeLessThan(advance(start, 30, { forward: 1 }).player.z);
  const tired = advance(start, 180, sprint);
  expect(tired.player.stamina).toBe(0);
  expect(advance(tired, 60).player.stamina).toBeGreaterThan(0);
  expect(advance(tired, 360).player.stamina).toBe(start.player.stamina);
});

test("holding E nearby builds mining progress and cracks each Core Vein exactly once", () => {
  let run = advance(createRun("geode"), 180, { mine: true });
  expect(run.progress).toEqual([0, 0, 0, 0]);
  for (const [i, vein] of run.cave.veins.entries()) {
    const player = { ...run.player, x: vein.x, z: vein.z + 2 };
    const mining = advance({ ...run, player }, 60, { mine: true });
    expect(mining.progress[i]).toBe(0.5);
    const paused = advance(mining, 30);
    expect(paused.progress).toEqual(mining.progress);
    run = advance(paused, 90, { mine: true });
    expect(run.progress[i]).toBe(1);
  }
  expect(run.progress).toEqual([1, 1, 1, 1]);
});

test("a mined Core Vein no longer blocks the player or incoming pulses", () => {
  const run = createRun("shale");
  const vein = run.cave.veins[0];
  const near = { ...run, player: { ...run.player, x: vein.x, z: vein.z + 2 } };
  expect(advance(near, 60, { forward: 1 }).player.z).toBeGreaterThan(vein.z);
  const mined = advance(near, 120, { mine: true });
  expect(advance(mined, 60, { forward: 1 }).player.z).toBeLessThan(vein.z);
  expect(advance(mined, 1, { fire: true }).impacts[0].z).toBeLessThan(vein.z);
});

test("a Flare arcs forward, rests, and burns out, with five seconds between throws", () => {
  const start = createRun("quartz");
  // Stay alive for both burnouts without fighting the swarm.
  start.director.phase = "Relax";
  start.director.remaining = 1800;
  const thrown = advance(start, 1, { flare: true });
  const flying = advance(thrown, 12, { flare: true });
  expect(flying.flares[0].z).toBeLessThan(start.player.z);
  expect(flying.flares[0].y).toBeGreaterThan(thrown.flares[0].y);
  const resting = advance(flying, 287, { flare: true });
  expect(resting.flares).toHaveLength(1);
  expect(resting.flares[0].y).toBeLessThan(0.5);
  const charged = advance(resting, 1, { flare: true });
  expect(charged.flares).toHaveLength(2);
  expect(advance(charged, 720).flares).toHaveLength(0);
});

test("the Pulse Carbine hits rock in the aim direction, runs dry and cannot fire during a reload", () => {
  const start = createRun("shale");
  const shot = advance(start, 1, { fire: true, turn: Math.PI });
  expect(shot.weapons.carbine.ammo).toBe(23);
  expect(shot.impacts[0].z).toBeGreaterThan(start.player.z);
  expect(shot.impacts[0].z).toBeLessThan(10);
  const empty = advance(shot, 300, { fire: true });
  expect(empty.weapons.carbine.ammo).toBe(0);
  expect(empty.impacts).toHaveLength(0);
  const loading = advance(empty, 1, { reload: true });
  const waiting = advance(loading, 60, { fire: true });
  expect(waiting.weapons.carbine.ammo).toBe(0);
  expect(waiting.impacts).toHaveLength(0);
  expect(advance(waiting, 30).weapons.carbine.ammo).toBe(24);
});

test("the wheel cycles through every weapon in table order and wraps to the first", () => {
  let run = createRun("mica");
  const first = run.weapon;
  for (const name of Object.keys(weapons)) {
    expect(run.weapon).toBe(name);
    expect(run.weapons[run.weapon].ammo).toBeGreaterThan(0);
    run = stepRun(run, { swapWeapon: true });
  }
  expect(run.weapon).toBe(first);
});

test("swapping to the Scattergun fires a spread and preserves both magazines and reserves", () => {
  const first = advance(createRun("mica"), 1, { fire: true });
  const second = advance(first, 1, { weapon: "scattergun", fire: true });
  expect(second.weapon).toBe("scattergun");
  expect(second.impacts.length).toBeGreaterThan(1);
  expect(second.impacts.some(hit => hit.x < 0)).toBe(true);
  expect(second.impacts.some(hit => hit.x > 0)).toBe(true);
  expect(second.weapons.scattergun.ammo).toBe(5);
  const back = advance(second, 1, { weapon: "carbine", fire: true });
  expect(back.weapons.carbine.ammo).toBe(23); // swapping cannot skip cooldown
  const loading = advance(back, 1, { weapon: "scattergun", reload: true });
  const loaded = advance(loading, 90);
  expect(loaded.weapons.scattergun.ammo).toBe(6);
  expect(loaded.weapons.scattergun.reserve).toBe(second.weapons.scattergun.reserve - 1);
  expect(loaded.weapons.carbine).toMatchObject({ ammo: 23, reserve: first.weapons.carbine.reserve });
});

test("the fourth Core Vein starts a full minute to reach the Drop Pod and freezes the result", () => {
  const run = createRun("quartz");
  const vein = run.cave.veins[0];
  const ready = {
    ...run,
    player: { ...run.player, x: vein.x - 2, z: vein.z },
    progress: [119 / 120, 1, 1, 1],
  };
  const input = { mine: true, forward: 1 };
  expect(advance(ready, 1).extraction).toBeNull();
  const sprint = advance(ready, 1, input);
  expect(sprint.progress).toEqual([1, 1, 1, 1]);
  expect(sprint.extraction).toBe(3600);
  expect(sprint.result).toBeNull();
  // Core Veins sit in outer chambers, so start the escape leg at the entry,
  // which has the straight tunnel to the Drop Pod this sprint follows.
  const atEntry = { ...sprint, player: { ...sprint.player, x: 0, z: 5, yaw: 0 } };
  const escaped = advance(atEntry, 300, { forward: 1, sprint: true });
  expect(escaped.result).toBe("Extracted");
  expect(escaped.extraction).toBeGreaterThan(0);
  expect(advance(escaped, 2, input)).toEqual(escaped);

  const late = advance({ ...sprint, extraction: 2 }, 1);
  expect(late.result).toBeNull();
  const stranded = advance(late, 1);
  expect(stranded.extraction).toBe(0);
  expect(stranded.result).toBe("Left behind");
  expect(advance(stranded, 2, input)).toEqual(stranded);
});

test("the camera stays inside the entry chamber's back wall", { timeout: 15000 }, () => {
  for (let i = 0; i < 100; i++) {
    const seed = String(i);
    const run = advance(createRun(seed), 120, { forward: -1 });
    const mesh = rock(run.cave, seed);
    const ray = new Raycaster(new Vector3(0, eyeHeight, 5), new Vector3(0, 0, 1));
    const [wall] = ray.intersectObject(mesh);
    expect(run.player.z, seed).toBeLessThan(wall.point.z);
  }
});

test("a descending Flare stays outside an unmined Core Vein", () => {
  const run = createRun("quartz");
  const vein = run.cave.veins[0];
  const near = { ...run, player: { ...run.player, x: vein.x, z: vein.z + 1.4 } };
  const thrown = advance(near, 1, { tilt: 1.5, flare: true });
  const [flare] = advance(thrown, 120).flares;
  expect(flare.y > veinHeight || Math.hypot(flare.x - vein.x, flare.z - vein.z) > veinRadius).toBe(true);
});

test("a seeded Runner rushes into melee, breaks the shield and can end an idle Run", () => {
  const start = createRun("quartz");
  const wave = advance(start, 240);
  expect(wave.enemies).toHaveLength(1);
  expect(wave.enemies[0].kind).toBe("Runner");
  expect(wave.player.shield).toBe(start.player.shield);
  expect(advance(start, 240)).toEqual(wave);
  const melee = advance(wave, 210);
  expect(melee.player.shield).toBeLessThan(start.player.shield);
  expect(melee.player.health).toBe(start.player.health);
  expect(melee.director.intensity).toBeGreaterThan(wave.director.intensity);
  expect(advance(wave, 1200).result).toBe("Overrun");
});

test("damage alerts follow the player's facing and clear on a quiet tick", () => {
  const run = createRun("quartz");
  run.enemies.push(createEnemy("Runner", { x: 1, z: 5 }));
  const right = stepRun(run, {});
  expect(right.player.shield).toBe(38);
  expect(right.damagePans).toEqual([1]);
  expect(stepRun(run, { turn: Math.PI }).damagePans).toEqual([-1]);
  expect(stepRun(run, { turn: Math.PI / 2 }).damagePans[0]).toBeCloseTo(0);
  expect(stepRun(right, {}).damagePans).toEqual([]);
});

test("Spitters hold range and launch dodgeable acid that stops on a Core Vein", () => {
  const run = createRun("amber");
  const enemy = createEnemy("Spitter", { x: 0, z: -3 });
  run.enemies.push(enemy);
  const fired = advance(run, 1);
  expect(fired.enemies[0].z).toBe(-3);
  expect(fired.acid).toHaveLength(1);
  expect(fired.player.shield).toBe(run.player.shield);
  expect(advance(fired, 90).player.shield).toBeLessThan(run.player.shield);
  expect(advance(fired, 90, { right: -1 }).player.shield).toBe(run.player.shield);

  const { x, z } = run.cave.veins[0];
  const blocked = advance({ ...fired, acid: [{ ...fired.acid[0], x, z: z - 2, dx: 0, dz: 0.1 }] }, 20);
  expect(blocked.acid).toHaveLength(0);
});

test("acid alerts point to the launch site even after the Spitter is gone", () => {
  const run = createRun("amber");
  run.enemies.push(createEnemy("Spitter", { x: 0, z: -3 }));
  let incoming = stepRun(run, {});
  incoming.enemies = [];
  // Step slightly off the line of flight and turn right before impact.
  incoming.player.x = 0.4;
  incoming.player.yaw = Math.PI / 2;
  for (let i = 0; i < 90 && incoming.acid.length; i++) incoming = stepRun(incoming, {});
  expect(incoming.player.shield).toBe(40);
  expect(incoming.damagePans[0]).toBeCloseTo(-1);
});

test("a Charger signals its rush, commits to a line and recovers after impact", () => {
  const run = createRun("quartz");
  run.enemies.push(createEnemy("Charger", { x: 0, z: -3 }));
  const windup = advance(run, 30);
  expect(windup.enemies[0].z).toBe(-3);
  expect(windup.enemies[0].chargeTarget).toEqual({ x: run.player.x, z: run.player.z });
  const hit = advance(windup, 60);
  expect(hit.player.shield).toBe(22);
  expect(advance(hit, 30).player.shield).toBe(hit.player.shield);
  const sidestep = advance(windup, 60, { right: -1 });
  expect(sidestep.enemies[0].x).toBeCloseTo(0);
  expect(sidestep.player.shield).toBe(run.player.shield);
});

test("a Runner detours around the solid Drop Pod to reach the player", () => {
  const run = createRun("quartz");
  run.player.z = run.cave.pod.z + 4;
  run.enemies.push(createEnemy("Runner", { x: 0, z: run.cave.pod.z - 4 }));
  const attacked = advance(run, 175);
  expect(attacked.player.shield).toBeLessThan(run.player.shield);
});

test("hitstop pauses only the struck Runner while other enemies and acid keep moving", () => {
  const run = createRun("mica");
  run.enemies.push(createEnemy("Runner", { x: 0, z: 2 }), createEnemy("Runner", { x: 2, z: 2 }));
  run.acid.push({ x: -1, z: 2, origin: { x: -1, z: 2 }, damage: 10, dx: 0, dz: 0.1 });
  const hit = stepRun(run, { fire: true });
  const stopped = advance(hit, 2);
  expect(stopped.enemies[0].z).toBe(2);
  expect(stopped.enemies[1].z).toBeGreaterThan(2);
  expect(stopped.acid[0].z).toBeCloseTo(2.3);
  expect(stepRun(stopped, {}).enemies[0].z).toBeGreaterThan(2);
});

test("hits flash and armor resists a close Scattergun blast", () => {
  const run = createRun("mica");
  run.enemies.push(createEnemy("Runner", { x: 0, z: 2 }));
  const hit = advance(run, 1, { fire: true });
  expect(hit.enemies[0].flash).toBeGreaterThan(0);
  expect(hit.enemies[0].health).toBeLessThan(run.enemies[0].health);
  const blast = { weapon: "scattergun", fire: true } as const;
  expect(advance(run, 1, blast).kills).toBe(1);
  const armored = createEnemy("Charger", { x: 0, z: 2 });
  const survivor = advance({ ...run, enemies: [armored] }, 1, blast);
  expect(survivor.kills).toBe(0);
  expect(survivor.enemies[0].health).toBeLessThan(armored.health);
});

test("only close defeats leave health, shield and reserve ammo shards to collect by moving forward", () => {
  const run = createRun("quartz");
  run.player.health = 60;
  run.player.shield = 10;
  const enemy = createEnemy("Runner", { x: 0, z: 2 });
  run.enemies.push(enemy);
  const kill = advance(run, 1, { weapon: "scattergun", fire: true });
  expect(kill.shards).toHaveLength(1);
  expect(kill.player.health).toBe(60);
  expect(kill.player.shield).toBe(10);
  const collected = advance(kill, 35, { forward: 1 });
  expect(collected.shards).toHaveLength(0);
  expect(collected.player).toMatchObject({ health: 75, shield: 25 });
  expect(collected.weapons.carbine.reserve).toBe(80);
  expect(collected.weapons.scattergun.reserve).toBe(20);
  expect(collected.weapons.scattergun.ammo).toBe(5);
  const nearlyFull = { ...kill, player: { ...kill.player, health: 99, shield: 48 } };
  expect(advance(nearlyFull, 35, { forward: 1 }).player).toMatchObject({ health: 100, shield: 50 });
  const distant = advance({ ...run, enemies: [{ ...enemy, z: -4 }] }, 10, { fire: true });
  expect(distant.kills).toBe(1);
  expect(distant.shards).toHaveLength(0);
});

test("a Runner detours even at a grazing angle to the Drop Pod", () => {
  let run = createRun("quartz");
  const { z } = run.cave.pod;
  Object.assign(run.player, { x: 1.8298, z: z - 4 });
  run.enemies.push(createEnemy("Runner", { x: 1.8298, z: z + 0.5 }));
  const shield = run.player.shield;
  for (let i = 0; i < 180; i++) run = stepRun(run, {});
  expect(run.player.shield).toBeLessThan(shield);
});

test("a Charger keeps its whole collider clear of the Drop Pod", () => {
  let run = createRun("quartz");
  const { z } = run.cave.pod;
  Object.assign(run.player, { x: 2, z: z - 4 });
  run.enemies.push(createEnemy("Charger", { x: 2, z: z + 4 }));
  for (let i = 0; i < 90; i++) {
    run = stepRun(run, {});
    const enemy = run.enemies[0];
    expect(clear(run, enemy.x, enemy.z, bodies.Charger.radius)).toBe(true);
  }
});

test("firing forward does not hit an enemy standing behind the player", () => {
  const run = createRun("mica");
  // Player at (0,5), yaw 0 aims toward -z. Enemy behind at z=5.4 (0.4 <= radius 0.52).
  run.enemies.push(createEnemy("Runner", { x: 0, z: 5.4 }));
  const shot = stepRun(run, { fire: true });
  expect(shot.enemies[0].health).toBe(run.enemies[0].health);
});

test("stepRun does not share mining progress with the previous Run", () => {
  const run = createRun("quartz");
  expect(stepRun(run, {}).progress).not.toBe(run.progress);
  const reused = { ...run };
  const stepped = stepRun(reused, {});
  stepped.progress[0] = 0.5;
  expect(run.progress[0]).toBe(0);
  expect(reused.progress[0]).toBe(0);
});

test("Second Wind trades faster stamina drain for recovery near a flare", () => {
  const start = createRun("remix:light");
  const sprint = { forward: 1, sprint: true };
  const tired = advance(start, 10, sprint);
  expect(tired.player.stamina).toBe(start.player.stamina - 20);
  const lit = stepRun(tired, { flare: true });
  expect(stepRun(lit, sprint).player.stamina).toBe(lit.player.stamina + 3);
});
