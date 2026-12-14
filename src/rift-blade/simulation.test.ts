import { expect, test } from "vitest";
import { type Input, type Run, startRun, step } from "./simulation";

test("a Seed fixes the four pillars and rival spawns, leaving the player clear", () => {
  const run = startRun("starfall");
  expect(startRun("starfall")).toEqual(run);
  expect(startRun("eclipse").pillars).not.toEqual(run.pillars);
  expect(run.pillars).toHaveLength(4);
  expect(run.rivals).toHaveLength(3);
  for (const fighter of [run.player, ...run.rivals]) {
    for (const pillar of run.pillars) {
      expect(Math.hypot(fighter.x - pillar.x, fighter.y - pillar.y)).toBeGreaterThan(50);
    }
  }
});

const right = { x: 1, y: 0 };
const up = { x: 0, y: -1 };

function advance(run: Run, ticks: number, input: Input = {}) {
  for (let i = 0; i < ticks; i++) run = step(run, input);
  return run;
}

test("a throw follows aim, banks off a wall once, then sticks until recalled", () => {
  const start = { ...startRun("orbit"), pillars: [], player: { x: 650, y: 300 } };
  const thrown = step(start, { aim: right, blade: true });
  expect(thrown.blade?.x).toBeGreaterThan(650);
  const bank = advance(thrown, 10);
  expect(bank.blade?.direction.x).toBeLessThan(0);
  const stuck = advance(bank, 80);
  expect(stuck.blade).toMatchObject({ phase: "stuck", x: 10, y: 300 });
  expect(advance(stuck, 5).blade).toEqual(stuck.blade);
  const recalled = step(stuck, { blade: true });
  expect(recalled.blade?.phase).toBe("return");
  expect(advance(recalled, 42).blade).toBeNull();
});

test("steering bends the outbound path slightly toward the new aim", () => {
  const start = { ...startRun("curve"), pillars: [] };
  const thrown = step(start, { aim: right, blade: true });
  const bent = advance(thrown, 10, { aim: up }).blade!;
  expect(bent.x).toBeGreaterThan(start.player.x + 120);
  expect(bent.y).toBeLessThan(start.player.y - 2);
  expect(bent.y).toBeGreaterThan(start.player.y - 24);
});

test("a pillar banks the blade and a second pillar lodges it at the edge", () => {
  const start = {
    ...startRun("pinball"),
    player: { x: 300, y: 250 },
    pillars: [{ x: 400, y: 250 }, { x: 200, y: 250 }],
  };
  const thrown = step(start, { aim: right, blade: true });
  expect(advance(thrown, 6).blade?.direction).toEqual({ x: -1, y: 0 });
  expect(advance(thrown, 20).blade).toMatchObject({ phase: "stuck", x: 242 });
});

test("one throw can slice two rivals, missing a third just outside the hitbox", () => {
  const run = startRun("cleave");
  const start = {
    ...run, pillars: [], player: { x: 100, y: 240 },
    rivals: run.rivals.map((rival, i) => ({
      ...rival, x: 140 + i * 45, y: i === 2 ? 282 : 240,
    })),
  };
  const hit = advance(step(start, { blade: true, aim: right }), 11);
  expect(hit.rivals).toHaveLength(1);
  expect(hit.rivals[0].y).toBeGreaterThan(266);
  expect(hit.outcome).toBeNull();
});

test("recall slices on return and freezes a victory on the last hit", () => {
  const run = startRun("recall");
  const start: Run = {
    ...run,
    player: { x: 100, y: 240 },
    rivals: [{ ...run.rivals[0], x: 200, y: 240 }],
    pillars: [{ x: 300, y: 190 }],
    blade: { x: 500, y: 240, phase: "stuck", bounced: true, direction: right },
  };
  const won = advance(step(start, { blade: true }), 19);
  expect(won.outcome).toBe("victory");
  expect(won.rivals).toHaveLength(0);
  expect(step(won, { dash: true })).toEqual(won);
});

test("a recalled blade lodges in a pillar instead of slicing the rival sheltered behind it", () => {
  const run = startRun("probe");
  let lodged: Run = {
    ...run,
    player: { x: 60, y: 240 },
    rivals: [{ ...run.rivals[0], x: 200, y: 240, fireIn: 999 }],
    pillars: [{ x: 300, y: 240 }],
    blade: { x: 420, y: 240, phase: "stuck", bounced: true, direction: right },
  };
  lodged = step(lodged, { blade: true });
  for (let i = 0; i < 30; i++) {
    if (lodged.blade) {
      expect(Math.hypot(lodged.blade.x - 300, lodged.blade.y - 240)).toBeGreaterThanOrEqual(42);
    }
    lodged = step(lodged, {});
  }
  expect(lodged.blade).toMatchObject({ phase: "stuck", x: 342, y: 240 });
  expect(lodged.rivals).toHaveLength(1);
});

test("a stuck blade is safe until it starts moving again", () => {
  const run = startRun("still");
  const start: Run = {
    ...run,
    blade: { x: 360, y: 72, phase: "stuck", bounced: true, direction: right },
  };
  expect(step(start, {}).rivals).toHaveLength(3);
  expect(step(start, { blade: true }).rivals).toHaveLength(2);
});

test("movement slides up to solid cover, and a recalled blade homes to the moving player", () => {
  const run = { ...startRun("cover"), player: { x: 120, y: 180 }, pillars: [{ x: 260, y: 180 }] };
  const thrown = advance(step(run, { blade: true, aim: up }), 10, { move: right });
  expect(thrown.player.x).toBeGreaterThan(120);
  const caught = advance(step(thrown, { blade: true }), 30, { move: right });
  expect(caught.player).toEqual({ x: 212, y: 180 });
  expect(caught.blade).toBeNull();
  expect(run.player.x).toBe(120);
});

test("Dash-Slice commits to a ten-tick burst, cuts on contact and must recharge", () => {
  const run = startRun("burst");
  const start = { ...run, rivals: [{ ...run.rivals[0], x: 360, y: 312 }, run.rivals[1]] };
  const first = step(start, { dash: true, aim: right, move: up });
  const burst = advance(first, 9, { aim: right });
  expect(burst.player).toEqual({ x: 360, y: 285 });
  expect(burst.rivals).toHaveLength(1);
  expect(step(burst, { dash: true }).player).toEqual(burst.player);
  const recharged = advance(burst, 60);
  expect(step(recharged, { dash: true }).player.x).toBeGreaterThan(360);
});

test("Dash-Slice deflects on tick five, but the same hit on tick six ends the Run", () => {
  const start = step(startRun("parry"), { dash: true, move: up });
  function intercept(previous: Run) {
    const shot = { x: previous.player.x, y: previous.player.y - 32, direction: { x: 0, y: 1 }, parried: false };
    return step({ ...previous, shots: [shot] }, {});
  }
  const parry = intercept(advance(start, 3));
  expect(parry.outcome).toBeNull();
  expect(parry.shots[0].parried).toBe(true);
  expect(parry.shots[0].direction.y).toBe(-1);

  const late = intercept(advance(start, 4));
  expect(late.outcome).toBe("defeat");
  expect(step(late, { blade: true })).toEqual(late);
});

test("a deflected blade can finish the last rival", () => {
  const run = startRun("counter");
  const next = step({
    ...run,
    rivals: [{ ...run.rivals[0], x: 360, y: 240 }],
    shots: [{ x: 360, y: 370, direction: { x: 0, y: 1 }, parried: false }],
  }, { dash: true });
  expect(advance(next, 12).outcome).toBe("victory");
});

test("rivals close on the player, telegraph their aim, then punish standing still", () => {
  const run = startRun("warning");
  const start = { ...run, rivals: [run.rivals[0]] };
  const warning = advance(start, 100);
  expect(warning.rivals[0].y).toBeGreaterThan(start.rivals[0].y);
  expect(warning.rivals[0].target).toEqual(start.player);
  const dodge = advance(warning, 110, { move: right });
  expect(dodge.outcome).toBeNull();
  expect(advance(warning, 110).outcome).toBe("defeat");
});

test("the same Seed and input stream reproduce every tick, including rival shots", () => {
  const inputs: Input[] = Array.from({ length: 240 }, (_, tick) => ({
    move: tick < 45 ? right : undefined,
    aim: up,
    blade: tick === 35 || tick === 82,
    dash: tick === 156,
  }));
  function replay() {
    let run = startRun("mirror");
    return inputs.map(input => run = step(run, input));
  }
  const first = replay();
  expect(first.some(run => run.shots.length)).toBe(true);
  expect(replay()).toEqual(first);
});

test("a rival moving into the edge of the blade during a tick is hit", () => {
  const run = startRun("graze");
  const start: Run = {
    ...run,
    player: { x: 100, y: 240 },
    rivals: [{ ...run.rivals[2], x: 230, y: 266.5 }],
    blade: { x: 219, y: 240, direction: right, phase: "out", bounced: false },
  };
  expect(step(start, { aim: right }).outcome).toBe("victory");
});

test.each([[100, 91], [104, 90.25]])("a glancing throw from (%i, %f) banks away at first contact", (x, y) => {
  const start = { ...startRun("glance"), player: { x, y }, pillars: [{ x: 170, y: 132 }] };
  const thrown = step(start, { aim: right, blade: true });
  const run = advance(thrown, 5, { aim: right });
  expect(run.blade?.bounced).toBe(true);
  expect(run.blade!.direction.y).toBeLessThan(0);
});

test("the final catch can slice a rival before their throw leaves", () => {
  const run = startRun("last tick");
  const next = step({
    ...run,
    blade: { x: 360, y: 388, direction: { x: 0, y: 1 }, phase: "return", bounced: true },
    rivals: [{ ...run.rivals[0], x: 360, y: 370, target: run.player, fireIn: 1 }],
  }, {});
  expect(next.blade).toBeNull();
  expect(next.shots).toEqual([]);
  expect(next.outcome).toBe("victory");
});
