import assert from "node:assert/strict";
import test from "node:test";
import { advancePike, beginCut, cancelCut, createPond, extendCut } from "../prototypes/ice-cut/pond.js";
import { createRun, updateRun } from "../prototypes/ice-cut/run.js";

function drag(pond, start, ...points) {
  return points.reduce(extendCut, beginCut(pond, start));
}

test("the shared seed replays Golden Fish and moving Pike", () => {
  const pond = createPond("first snow");
  const later = advancePike(pond, 0.5);

  assert.ok(pond.fish.length > 0);
  assert.ok(pond.pike.length > 0);
  assert.notDeepEqual(later.pike.map(({ x }) => x), pond.pike.map(({ x }) => x));
  assert.deepEqual(later, advancePike(createPond("first snow"), 0.5));
  assert.notDeepEqual(createPond("fresh snow").fish, pond.fish);
  assert.notDeepEqual(createPond("fresh snow").pike, pond.pike);
  assert.equal(pond.lives, 3);
  assert.equal(pond.cleared, 0);
  assert.equal(pond.score, 0);
});

test("a bent edge-to-edge crack rewards four Golden Fish at 17% of their value", () => {
  const pond = createPond("first snow");
  const first = drag(pond, { x: -5, y: 22 }, { x: 0, y: 22 }, { x: 50, y: 12 }, { x: 100, y: 22 });

  assert.equal(first.cleared, 17);
  assert.equal(first.score, 68);
  assert.deepEqual(first.capture, { chunkPercent: 17, fishCaught: 4, fishScore: 68, pikeTrapped: 0, pikeScore: 0, trappedPike: [] });
  assert.equal(first.fish.length, 3);
  assert.equal(first.cut, null);

  // Previously captured snow is also a valid edge for a cut.
  const second = drag(first, { x: 40, y: 5 }, { x: 40, y: 110 });
  assert.equal(second.cleared, 49.8);
  assert.equal(second.lives, 3);
  assert.equal(second.score, 68);
});

test("Pike crossing an unfinished crack cost a single life and preserve captured snow", () => {
  const cleared = drag(createPond("first snow"), { x: -5, y: 20 }, { x: 105, y: 20 });
  const drawing = drag(cleared, { x: 55, y: 10 }, { x: 55, y: 51 });
  const broken = advancePike(drawing, 1.2);

  assert.equal(broken.lives, 2);
  assert.equal(broken.cut, null);
  assert.equal(broken.cleared, 20);
  assert.equal(broken.score, 80);
  assert.deepEqual(broken.ice, cleared.ice);
  assert.equal(advancePike(broken, 1).lives, 2);

  let pond = broken;
  for (const lives of [1, 0]) {
    const { x, y } = pond.pike[0];
    pond = drag(pond, { x, y: 10 }, { x, y }, { x, y: 110 });
    assert.equal(pond.lives, lives);
    assert.equal(pond.cleared, 20);
  }
  assert.equal(pond.notice, "game-over");
  assert.equal(beginCut(pond, { x: -5, y: 25 }).cut, null);
});

test("lifting mid-cut leaves the pond unchanged and a diagonal cut clears exactly 80 percent", () => {
  const initial = createPond("first snow");
  const pending = drag(initial, { x: -5, y: 20 }, { x: 30, y: 20 });
  const canceled = cancelCut(pending);
  assert.equal(canceled.cut, null);
  assert.equal(canceled.cleared, 0);
  assert.equal(canceled.lives, 3);
  assert.deepEqual(canceled.fish, initial.fish);

  let pond = canceled;
  for (const y of [20, 40, 60]) {
    pond = drag(pond, { x: -5, y }, { x: 105, y });
    assert.equal(pond.cleared, y);
  }
  // These endpoints split the last rectangle into two equal trapezoids.
  pond = drag(pond, { x: 79.9, y: 60 }, { x: 20.1, y: 100 });
  assert.equal(pond.cleared, 80);
  assert.equal(pond.notice, "cleared");
  assert.equal(pond.lives, 3);
  assert.equal(beginCut(pond, { x: -5, y: 90 }).cut, null);
});

test("sealing a Pike in the smaller chunk removes it and scores a bonus", () => {
  const initial = createPond("first snow");
  const pond = drag(initial, { x: 0, y: 80 }, { x: 2, y: 60 }, { x: 100, y: 60 });

  assert.equal(pond.cleared, 39.8);
  assert.equal(pond.lives, 3);
  assert.deepEqual(pond.capture, {
    chunkPercent: 39.8, fishCaught: 3, fishScore: 119, pikeTrapped: 1, pikeScore: 100, trappedPike: [initial.pike[1]],
  });
  assert.equal(pond.score, 219);
  assert.equal(pond.pike.length, 1);
  assert.notEqual(advancePike(pond, 1).pike[0].x, pond.pike[0].x);
});

test("three seeded ponds escalate, carry lives and score forward, and end in Victory", () => {
  let run = createRun("first snow");

  for (const [number, cuts] of [[1, [20, 40, 60, 80]], [2, [20, 40, 60, 80]], [3, [20, 41, 63, 80]]]) {
    const lives = number === 1 ? 3 : 2;
    assert.equal(run.pondNumber, number);
    assert.equal(run.pond.cleared, 0);
    assert.equal(run.pond.lives, lives);
    assert.equal(run.pond.pike.length, number + 1);
    assert.deepEqual(run.pond, createPond("first snow", { number, lives }));
    if (number === 1) {
      const { y } = run.pond.pike[0];
      run = updateRun(run, drag(run.pond, { x: -5, y }, { x: 105, y }));
      assert.equal(run.pond.lives, 2);
    } else {
      const previous = createPond("first snow", { number: number - 1 });
      assert.ok(Math.min(...run.pond.pike.map(({ speed }) => speed)) > Math.max(...previous.pike.map(({ speed }) => speed)));
      assert.ok(run.pond.fishValue > previous.fishValue);
    }

    for (const y of cuts) {
      run = updateRun(run, drag(run.pond, { x: -5, y }, { x: 105, y }));
      if (y !== 80) run = updateRun(run, advancePike(run.pond, 0.01));
    }
    assert.equal(run.pondsCleared, number);
    assert.equal(run.score, [340, 820, 1374][number - 1]);
  }

  assert.equal(run.status, "victory");
  assert.equal(run.pond.cleared, 80);
  assert.equal(run.biggestSlice, 22);
  assert.equal(run.fishCaught, 19);
  assert.equal(run.pikeTrapped, 8);
  assert.equal(updateRun(run, advancePike(run.pond, 1)), run);
});
