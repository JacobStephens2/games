import { expect, test } from "vitest";
import { stepsPerSecond } from "../kit/timestep";
import { advanceRun, createRun, type Perk, type Run } from "./simulation";
import { createRunClock } from "./clock";

const dt = 1 / stepsPerSecond;

test("a bent Crack takes a 17% Chunk and awards 17 points per Golden Fish", () => {
  const run = advanceRun(createRun("first snow"), dt, [
    { type: "start", x: -5, y: 22 },
    { type: "move", x: 0, y: 22 },
    { type: "move", x: 50, y: 12 },
    { type: "release", x: 100, y: 22 },
  ]);
  expect(run).toMatchObject({ cleared: 17, biggestSlice: 17, score: 68, fishCaught: 4, crack: null });
  expect(run.fish).toHaveLength(3);
});

function across(run: Run, y: number) {
  return advanceRun(run, dt, [{ type: "start", x: -5, y }, { type: "release", x: 105, y }]);
}

function ticks(run: Run, count: number) {
  for (let i = 0; i < count; i++) run = advanceRun(run, dt);
  return run;
}

test("a patrolling Pike breaks a waiting Crack once and hitstop freezes the Pond for 11 ticks", () => {
  const pond = across(createRun("first snow"), 20);
  let drawing = advanceRun(pond, dt, [
    { type: "start", x: 55, y: 10 }, { type: "move", x: 55, y: 51 },
  ]);
  expect(drawing.crack).not.toBeNull();
  for (let i = 0; i < 60 && drawing.crack; i++) drawing = advanceRun(drawing, dt);
  expect(drawing).toMatchObject({ lives: 2, hitstop: 11, crack: null, cleared: 20, score: 80 });
  const frozen = ticks(across(drawing, 40), 10);
  expect(frozen.predators).toEqual(drawing.predators);
  expect(frozen.cleared).toBe(20);
  expect(advanceRun(frozen, dt).predators).not.toEqual(frozen.predators);
});

test("a Chunk traps the Pike inside it and the remaining Pike turn at the new snow bank", () => {
  const run = advanceRun(createRun("first snow"), dt, [
    { type: "start", x: 0, y: 80 }, { type: "move", x: 2, y: 60 },
    { type: "release", x: 100, y: 60 },
  ]);
  expect(run).toMatchObject({ cleared: 39.8, score: 219, pikeTrapped: 1 });
  expect(run.predators).toHaveLength(1);
  let narrow = advanceRun(run, dt, [
    { type: "start", x: 40, y: -1 }, { type: "release", x: 40, y: 91 },
  ]);
  expect(narrow.cleared).toBe(64);
  for (let i = 0; i < 180; i++) {
    narrow = advanceRun(narrow, dt);
    expect(narrow.predators[0].x).toBeGreaterThan(40);
  }
});

function clear(pond: Run) {
  const cuts = pond.pondNumber === 3 ? [20, 42, 64, 80] : [20, 40, 60, 80];
  return cuts.reduce(across, pond);
}

test("80% pauses the Run for one of three Pond Perks, then two tougher Ponds lead to Victory", () => {
  const start = createRun("first snow");
  expect(start.predators.map(predator => predator.kind)).toEqual(["Pike", "Pike"]);
  const draft = clear(start);
  expect(draft).toMatchObject({ phase: "draft", cleared: 80, pondsCleared: 1 });
  expect(ticks(across(draft, 90), 60)).toEqual(draft);
  const second = advanceRun(draft, dt, [{ type: "choose", perk: "Golden Lure" }]);
  expect(second).toMatchObject({ pondNumber: 2, phase: "playing", cleared: 0, lives: 3, score: draft.score });
  expect(second.predators.map(predator => predator.kind)).toEqual(["Pike", "Pike", "Muskie"]);
  expect(across(second, 20).score - draft.score).toBe(120); // 2 × 150 × 20%, doubled
  const third = advanceRun(clear(second), dt, [{ type: "choose", perk: "Safe Anchor" }]);
  expect(third.perks).toEqual(["Golden Lure", "Safe Anchor"]);
  expect(third.predators.map(predator => predator.kind)).toEqual(["Pike", "Pike", "Pike", "Muskie"]);
  const won = clear(third);
  expect(won).toMatchObject({ phase: "victory", pondsCleared: 3, muskieTrapped: 1 });
  expect(across(won, 92)).toEqual(won);
});

function secondPond(perk: Perk) {
  return advanceRun(clear(createRun("first snow")), dt, [{ type: "choose", perk }]);
}

test("Safe Anchor absorbs one broken Crack in each remaining Pond, then lives carry over", () => {
  const pond = secondPond("Safe Anchor");
  const hit = (run: Run) => ticks(across(run, run.predators.at(-1)!.y), 11);
  const safe = hit(pond);
  expect(safe).toMatchObject({ lives: 3, notice: "saved", cleared: 0 });
  const broken = hit(safe);
  expect(broken).toMatchObject({ lives: 2, notice: "broken" });
  const third = advanceRun(clear(broken), dt, [{ type: "choose", perk: "Golden Lure" }]);
  expect(hit(third)).toMatchObject({ lives: 2, notice: "saved" });
  expect(hit(hit(hit(third)))).toMatchObject({ lives: 0, phase: "defeat" });
});

test("Cold Snap slows both patrols by 20%, but only the Muskie signals and dashes", () => {
  const normal = secondPond("Golden Lure");
  const cold = secondPond("Cold Snap");
  function distance(run: Run, index: number) {
    return Math.abs(advanceRun(run, dt).predators[index].x - run.predators[index].x);
  }
  for (const index of [0, 2]) {
    expect(distance(cold, index)).toBeCloseTo(0.8 * distance(normal, index));
  }
  const warning = ticks(cold, 100);
  expect(warning.predators[2].motion).toBe("warning");
  const dash = ticks(cold, 123);
  expect(dash.predators[2].motion).toBe("dash");
  expect(distance(dash, 2)).toBeCloseTo(3 * distance(cold, 2));
  expect(distance(dash, 0)).toBeCloseTo(distance(cold, 0));
  expect(ticks(cold, 150).predators[2].motion).toBe("patrol");
});

test("timestamped cuts, a Pike hit and hitstop replay identically across refresh rates", () => {
  function replay(hz: number) {
    const advance = createRunClock("first snow", 0);
    for (let frame = 1; frame <= hz; frame++) {
      const start = (frame - 1) * 1000 / hz;
      const end = frame * 1000 / hz;
      for (const [time, input] of [
        [9, { type: "start", x: -2, y: 20 }],
        [26, { type: "release", x: 105, y: 20 }],
        [72, { type: "start", x: 55, y: 10 }],
        [140, { type: "move", x: 55, y: 51 }],
        [850, { type: "release", x: 55, y: 105 }],
      ] as const) {
        if (time > start && time <= end) advance(time, input);
      }
      advance(end);
    }
    return advance(1000);
  }
  const reference = replay(60);
  expect(reference).toMatchObject({ score: 80, cleared: 20, lives: 2, tick: 49 });
  for (const hz of [30, 120, 144]) expect(replay(hz)).toEqual(reference);
});

test("a Pike turning between samples can break a cut missed by both endpoints", () => {
  const pond = createRun("first snow");
  // At 36 units/s the center goes from 97.9 to 98.2 and back in one tick.
  // The radius of 1.8 reaches 99.9 only during that turn.
  const pike = { ...pond.predators[0], x: 97.9, direction: 1, speed: 36 };
  const hit = advanceRun({ ...pond, predators: [pike] }, dt, [
    { type: "start", x: 99.9, y: -1 }, { type: "release", x: 99.9, y: 101 },
  ]);
  expect(hit).toMatchObject({ lives: 2, cleared: 0, crack: null });
});

test("a release crossing a snow bank finishes at the first exit", () => {
  const notch = advanceRun(createRun("first snow"), dt, [
    { type: "start", x: 40, y: -1 },
    { type: "move", x: 40, y: 20 },
    { type: "move", x: 60, y: 20 },
    { type: "release", x: 60, y: -1 },
  ]);
  expect(notch.cleared).toBe(4);
  const finish = advanceRun(notch, dt, [
    { type: "start", x: -1, y: 10 },
    { type: "release", x: 80, y: 10 },
  ]);
  expect(finish.cleared).toBe(8);
});

test("the final segment can hit a Pike before lifting on ice", () => {
  const pond = createRun("first snow");
  const { y } = pond.predators[0];
  const hit = advanceRun(pond, dt, [
    { type: "start", x: -1, y },
    { type: "release", x: 95, y },
  ]);
  expect(hit).toMatchObject({ lives: 2, notice: "broken" });
});

test("coalesced samples cannot advance more than one clamped frame", () => {
  const idle = createRunClock("first snow", 0);
  const drag = createRunClock("first snow", 0);
  drag(0, { type: "start", x: -3, y: 10 });
  for (let t = 100; t < 1000; t += 100) {
    drag(t, { type: "move", x: -3, y: 10 + t / 100 });
  }
  const reference = idle(1000);
  expect(reference.tick).toBe(15);
  expect(drag(1000).tick).toBe(reference.tick);
});

test("a coalesced move uses its sample time across refresh rates", () => {
  function play(hz: number) {
    const advance = createRunClock("first snow", 0);
    const p = createRun("first snow").predators[0];
    const x = p.x + p.direction * (1.8 + 11.5 * p.speed / 60);
    let i = 1;
    function frames(end: number) {
      while (1000 * i / hz < end) advance(1000 * i++ / hz);
    }
    frames(5);
    advance(5, { type: "start", x, y: -5 });
    frames(126);
    advance(126, { type: "move", x, y: 46 });
    frames(170);
    advance(170, { type: "move", x: 3, y: 46 });
    frames(186);
    advance(182, { type: "move", x: -5, y: 46 });
    frames(188);
    advance(188, { type: "release", x: -5, y: 46 });
    frames(216);
    return advance(216).lives;
  }
  expect(play(144)).toBe(3);
  expect(play(60)).toBe(3);
});

test("first snow contact completes a sparse release", () => {
  const notch = advanceRun(createRun("first snow"), dt, [
    { type: "start", x: 40, y: -5 },
    { type: "move", x: 40, y: 20 },
    { type: "move", x: 60, y: 20 },
    { type: "release", x: 60, y: -5 },
  ]);
  expect(notch.cleared).toBe(4);
  const finish = (type: "release" | "move") => advanceRun(notch, dt, [
    { type: "start", x: -5, y: 10 },
    { type, x: 80, y: 10 },
  ]);
  expect(finish("move").cleared).toBe(8);
  expect(finish("release").cleared).toBe(8);
});

test("Feeding Frenzy rewards a multi-catch and caps lives at three", () => {
  const run = createRun("remix:lake");
  expect(run.lives).toBe(2);
  expect(run.predators.every(p => !p.vertical)).toBe(true);
  run.fish = [{ x: 10, y: 10 }, { x: 15, y: 12 }];
  expect(across(run, 20).lives).toBe(3);
  expect(across({ ...run, lives: 3 }, 20).lives).toBe(3);
});

test("the first cut stays safe at any start time, then a Pike leaves its lane", () => {
  const waiting = ticks(createRun("first snow"), 300);
  expect(waiting.predators.some(p => p.roaming)).toBe(false);
  const cut = across(waiting, 26);
  expect(cut.lives).toBe(3);
  const later = ticks(cut, 45);
  expect(later.predators[0].y).toBe(cut.predators[0].y);
  expect(later.predators[1].y).not.toBeCloseTo(cut.predators[1].y);
  expect(ticks(cut, 45)).toEqual(later);
  const second = secondPond("Golden Lure");
  const third = advanceRun(clear(second), dt, [{ type: "choose", perk: "Cold Snap" }]);
  expect(second.predators.filter(p => p.roaming)).toHaveLength(1);
  expect(third.predators.filter(p => p.roaming)).toHaveLength(2);
});
