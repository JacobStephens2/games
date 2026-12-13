import assert from "node:assert/strict";
import test from "node:test";
import { mountBattleFeedback } from "../prototypes/supply-line/feedback.js";
import { advanceMatch, createMatch, getIncome, getOrderCost, order } from "../prototypes/supply-line/simulation.js";

function advance(match, ticks) {
  for (let tick = 0; tick < ticks; tick += 1) match = advanceMatch(match);
  return match;
}

test("Supply regenerates each tick and Mills boost income at an escalating cost", () => {
  const opening = createMatch("economy");
  assert.equal(advance(opening, 10).sides.player.supply, 93);

  const built = order(opening, "player", "Mill");
  assert.equal(opening.sides.player.supply, 90);
  assert.equal(built.sides.player.supply, 50);
  assert.equal(getIncome(built, "player"), 5.5);
  assert.equal(getOrderCost(built, "player", "Mill"), 60);
  assert.equal(advance(built, 10).sides.player.supply, 55.5);
  assert.equal(order(built, "player", "Mill"), built);
});

test("Skirmishers reach and capture a Milepost Flag before Vanguards", () => {
  const opening = createMatch("advance");
  const skirmisher = order(opening, "player", "Skirmisher");
  const vanguard = order(opening, "player", "Vanguard");
  assert.equal(skirmisher.sides.player.supply, 65);
  assert.equal(vanguard.sides.player.supply, 35);
  assert.ok(advance(skirmisher, 10).units[0].position > advance(vanguard, 10).units[0].position);

  const captured = advance(skirmisher, 27);
  assert.equal(captured.flags[0].owner, "player");
  assert.equal(advance(vanguard, 27).flags[0].owner, null);
  assert.equal(getIncome(captured, "player"), 5);
});

test("the same seed repeats the enemy's purchases at the same Supply prices", () => {
  function play(seed) {
    let match = createMatch(seed);
    const purchases = [];
    for (let tick = 0; tick < 180; tick += 1) {
      const next = advanceMatch(match);
      if (next.sides.enemy.supply < match.sides.enemy.supply) {
        purchases.push([next.tick, next.sides.enemy.supply]);
      }
      match = next;
    }
    return { match, purchases };
  }

  const first = play("advance");
  assert.ok(first.purchases.length >= 3);
  assert.deepEqual(first, play("advance"));
  assert.notDeepEqual(first.purchases, play("economy").purchases);

  const [purchaseTick] = first.purchases[0];
  const match = advance(createMatch("advance"), purchaseTick);
  const actual = match.sides.enemy;
  const equivalentBudget = 90 + purchaseTick * 0.3;
  const firstOrderCost = equivalentBudget - actual.supply;
  const action = actual.mills ? "Mill" : actual.fort ? "Fortify" : match.units[0].type;
  assert.ok(Math.abs(firstOrderCost - getOrderCost(createMatch("advance"), "player", action)) < 0.01);
});

test("Rush punishes Boom, Turtle holds off Rush, and Boom outgrows Turtle across seeds", () => {
  const rush = (match) => order(match, "player", "Skirmisher");
  const turtle = (match) => order(order(match, "player", "Fortify"), "player", "Vanguard");
  const boom = (match) => order(match, "player", match.sides.player.mills < 2 ? "Mill" : "Vanguard");

  function play(seed, buy) {
    let match = createMatch(seed);
    while (!match.result && match.tick < 750) match = advanceMatch(buy(match));
    return match;
  }

  for (const seed of ["forts", "ridge"]) {
    const opening = advance(createMatch(seed), 55);
    assert.equal(opening.sides.enemy.mills, 2, `${seed} opens with two Mills`);
    const raid = play(seed, rush);
    assert.equal(raid.result, "win", `Rush beats Boom on ${seed}`);
    assert.ok(raid.tick < 200, `Rush wins before Boom pays off on ${seed}`);
  }
  for (const seed of ["storm", "dune"]) {
    const opening = advance(createMatch(seed), 51);
    assert.ok(opening.units.filter((unit) => unit.side === "enemy" && unit.type === "Skirmisher").length >= 2);
    const defense = play(seed, turtle);
    assert.equal(defense.result, "win", `Turtle beats Rush on ${seed}`);
    assert.equal(defense.sides.player.hp, defense.sides.player.maxHp);
    assert.notEqual(play(seed, boom).result, "win", `Rush keeps Boom in check on ${seed}`);
  }
  for (const seed of ["economy", "delta"]) {
    const opening = advance(createMatch(seed), 51);
    assert.ok(opening.sides.enemy.fort, `${seed} opens with Fortify`);
    assert.ok(opening.units.some((unit) => unit.side === "enemy" && unit.type === "Vanguard"));
    assert.equal(play(seed, rush).result, "loss", `Turtle stops Rush on ${seed}`);
    assert.equal(play(seed, boom).result, "win", `Boom beats Turtle on ${seed}`);
  }
});

test("Vanguard attack splashes both adjacent Skirmishers", () => {
  const opening = advance(createMatch("storm"), 54);
  const before = advance(order(opening, "player", "Vanguard"), 33);
  const vanguard = before.units.find((unit) => unit.side === "player");
  const targets = before.units.filter((unit) => unit.side === "enemy" && unit.type === "Skirmisher"
    && Math.abs(unit.position - vanguard.position) <= 0.04);
  const after = advanceMatch(before);
  assert.equal(targets.length, 2);
  assert.ok(targets.every((unit) => (after.units.find((next) => next.id === unit.id)?.hp ?? 0) < unit.hp),
    "both adjacent Skirmishers should take damage");
});

test("Vanguard armor reduces damage from a Skirmisher melee strike", () => {
  function firstMeleeDamage(type) {
    let match = order(createMatch("storm"), "player", type);
    for (let tick = 0; tick < 100; tick += 1) {
      const unit = match.units.find((unit) => unit.side === "player");
      const next = advanceMatch(match);
      const hp = next.units.find((entry) => entry.id === unit.id)?.hp ?? 0;
      if (hp < unit.hp) return unit.hp - hp;
      match = next;
    }
    assert.fail("no melee hit occurred");
  }
  assert.ok(firstMeleeDamage("Vanguard") < firstMeleeDamage("Skirmisher"));
});

test("Fortify protects the Base or the forward flag until a Vanguard breaks through", () => {
  const opening = createMatch("advance");
  const baseDefense = order(opening, "player", "Fortify");
  assert.ok(baseDefense.sides.player.fort);
  assert.ok(baseDefense.flags.every((flag) => !flag.fort));
  assert.equal(order(baseDefense, "player", "Fortify"), baseDefense);

  const skirmisher = order(opening, "player", "Skirmisher");
  const firstFlag = order(advance(skirmisher, 30), "player", "Fortify");
  assert.ok(firstFlag.flags[0].fort);
  const middleFlag = order(advance(firstFlag, 20), "player", "Fortify");
  assert.ok(middleFlag.flags[1].fort);
  assert.equal(middleFlag.sides.player.fort, null);

  const counterattack = advance(middleFlag, 40);
  const wounded = counterattack.units.find((unit) => unit.side === "enemy" && unit.type === "Vanguard");
  assert.ok(wounded.hp < wounded.maxHp);
  assert.equal(counterattack.flags[1].owner, "player");

  const recaptured = advance(counterattack, 40);
  assert.equal(recaptured.flags[1].fort, null);
  assert.equal(recaptured.flags[1].owner, "enemy");
  assert.ok(recaptured.flags[0].fort);
  assert.equal(getIncome(recaptured, "player"), 5);
  assert.equal(getIncome(recaptured, "enemy"), 7);
});

test("a barricade break plays its own sound during the normal hit cooldown", (t) => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  globalThis.window = { matchMedia: () => ({ matches: true }) };
  globalThis.document = { createElement: () => ({ style: { setProperty() {} }, addEventListener() {} }) };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });
  const sounds = [];
  const track = { querySelector: () => ({ append() {} }) };
  const feedback = mountBattleFeedback(track, { playNotes: (notes) => sounds.push(notes) });

  let match = order(createMatch("advance"), "player", "Skirmisher");
  while (match.tick < 105) {
    if (match.tick === 30 || match.tick === 50) match = order(match, "player", "Fortify");
    match = advanceMatch(match);
  }
  const unitMarkers = new Map();
  assert.ok(match.flags[1].fort);
  feedback.play(match.events, unitMarkers);
  const hitSound = sounds.pop();
  assert.ok(hitSound, "the previous tick plays the normal hit sound");

  now += 100;
  match = advanceMatch(match);
  assert.equal(match.flags[1].fort, null);
  feedback.play(match.events, unitMarkers);
  assert.ok(sounds.length > 0, "the destroyed barricade plays a sound");
  assert.notDeepEqual(sounds[0], hitSound);
});

test("Keep destruction wins and Base destruction loses, ending further ticks and orders", () => {
  const opening = createMatch("forts");
  let attack = opening;
  for (let tick = 0; tick < 250 && !attack.result; tick += 1) {
    attack = advanceMatch(order(attack, "player", "Vanguard"));
  }
  const defense = advance(opening, 350);
  assert.equal(attack.result, "win");
  assert.equal(attack.sides.enemy.hp, 0);
  assert.equal(defense.result, "loss");
  assert.equal(defense.sides.player.hp, 0);
  for (const finished of [attack, defense]) {
    assert.equal(advanceMatch(finished), finished);
    assert.equal(order(finished, "player", "Skirmisher"), finished);
  }
});
