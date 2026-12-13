import assert from "node:assert/strict";
import test from "node:test";
import { advancePike, beginCut, cancelCut, createPond, extendCut } from "../prototypes/ice-cut/pond.js";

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

test("a bent edge-to-edge crack captures its exact smaller area and the Golden Fish in it", () => {
  const pond = createPond("first snow");
  const first = drag(pond, { x: -5, y: 22 }, { x: 0, y: 22 }, { x: 50, y: 12 }, { x: 100, y: 22 });

  assert.equal(first.cleared, 17);
  assert.equal(first.score, 4);
  assert.equal(first.fish.length, 3);
  assert.equal(first.cut, null);

  // Previously captured snow is also a valid edge for a cut.
  const second = drag(first, { x: 40, y: 5 }, { x: 40, y: 110 });
  assert.equal(second.cleared, 49.8);
  assert.equal(second.lives, 3);
  assert.equal(second.score, 4);
});

test("Pike crossing an unfinished crack cost a single life and preserve captured snow", () => {
  const cleared = drag(createPond("first snow"), { x: -5, y: 20 }, { x: 105, y: 20 });
  const drawing = drag(cleared, { x: 55, y: 10 }, { x: 55, y: 51 });
  const broken = advancePike(drawing, 1.2);

  assert.equal(broken.lives, 2);
  assert.equal(broken.cut, null);
  assert.equal(broken.cleared, 20);
  assert.equal(broken.score, 4);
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

test("a Pike leaves a narrow lane and keeps patrolling after a cut", () => {
  const pond = drag(createPond("first snow"), { x: 0, y: 80 }, { x: 2, y: 60 }, { x: 100, y: 60 });

  assert.equal(pond.cleared, 39.8);
  assert.equal(pond.lives, 3);
  assert.notEqual(advancePike(pond, 1).pike[1].x, pond.pike[1].x);
});
