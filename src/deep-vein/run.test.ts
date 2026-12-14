import { expect, test } from "vitest";
import { Raycaster, Vector3 } from "three";
import { rock } from "./geometry";
import { veinHeight, veinRadius } from "./cavern";
import { createRun, stepRun, eyeHeight, type Input } from "./run";

function advance(run: ReturnType<typeof createRun>, ticks: number, input: Input = {}) {
  for (let i = 0; i < ticks; i++) run = stepRun(run, input, 1 / 60);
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
  expect(advance(mined, 1, { fire: true }).impact!.z).toBeLessThan(vein.z);
});

test("a Flare arcs forward, rests, and burns out, with five seconds between throws", () => {
  const start = createRun("quartz");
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
  expect(shot.ammo).toBe(start.ammo - 1);
  expect(shot.impact!.z).toBeGreaterThan(start.player.z);
  expect(shot.impact!.z).toBeLessThan(10);
  const empty = advance(shot, 300, { fire: true });
  expect(empty.ammo).toBe(0);
  expect(empty.impact).toBeNull();
  const loading = advance(empty, 1, { reload: true });
  const waiting = advance(loading, 60, { fire: true });
  expect(waiting.ammo).toBe(0);
  expect(waiting.impact).toBeNull();
  expect(advance(waiting, 30).ammo).toBe(start.ammo);
});

test("a completed Run stays fixed across extra ticks in the same frame", () => {
  const run = createRun("quartz");
  const vein = run.cave.veins[0];
  const ready = {
    ...run,
    player: { ...run.player, x: vein.x, z: vein.z + 2 },
    progress: [119 / 120, 1, 1, 1],
  };
  const input = { mine: true, forward: 1 };
  const finished = advance(ready, 1, input);
  expect(finished.progress).toEqual([1, 1, 1, 1]);
  expect(advance(ready, 2, input)).toEqual(finished);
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
  const near = { ...run, player: { ...run.player, x: 2.5, z: 1.4 } };
  const thrown = advance(near, 1, { tilt: 1.5, flare: true });
  const [flare] = advance(thrown, 120).flares;
  expect(flare.y > veinHeight || Math.hypot(flare.x - 2.5, flare.z) > veinRadius).toBe(true);
});

test("stepRun does not share mining progress with the previous Run", () => {
  const run = createRun("quartz");
  expect(stepRun(run, {}, 1 / 60).progress).not.toBe(run.progress);
  const reused = { ...run };
  const stepped = stepRun(reused, {}, 1 / 60);
  stepped.progress[0] = 0.5;
  expect(run.progress[0]).toBe(0);
  expect(reused.progress[0]).toBe(0);
});
