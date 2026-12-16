import { expect, test } from "vitest";
import { stepsPerSecond } from "../kit/timestep";
import { type Input, type Point, type Run, chooseRelic, pillarRadius, recallable, roundClock, startRun, step } from "./simulation";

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

function finalWave(seed: string): Run {
  return { ...startRun(seed), round: 7, ticks: 1500 };
}

test("a throw follows aim, banks off a wall once, then sticks until recalled", () => {
  const start = { ...startRun("orbit"), pillars: [], player: { x: 650, y: 300 } };
  const thrown = step(start, { aim: right, blade: true });
  expect(thrown.blades[0].x).toBeGreaterThan(650);
  const bank = advance(thrown, 10);
  expect(bank.blades[0].direction.x).toBeLessThan(0);
  const stuck = advance(bank, 80);
  expect(stuck.blades[0]).toMatchObject({ phase: "stuck", x: 10, y: 300 });
  expect(advance(stuck, 5).blades).toEqual(stuck.blades);
  const recalled = step(stuck, { blade: true });
  expect(recalled.blades[0].phase).toBe("return");
  expect(advance(recalled, 42).blades).toEqual([]);
});

test("a recall press is ignored until the blade comes to rest", () => {
  const start = { ...startRun("orbit"), pillars: [], player: { x: 650, y: 300 } };
  const thrown = step(start, { aim: right, blade: true });
  expect(recallable(thrown)).toBe(false);
  const early = step(thrown, { blade: true });
  expect(early).toEqual(step(thrown, {}));
  expect(early.blades[0]).toMatchObject({ phase: "out" });
  expect(early.blades[0].recalled).toBeUndefined();
  const resting = advance(early, 90);
  expect(resting.blades[0].phase).toBe("stuck");
  expect(recallable(resting)).toBe(true);
  expect(step(resting, { blade: true }).blades[0].phase).toBe("return");
});

test("Multi-Blade recalls only once every throw has come to rest", () => {
  const start = { ...startRun("fan rest"), pillars: [], rivals: [], relics: { "Multi-Blade": 1 } };
  const thrown = step(start, { blade: true, aim: up });
  const partial: Run = { ...thrown, blades: [{ ...thrown.blades[0], phase: "stuck" }, thrown.blades[1]] };
  expect(recallable(partial)).toBe(false);
  expect(step(partial, { blade: true }).blades.map(b => b.phase)).toEqual(["stuck", "out"]);
});

test("steering bends the outbound path slightly toward the new aim", () => {
  const start = { ...startRun("curve"), pillars: [] };
  const thrown = step(start, { aim: right, blade: true });
  const bent = advance(thrown, 10, { aim: up }).blades[0];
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
  expect(advance(thrown, 6).blades[0].direction).toEqual({ x: -1, y: 0 });
  expect(advance(thrown, 20).blades[0]).toMatchObject({ phase: "stuck", x: 242 });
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
  const run = finalWave("recall");
  const start: Run = {
    ...run,
    player: { x: 100, y: 240 },
    rivals: [{ ...run.rivals[0], x: 200, y: 240 }],
    pillars: [{ x: 300, y: 190 }],
    blades: [{ x: 500, y: 240, phase: "stuck", bounced: true, direction: right }],
  };
  const won = advance(step(start, { blade: true }), 19);
  expect(won.outcome).toBe("victory");
  expect(won.rivals).toHaveLength(0);
  expect(step(won, { dash: true })).toEqual(won);
});

test("one recall frees a lodged blade when only its edge grazes the pillar", () => {
  // From 42 px out, the line back to the player passes 33.6 px from the pillar center.
  const lodged: Run = {
    ...startRun("graze"),
    player: { x: 282, y: 320 },
    pillars: [{ x: 300, y: 240 }],
    blades: [{ x: 342, y: 240, phase: "stuck", bounced: true, direction: right }],
  };
  expect(advance(step(lodged, { blade: true }), 5).blades).toEqual([]);
});

test("a recalled blade lodges in a pillar instead of slicing the rival sheltered behind it", () => {
  const run = startRun("probe");
  let lodged: Run = {
    ...run,
    player: { x: 60, y: 240 },
    rivals: [{ ...run.rivals[0], x: 200, y: 240, fireIn: 999 }],
    pillars: [{ x: 300, y: 240 }],
    blades: [{ x: 420, y: 240, phase: "stuck", bounced: true, direction: right }],
  };
  lodged = step(lodged, { blade: true });
  for (let i = 0; i < 30; i++) {
    for (const blade of lodged.blades) {
      expect(Math.hypot(blade.x - 300, blade.y - 240)).toBeGreaterThanOrEqual(32);
    }
    lodged = step(lodged, {});
  }
  expect(lodged.blades[0]).toMatchObject({ phase: "stuck", x: 332, y: 240 });
  expect(lodged.rivals).toHaveLength(1);
  expect(step(lodged, { blade: true }).blades).toEqual(lodged.blades);

  const above = advance(lodged, 20, { move: up });
  const clear = advance(above, 80, { move: right });
  expect(advance(step(clear, { blade: true }), 4).blades).toEqual([]);
});

test("a stuck blade is safe until it starts moving again", () => {
  const run = startRun("still");
  const start: Run = {
    ...run,
    blades: [{ x: 360, y: 72, phase: "stuck", bounced: true, direction: right }],
  };
  expect(step(start, {}).rivals).toHaveLength(3);
  expect(step(start, { blade: true }).rivals).toHaveLength(2);
});

test("movement slides up to solid cover, and a recalled blade homes to the moving player", () => {
  const run = { ...startRun("cover"), player: { x: 120, y: 180 }, pillars: [{ x: 260, y: 180 }] };
  const thrown = advance(step(run, { blade: true, aim: up }), 10, { move: right });
  expect(thrown.player.x).toBeGreaterThan(120);
  const resting = advance(thrown, 50);
  expect(resting.blades[0].phase).toBe("stuck");
  const caught = advance(step(resting, { blade: true }), 30, { move: right });
  expect(caught.player).toEqual({ x: 212, y: 180 });
  expect(caught.blades).toEqual([]);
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
  const start = step({ ...startRun("parry"), shields: 0 }, { dash: true, move: up });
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
  const run = finalWave("counter");
  const next = step({
    ...run,
    rivals: [{ ...run.rivals[0], x: 360, y: 240 }],
    shots: [{ x: 360, y: 370, direction: { x: 0, y: 1 }, parried: false }],
  }, { dash: true });
  expect(next.deflections).toBe(1);
  expect(advance(next, 14)).toMatchObject({ outcome: "victory", kills: 1 });
});

test("rivals close on the player, telegraph their aim, then punish standing still", () => {
  const run = { ...startRun("warning"), shields: 0 };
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
  const run = finalWave("graze");
  const start: Run = {
    ...run,
    player: { x: 100, y: 240 },
    rivals: [{ ...run.rivals[2], x: 230, y: 266.5 }],
    blades: [{ x: 219, y: 240, direction: right, phase: "out", bounced: false }],
  };
  expect(step(start, { aim: right }).outcome).toBe("victory");
});

test.each([[100, 91], [104, 90.25]])("a glancing throw from (%i, %f) banks away at first contact", (x, y) => {
  const start = { ...startRun("glance"), player: { x, y }, pillars: [{ x: 170, y: 132 }] };
  const thrown = step(start, { aim: right, blade: true });
  const run = advance(thrown, 5, { aim: right });
  expect(run.blades[0].bounced).toBe(true);
  expect(run.blades[0].direction.y).toBeLessThan(0);
});

test("the final catch can slice a rival before their throw leaves", () => {
  const run = finalWave("last tick");
  const next = step({
    ...run,
    blades: [{ x: 360, y: 388, direction: { x: 0, y: 1 }, phase: "return", bounced: true }],
    rivals: [{ ...run.rivals[0], x: 360, y: 370, target: run.player, fireIn: 1 }],
  }, {});
  expect(next.blades).toEqual([]);
  expect(next.shots).toEqual([]);
  expect(next.outcome).toBe("victory");
});

test("Frost Trail slows rivals crossing a recent Dash, more per stack, then melts", () => {
  const run = startRun("frost");
  const trail = advance(step({ ...run, relics: { "Frost Trail": 1 } }, { dash: true }), 10);
  const rival = { ...run.rivals[0], x: 360, y: 340 };
  function distance(level: number, state: Run) {
    const next = step({ ...state, rivals: [rival], relics: { "Frost Trail": level } }, {});
    return Math.hypot(next.rivals[0].x - rival.x, next.rivals[0].y - rival.y);
  }
  expect(distance(1, trail)).toBeLessThan(distance(1, run));
  expect(distance(2, trail)).toBeLessThan(distance(1, trail));
  expect(distance(2, advance(trail, 60))).toBeCloseTo(distance(1, run));
});

test("Blink-to-Blade lands at the lead blade, skipping pits en route with a stacking slice", () => {
  const run = startRun("blink");
  const start: Run = {
    ...run, pillars: [], pits: [{ x: 360, y: 300 }],
    rivals: [{ ...run.rivals[0], x: 430, y: 180, fireIn: 25 }],
    blades: [{ x: 360, y: 180, direction: up, phase: "stuck", bounced: true }],
  };
  const blink = (level: number) => step({ ...start, relics: { "Blink-to-Blade": level } }, { dash: true });
  expect(blink(1).kills).toBe(0);
  expect(blink(2)).toMatchObject({ player: { x: 360, y: 180 }, outcome: null, kills: 1, blades: [] });
  expect(blink(2).cooldown).toBeGreaterThan(0);
});

test("Explosive Recall detonates once per throw with a wider blast per stack", () => {
  const run = startRun("detonate");
  const target = { ...run.rivals[0], x: 460, y: 240, fireIn: 30 };
  const start: Run = {
    ...run, rivals: [target], pillars: [],
    blades: [{ x: 360, y: 240, direction: up, phase: "stuck", bounced: true }],
  };
  const recall = (level: number) => step({ ...start, relics: { "Explosive Recall": level } }, { blade: true });
  expect(recall(1).kills).toBe(0);
  const hit = recall(2);
  expect(hit.kills).toBe(1);
  expect(step({ ...hit, rivals: [target] }, { blade: true }).kills).toBe(1);
});

test("Giant Blade widens the cutting edge per stack without enlarging incoming shots", () => {
  const run = startRun("reach");
  const rival = { ...run.rivals[0], x: 395, y: 370, fireIn: 30 };
  function cut(level: number) {
    const start = {
      ...run, rivals: [rival], relics: { "Giant Blade": level },
      shots: [{ x: 395, y: 405, parried: false, direction: up }],
    };
    return advance(step(start, { blade: true }), 3);
  }
  expect(cut(0).kills).toBe(0);
  expect(cut(1).kills).toBe(0);
  expect(cut(2)).toMatchObject({ kills: 1, outcome: null });
});

test("the opening shield blocks one hit and expires before round two", () => {
  const run = startRun("practice");
  const shot = { ...run.player, parried: false, direction: up };
  const saved = step({ ...run, shots: [shot] }, {});
  expect(saved).toMatchObject({ outcome: null, shields: 0 });
  expect(step({ ...saved, shots: [shot] }, {}).outcome).toBe("defeat");
  expect(chooseRelic({ ...run, draft: ["Frost Trail"] }, "Frost Trail").shields).toBe(0);
});

test("Guard Shield refreshes each round and absorbs one rival blade per stack, never pits", () => {
  const run = startRun("guard");
  const draft: Run = { ...run, draft: ["Guard Shield"], relics: { "Guard Shield": 1 } };
  const guarded = chooseRelic(draft, "Guard Shield");
  const shot = { ...guarded.player, parried: false, direction: up };
  const saved = step({ ...guarded, shots: [shot, shot] }, {});
  expect(saved).toMatchObject({ outcome: null, shields: 0, deflections: 0 });
  expect(step({ ...saved, shots: [shot] }, {}).outcome).toBe("defeat");
  expect(step({ ...guarded, player: guarded.pits[0] }, {}).outcome).toBe("defeat");
  expect(chooseRelic({ ...saved, draft: ["Frost Trail"] }, "Frost Trail").shields).toBe(2);
});

test("Multi-Blade stacks extra throws that fan out, strike independently and recall together", () => {
  const run = startRun("fan");
  const start = {
    ...run, pillars: [], relics: { "Multi-Blade": 2 },
    rivals: [310, 360, 410].map((x, i) => ({ ...run.rivals[i], x, y: 205, fireIn: 25 })),
  };
  const flying = advance(step(start, { blade: true }), 16);
  expect(flying.blades).toHaveLength(3);
  expect(flying.kills).toBe(3);
  const resting = advance(flying, 60);
  expect(resting.blades.map(blade => blade.phase)).toEqual(["stuck", "stuck", "stuck"]);
  expect(advance(step(resting, { blade: true }), 30).blades).toEqual([]);
});

test("one recall brings back both Multi-Blade throws when their lines clear the pillar bodies", () => {
  const run = { ...startRun("starfall"), relics: { "Multi-Blade": 1 } };
  // The lead blade banks off the top wall and lodges on the upper-left pillar.
  const thrown = step(run, { blade: true, aim: { x: -80, y: -380 } });
  const lodged = advance(thrown, 89);
  expect(lodged.blades).toHaveLength(2);
  expect(lodged.blades[0].phase).toBe("stuck");
  expect(advance(step(lodged, { blade: true }), 40).blades).toEqual([]);
});

function blocksRecall(pillar: Point, blade: Point, player: Point) {
  // Check the closest point on the return line, independent of the flight ticks.
  const x = player.x - blade.x;
  const y = player.y - blade.y;
  const t = ((pillar.x - blade.x) * x + (pillar.y - blade.y) * y) / (x * x + y * y);
  return t > 0 && t < 1 && Math.hypot(blade.x + t * x - pillar.x, blade.y + t * y - pillar.y) <= pillarRadius;
}

test("only pillar bodies block Multi-Blade after four seconds of recalls across seeded arenas", () => {
  const arenas = 150;
  let blocked = 0;
  for (let i = 0; i < arenas; i++) {
    const arena = { ...startRun(`recall-${i}`), rivals: [], relics: { "Multi-Blade": 1 } };
    const angle = 2 * Math.PI * i / arenas;
    const aim = { x: Math.cos(angle), y: Math.sin(angle) };
    let run = advance(step(arena, { blade: true, aim }), 49);
    for (let tick = 0; tick < 4 * stepsPerSecond && run.blades.length; tick++) {
      run = step(run, { blade: tick % 6 === 0 });
    }
    for (const blade of run.blades) {
      expect(run.pillars.some(p => blocksRecall(p, blade, run.player)), run.seed).toBe(true);
      blocked++;
    }
  }
  expect(blocked).toBeGreaterThan(0);
});

test("the overtime ring shrinks after 30s, clearing stragglers and closing by 45s", () => {
  const run = startRun("pressure");
  const rival = { ...run.rivals[0], x: 50, y: 240 };
  const player = { x: 360, y: 240 };
  const cornered = { ...run, player, rivals: [rival] };
  expect(step({ ...cornered, ticks: 1800 }, {}).rivals).toHaveLength(1);
  expect(step({ ...cornered, ticks: 2250 }, {}).draft).toHaveLength(3);
  expect(step({ ...run, player: rival, ticks: 2250 }, {}).outcome).toBe("defeat");
  expect(step({ ...cornered, ticks: 2699 }, {}).outcome).toBe("defeat");
});

test("fatal pits take either fighter without awarding a kill", () => {
  const run = startRun("fall");
  expect(run.pits).not.toEqual(startRun("rise").pits);
  const pit = run.pits[0];
  expect(step({ ...run, player: pit }, {}).outcome).toBe("defeat");
  const fallen = step({ ...run, rivals: [{ ...run.rivals[0], ...pit }] }, {});
  expect(fallen.rivals).toHaveLength(0);
  expect(fallen.kills).toBe(0);
});

test("a Dash-Slice crosses a pit, but a dash that ends in one still falls", () => {
  const run = startRun("leap");
  const clear: Run = { ...run, pillars: [], ice: [], rivals: [{ ...run.rivals[0], x: 360, y: 120, fireIn: 600 }] };
  const dashFrom = (x: number, pit: number) => {
    let next = step({ ...clear, player: { x, y: 240 }, pits: [{ x: pit, y: 240 }] }, { dash: true, move: { x: 1, y: 0 } });
    for (let i = 0; i < 20 && !next.outcome; i++) next = step(next, {});
    return next;
  };
  const crossed = dashFrom(280, 340);
  expect(crossed.outcome).toBeNull();
  expect(crossed.player.x).toBeGreaterThan(340 + 27);
  const landed = dashFrom(280, 400);
  expect(landed).toMatchObject({ outcome: "defeat", cause: "pit" });
});

test("seeded ice carries momentum after release while bare stone stops immediately", () => {
  const run = startRun("glacier");
  expect(run.ice).not.toEqual(startRun("thaw").ice);
  const start = { ...run, player: run.ice[0] };
  const sliding = advance(start, 4, { move: right });
  expect(step(sliding, {}).player.x).toBeGreaterThan(sliding.player.x);
  expect(step({ ...sliding, ice: [] }, {}).player).toEqual(sliding.player);
});

test("reinforcements arrive before 25s, faster and in larger waves in late rounds", () => {
  const empty = { ...startRun("swell"), rivals: [] };
  expect(roundClock(advance(empty, 180))).toEqual({ phase: "nextWave", seconds: 2 });
  expect(roundClock({ ...empty, ticks: 1440 })).toEqual({ phase: "hold", seconds: 1 });
  const opening = advance(empty, 300);
  expect(opening.rivals).toHaveLength(1);
  expect(opening.draft).toEqual([]);
  expect(advance({ ...empty, round: 7 }, 300).rivals.length).toBeGreaterThan(1);
  expect(step({ ...empty, ticks: 1499 }, {}).draft).toHaveLength(3);
});

test("a Seed fixes all seven escalating arenas and six drafts before victory", () => {
  function play(seed: string) {
    let run = startRun(seed);
    const arenas = [];
    const drafts = [];
    let firstShot = Infinity;
    for (let round = 1; round <= 7; round++) {
      expect(run.round).toBe(round);
      expect(run.ticks).toBe(0);
      expect(run.rivals[0].fireIn).toBeLessThan(firstShot);
      firstShot = run.rivals[0].fireIn;
      const { pillars, ice, pits, rivals } = run;
      arenas.push({ pillars, ice, pits, rivals });
      // Stage the last rival on the throw line just as reinforcements end.
      const last = { ...run.rivals[0], x: 360, y: 375 };
      run = step({ ...run, ticks: 1499, rivals: [last] }, { blade: true });
      expect(run.kills).toBe(round);
      expect(step(run, { dash: true })).toEqual(run);
      if (round === 7) break;
      expect(run.outcome).toBeNull();
      expect(run.draft).toHaveLength(3);
      expect(new Set(run.draft).size).toBe(3);
      drafts.push(run.draft);
      run = chooseRelic(run, run.draft[0]);
      expect(run.draft).toEqual([]);
      expect(Object.values(run.relics).reduce((sum, level) => sum + level, 0)).toBe(round);
    }
    expect(run.outcome).toBe("victory");
    expect(run.draft).toEqual([]);
    return { arenas, drafts };
  }
  const first = play("starfall");
  expect(play("starfall")).toEqual(first);
  const other = play("eclipse");
  expect(other.arenas).not.toEqual(first.arenas);
  expect(other.drafts).not.toEqual(first.drafts);
});

test("Fireworks starts with a recall combo and rewards parries with shields", () => {
  const run = startRun("remix:sky");
  expect(run.relics).toEqual({ "Multi-Blade": 1, "Explosive Recall": 1 });
  const shot = { x: run.player.x, y: run.player.y - 32, direction: { x: 0, y: 1 }, parried: false };
  const next = step({ ...run, shots: [shot] }, { dash: true, move: up });
  expect(next).toMatchObject({ deflections: 1, shields: 1 });
});
