import { describe, expect, test } from "vitest";
import { createStepper } from "../kit/timestep";
import {
  advanceMatch,
  canOrder,
  createMatch,
  formatShareMetrics,
  getIncome,
  getOrderCost,
  getRunSummary,
  order,
  SUPPLY_CAP,
  TICKS_PER_SECOND,
  type Match,
} from "./simulation";

function advance(match: Match, ticks: number): Match {
  let next = match;
  for (let i = 0; i < ticks; i += 1) next = advanceMatch(next);
  return next;
}

describe("Supply Line 60Hz simulation", () => {
  test("regenerates Supply at 60Hz, caps at 160, and scales Mill cost and income", () => {
    const opening = createMatch("economy");
    expect(TICKS_PER_SECOND).toBe(60);
    expect(opening.sides.player.supply).toBe(90);
    expect(getIncome(opening, "player")).toBe(3);

    // 1 second = 60 ticks at +3/s => 93 Supply exactly
    expect(advance(opening, 60).sides.player.supply).toBe(93);

    // Building a Mill costs 40, leaves opening state immutable, raises income to 5.5/s, and scales next Mill to 60
    const built = order(opening, "player", "Mill");
    expect(opening.sides.player.supply).toBe(90);
    expect(built.sides.player.supply).toBe(50);
    expect(built.sides.player.mills).toBe(1);
    expect(getIncome(built, "player")).toBe(5.5);
    expect(getOrderCost(built, "player", "Mill")).toBe(60);
    expect(canOrder(built, "player", "Mill")).toBe(false);
    expect(order(built, "player", "Mill")).toBe(built);

    // 1 second with 1 Mill => 50 + 5.5 = 55.5 exactly
    expect(advance(built, 60).sides.player.supply).toBe(55.5);

    // Supply caps at 160 even after long accumulation (21s at 5.5/s reaches 160 from 50 before any enemy arrives)
    let rich = advance(built, 60 * 21);
    expect(rich.result).toBeNull();
    expect(rich.sides.player.supply).toBe(SUPPLY_CAP);

    // Mills cap at 3 (costs: 40, 60, 80)
    rich = order(rich, "player", "Mill");
    expect(rich.sides.player.mills).toBe(2);
    expect(getOrderCost(rich, "player", "Mill")).toBe(80);
    rich = order(rich, "player", "Mill");
    expect(rich.sides.player.mills).toBe(3);
    expect(canOrder(rich, "player", "Mill")).toBe(false);
  });

  test("Skirmishers march faster and capture a Milepost Flag before Vanguards", () => {
    const opening = createMatch("advance");
    const skirmisher = order(opening, "player", "Skirmisher");
    const vanguard = order(opening, "player", "Vanguard");
    expect(skirmisher.sides.player.supply).toBe(65);
    expect(vanguard.sides.player.supply).toBe(35);
    expect(skirmisher.units).toHaveLength(1);
    expect(vanguard.units).toHaveLength(1);
    expect(skirmisher.units[0].armor).toBe(0);
    expect(vanguard.units[0].armor).toBe(0.5);

    // After 1 second (60 ticks), Skirmisher is at 0.14 and Vanguard at 0.085
    const afterOneSecondSkirmisher = advance(skirmisher, 60);
    const afterOneSecondVanguard = advance(vanguard, 60);
    expect(afterOneSecondSkirmisher.units[0].position).toBeCloseTo(0.14, 4);
    expect(afterOneSecondVanguard.units[0].position).toBeCloseTo(0.085, 4);

    // After 2.7 seconds (162 ticks), Skirmisher has captured Milepost Flag 1 while Vanguard has not
    const captured = advance(skirmisher, 162);
    expect(captured.flags[0].owner).toBe("player");
    expect(captured.flags[0].capture).toBeNull();
    expect(advance(vanguard, 162).flags[0].owner).toBeNull();
    expect(getIncome(captured, "player")).toBe(5);
  });

  test("Vanguard armor reduces Skirmisher melee damage and Vanguard splash hits adjacent Skirmishers", () => {
    function firstMeleeDamage(playerUnit: "Skirmisher" | "Vanguard"): number {
      let match = order(order(createMatch("duel"), "player", playerUnit), "enemy", "Skirmisher");
      for (let tick = 0; tick < 60 * 10; tick += 1) {
        const unit = match.units.find(u => u.side === "player")!;
        const next = advanceMatch(match);
        const after = next.units.find(u => u.id === unit.id);
        if (after && after.hp < unit.hp) return unit.hp - after.hp;
        match = next;
      }
      throw new Error("expected melee contact");
    }
    expect(firstMeleeDamage("Skirmisher")).toBe(2);
    expect(firstMeleeDamage("Vanguard")).toBe(1.5);

    // Spawn two enemy Skirmishers closely spaced and one player Vanguard; on first strike, both take damage
    let clash = order(createMatch("splash"), "enemy", "Skirmisher");
    clash = advance(clash, 4);
    clash = order(clash, "enemy", "Skirmisher");
    clash = order(clash, "player", "Vanguard");
    let splashHitObserved = false;
    for (let tick = 0; tick < 60 * 10; tick += 1) {
      const next = advanceMatch(clash);
      const enemiesBefore = clash.units.filter(u => u.side === "enemy");
      if (enemiesBefore.length === 2) {
        const damaged = enemiesBefore.filter(before => {
          const after = next.units.find(u => u.id === before.id);
          return (after?.hp ?? 0) < before.hp;
        });
        if (damaged.length === 2) {
          splashHitObserved = true;
          expect(next.events.some(e => e.type === "hit" && e.splash)).toBe(true);
          break;
        }
      }
      clash = next;
    }
    expect(splashHitObserved).toBe(true);
  });

  test("Fortify protects the Base or forward Milepost Flag, fires turret shots, allows repair at half HP, and blocks capture until broken", () => {
    const opening = createMatch("fort-check");
    const baseDefense = order(opening, "player", "Fortify");
    expect(baseDefense.sides.player.fort).not.toBeNull();
    expect(baseDefense.sides.player.fort?.hp).toBe(110);
    expect(baseDefense.flags.every(f => f.fort === null)).toBe(true);
    // Cannot waste Fortify on a healthy barricade (> 50% HP)
    expect(canOrder(baseDefense, "player", "Fortify")).toBe(false);
    expect(order(baseDefense, "player", "Fortify")).toBe(baseDefense);

    // Base barricade absorbs siege damage before Player Base takes any HP loss,
    // and can be repaired once reduced to <= 55 HP.
    let siegeBase = order(baseDefense, "enemy", "Vanguard");
    let repaired = false;
    for (let tick = 0; tick < 60 * 18; tick += 1) {
      siegeBase = advanceMatch(siegeBase);
      const fort = siegeBase.sides.player.fort;
      if (fort && fort.hp > 0) {
        expect(siegeBase.sides.player.hp).toBe(siegeBase.sides.player.maxHp);
      }
      if (fort && fort.hp <= 55 && canOrder(siegeBase, "player", "Fortify")) {
        siegeBase = order(siegeBase, "player", "Fortify");
        expect(siegeBase.sides.player.fort?.hp).toBe(110);
        repaired = true;
        break;
      }
    }
    expect(repaired).toBe(true);

    // Capture Milepost Flag 1, then Fortify places the barricade on Flag 1
    let state = order(opening, "player", "Skirmisher");
    state = advance(state, 162);
    expect(state.flags[0].owner).toBe("player");
    state = order(state, "player", "Fortify");
    expect(state.flags[0].fort).not.toBeNull();
    expect(state.sides.player.fort).toBeNull();

    // Send an enemy Vanguard to besiege Flag 1's barricade; turret fires and wounds it,
    // and Flag 1 cannot be captured until the barricade breaks
    state = order(state, "enemy", "Vanguard");
    let sawTurret = false;
    let sawBreak = false;
    for (let tick = 0; tick < 60 * 15; tick += 1) {
      state = advanceMatch(state);
      if (state.events.some(e => e.type === "turret")) sawTurret = true;
      if (state.flags[0].fort) {
        expect(state.flags[0].owner).toBe("player");
        expect(state.flags[0].capture).toBeNull();
      }
      if (state.events.some(e => e.type === "barricade-break")) {
        sawBreak = true;
        break;
      }
    }
    expect(sawTurret).toBe(true);
    expect(sawBreak).toBe(true);
    expect(state.flags[0].fort).toBeNull();
    const survivingVanguard = state.units.find(u => u.side === "enemy" && u.type === "Vanguard");
    expect(survivingVanguard).toBeDefined();
    expect(survivingVanguard!.hp).toBeLessThan(survivingVanguard!.maxHp);
  });

  test("destroying the Enemy Keep wins and destroying the Player Base loses, halting further ticks and orders", () => {
    const opening = createMatch("forts");
    let winRun = opening;
    for (let tick = 0; tick < 60 * 30 && !winRun.result; tick += 1) {
      if (canOrder(winRun, "player", "Vanguard")) winRun = order(winRun, "player", "Vanguard");
      winRun = advanceMatch(winRun);
    }
    expect(winRun.result).toBe("win");
    expect(winRun.sides.enemy.hp).toBe(0);
    expect(advanceMatch(winRun)).toBe(winRun);
    expect(order(winRun, "player", "Skirmisher")).toBe(winRun);

    const lossRun = advance(opening, 60 * 45);
    expect(lossRun.result).toBe("loss");
    expect(lossRun.sides.player.hp).toBe(0);
    expect(advanceMatch(lossRun)).toBe(lossRun);
    expect(order(lossRun, "player", "Skirmisher")).toBe(lossRun);
  });

  test("repeats enemy commander purchases deterministically per Seed at the same Supply prices", () => {
    function recordEnemyPurchases(seed: string) {
      let match = createMatch(seed);
      const purchases: Array<[number, number]> = [];
      for (let tick = 0; tick < 60 * 18; tick += 1) {
        const next = advanceMatch(match);
        if (next.sides.enemy.supply < match.sides.enemy.supply) {
          purchases.push([next.tick, next.sides.enemy.supply]);
        }
        match = next;
      }
      return { match, purchases };
    }

    const first = recordEnemyPurchases("advance");
    expect(first.purchases.length).toBeGreaterThanOrEqual(3);
    expect(recordEnemyPurchases("advance")).toEqual(first);
    expect(recordEnemyPurchases("economy").purchases).not.toEqual(first.purchases);

    const [purchaseTick] = first.purchases[0];
    const atPurchase = advance(createMatch("advance"), purchaseTick);
    const enemy = atPurchase.sides.enemy;
    const expectedBudget = 90 + (purchaseTick * 3) / 60;
    const paid = expectedBudget - enemy.supply;
    const action = enemy.mills > 0 ? "Mill" : enemy.fort ? "Fortify" : atPurchase.units[0].type;
    expect(paid).toBeCloseTo(getOrderCost(createMatch("advance"), "player", action), 4);
  });

  const rushBot = (match: Match) => order(match, "player", "Skirmisher");
  const turtleBot = (match: Match) => order(order(match, "player", "Fortify"), "player", "Vanguard");
  const boomBot = (match: Match) => order(match, "player", match.sides.player.mills < 2 ? "Mill" : "Vanguard");

  function playStrategy(seed: string, buy: (match: Match) => Match): Match {
    let match = createMatch(seed);
    while (!match.result && match.tick < 60 * 75) match = advanceMatch(buy(match));
    return match;
  }

  test("Rush beats Boom before Boom pays off across seeded Boom commanders", () => {
    for (const seed of ["forts", "ridge"]) {
      const opening = advance(createMatch(seed), 60 * 6);
      expect(opening.commander.tendency).toBe("Boom");
      expect(opening.sides.enemy.mills).toBe(2);
      const raid = playStrategy(seed, rushBot);
      expect(raid.result).toBe("win");
      expect(raid.tick).toBeLessThan(60 * 20);
    }
  });

  test("Turtle holds off Rush at full Base HP while Rush checks Boom across seeded Rush commanders", () => {
    for (const seed of ["briar", "amber"]) {
      const opening = advance(createMatch(seed), 60 * 6);
      expect(opening.commander.tendency).toBe("Rush");
      expect(opening.units.filter(u => u.side === "enemy" && u.type === "Skirmisher").length).toBeGreaterThanOrEqual(2);
      const defense = playStrategy(seed, turtleBot);
      expect(defense.result).toBe("win");
      expect(defense.sides.player.hp).toBe(defense.sides.player.maxHp);
      expect(playStrategy(seed, boomBot).result).not.toBe("win");
    }
  });

  test("Turtle stops Rush and Boom outgrows Turtle across seeded Turtle commanders", () => {
    for (const seed of ["advance", "bastion"]) {
      const opening = advance(createMatch(seed), 60 * 6);
      expect(opening.commander.tendency).toBe("Turtle");
      expect(opening.sides.enemy.fort).not.toBeNull();
      expect(opening.units.some(u => u.side === "enemy" && u.type === "Vanguard")).toBe(true);
      expect(playStrategy(seed, rushBot).result).toBe("loss");
      expect(playStrategy(seed, boomBot).result).toBe("win");
    }
  });

  test("computes Run summary metrics and Share Card lines from a completed Match", () => {
    let match = createMatch("advance");
    while (!match.result && match.tick < 60 * 60) {
      match = advanceMatch(order(match, "player", "Vanguard"));
    }
    expect(match.result).not.toBeNull();
    const summary = getRunSummary(match);
    expect(summary.seconds).toBeCloseTo(match.tick / 60, 5);
    expect(summary.peakIncome).toBeGreaterThanOrEqual(3);
    expect(["Rush", "Boom", "Turtle"]).toContain(summary.commanderTendency);
    if (match.result === "win") {
      expect(summary.score).toBeGreaterThanOrEqual(1000);
    }

    const metrics = formatShareMetrics(match);
    expect(metrics).toEqual([
      match.result === "win" ? "Victory" : "Defeat",
      `Elapsed time: ${summary.seconds.toFixed(1)} s`,
      `Peak Supply/sec: ${summary.peakIncome}`,
      `Flags held: ${summary.flagsHeld}`,
      `Commander: ${summary.commanderTendency}`,
      `Total score: ${summary.score}`,
    ]);
  });

  test("stays frame-rate deterministic across 60Hz, 120Hz, and 144Hz via createStepper", () => {
    const simulateAtHz = (hz: number) => {
      let match = order(createMatch("advance"), "player", "Skirmisher");
      const step = createStepper(() => {
        match = advanceMatch(match);
      });
      for (let frame = 0; frame < hz * 3; frame += 1) {
        step(1 / hz);
      }
      return match;
    };

    const at60 = simulateAtHz(60);
    expect(at60.tick).toBe(180);
    expect(simulateAtHz(120)).toEqual(at60);
    expect(simulateAtHz(144)).toEqual(at60);
  });
});
