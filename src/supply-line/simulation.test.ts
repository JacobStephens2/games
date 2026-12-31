import { describe, expect, test } from "vitest";
import { createStepper } from "../kit/timestep";
import {
  advanceRun,
  canOrder,
  createRun,
  formatShareMetrics,
  getIncome,
  getOrderCost,
  getRunSummary,
  order,
  orderWait,
  SUPPLY_CAP,
  TICKS_PER_SECOND,
  type OrderKind,
  type Run,
} from "./simulation";

function advance(run: Run, ticks: number): Run {
  let next = run;
  for (let i = 0; i < ticks; i += 1) next = advanceRun(next);
  return next;
}

const rushBot = (run: Run) => order(run, "player", "Skirmisher");
const turtleBot = (run: Run) => order(order(run, "player", "Fortify"), "player", "Vanguard");
/** A Skirmisher takes flags and a Mill pays for two Vanguards to each Fortify. */
function allFourOrdersBot() {
  const opening: OrderKind[] = ["Skirmisher", "Mill"];
  const loop: OrderKind[] = ["Vanguard", "Vanguard", "Fortify"];
  let given = 0;
  return (run: Run) => {
    const next = opening[given] ?? loop[(given - opening.length) % loop.length];
    const ordered = order(run, "player", next);
    if (ordered !== run || (next === "Fortify" && run.sides.player.supply >= 35)) given += 1;
    return ordered;
  };
}

function playStrategy(seed: string, buy: (run: Run) => Run): Run {
  let run = createRun(seed);
  while (!run.result && run.tick < 60 * 180) run = advanceRun(buy(run));
  return run;
}

describe("Supply Line 60Hz simulation", () => {
  test("regenerates Supply at 60Hz, caps at 160, and scales Mill cost and income", () => {
    const opening = createRun("economy");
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
    const opening = createRun("advance");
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
      let run = order(order(createRun("duel"), "player", playerUnit), "enemy", "Skirmisher");
      for (let tick = 0; tick < 60 * 10; tick += 1) {
        const unit = run.units.find(u => u.side === "player")!;
        const next = advanceRun(run);
        const after = next.units.find(u => u.id === unit.id);
        if (after && after.hp < unit.hp) return unit.hp - after.hp;
        run = next;
      }
      throw new Error("expected melee contact");
    }
    expect(firstMeleeDamage("Skirmisher")).toBe(2);
    expect(firstMeleeDamage("Vanguard")).toBe(1.5);

    // Spawn two enemy Skirmishers closely spaced and one player Vanguard; on first strike, both take damage
    let clash = order(createRun("splash"), "enemy", "Skirmisher");
    clash = advance(clash, 4);
    clash = order(clash, "enemy", "Skirmisher");
    clash = order(clash, "player", "Vanguard");
    let splashHitObserved = false;
    for (let tick = 0; tick < 60 * 10; tick += 1) {
      const next = advanceRun(clash);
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
    const opening = createRun("fort-check");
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
      siegeBase = advanceRun(siegeBase);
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
      state = advanceRun(state);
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
    const opening = createRun("forts");
    const winRun = playStrategy("forts", allFourOrdersBot());
    expect(winRun.result).toBe("win");
    expect(winRun.sides.enemy.hp).toBe(0);
    expect(advanceRun(winRun)).toBe(winRun);
    expect(order(winRun, "player", "Skirmisher")).toBe(winRun);

    const lossRun = advance(opening, 60 * 45);
    expect(lossRun.result).toBe("loss");
    expect(lossRun.sides.player.hp).toBe(0);
    expect(advanceRun(lossRun)).toBe(lossRun);
    expect(order(lossRun, "player", "Skirmisher")).toBe(lossRun);
  });

  test("repeats enemy commander purchases deterministically per Seed at the same Supply prices", () => {
    function recordEnemyPurchases(seed: string) {
      let run = createRun(seed);
      const purchases: Array<[number, number]> = [];
      for (let tick = 0; tick < 60 * 18; tick += 1) {
        const next = advanceRun(run);
        if (next.sides.enemy.supply < run.sides.enemy.supply) {
          purchases.push([next.tick, next.sides.enemy.supply]);
        }
        run = next;
      }
      return { run, purchases };
    }

    const first = recordEnemyPurchases("advance");
    expect(first.purchases.length).toBeGreaterThanOrEqual(3);
    expect(recordEnemyPurchases("advance")).toEqual(first);
    expect(recordEnemyPurchases("economy").purchases).not.toEqual(first.purchases);

    const [purchaseTick] = first.purchases[0];
    const atPurchase = advance(createRun("advance"), purchaseTick);
    const enemy = atPurchase.sides.enemy;
    const expectedBudget = 90 + (purchaseTick * 3) / 60;
    const paid = expectedBudget - enemy.supply;
    const action = enemy.mills > 0 ? "Mill" : enemy.fort ? "Fortify" : atPurchase.units[0].type;
    expect(paid).toBeCloseTo(getOrderCost(createRun("advance"), "player", action), 4);
  });

  test("Boom opens with two Mills, and a Skirmisher ahead of Vanguards punishes it", () => {
    for (const seed of ["forts", "ridge"]) {
      const opening = advance(createRun(seed), 60 * 6);
      expect(opening.commander.tendency).toBe("Boom");
      expect(opening.sides.enemy.mills).toBe(2);
      let scouted = false;
      const raid = playStrategy(seed, run => {
        const ordered = order(run, "player", scouted ? "Vanguard" : "Skirmisher");
        scouted ||= ordered !== run;
        return ordered;
      });
      expect(raid.result).toBe("win");
    }
  });

  test("the commander answers an advance with Fortify, or with a Vanguard once the flag is overrun", () => {
    const run = order(createRun("forts"), "player", "Vanguard");
    const answer = (position: number) => {
      const scene: Run = {
        ...run,
        units: [{ ...run.units[0], position }],
        commander: { ...run.commander, purchases: 5, nextDecision: 0, scouting: true },
      };
      scene.sides.enemy.supply = 160;
      const { sides, units } = advanceRun(scene);
      return sides.enemy.fort ? "Fortify" : units.find(unit => unit.side === "enemy")?.type;
    };
    expect(answer(0.1)).toBe("Vanguard");
    expect(answer(0.6)).toBe("Fortify");
    expect(answer(0.95)).toBe("Vanguard");
  });

  test("Turtle holds off Rush at full Base HP across seeded Rush commanders", () => {
    for (const seed of ["briar", "amber"]) {
      const opening = advance(createRun(seed), 60 * 6);
      expect(opening.commander.tendency).toBe("Rush");
      expect(opening.units.filter(u => u.side === "enemy" && u.type === "Skirmisher").length).toBeGreaterThanOrEqual(2);
      const defense = playStrategy(seed, turtleBot);
      expect(defense.result).toBe("win");
      expect(defense.sides.player.hp).toBe(defense.sides.player.maxHp);
    }
  });

  test("Turtle claims and fortifies a flag, then stops Rush across seeded Turtle commanders", () => {
    for (const seed of ["advance", "bastion"]) {
      const opening = advance(createRun(seed), 60 * 9);
      expect(opening.commander.tendency).toBe("Turtle");
      expect(opening.flags.some(flag => flag.owner === "enemy" && flag.fort)).toBe(true);
      expect(opening.units.some(u => u.side === "enemy" && u.type === "Vanguard")).toBe(true);
      expect(playStrategy(seed, rushBot).result).toBe("loss");
    }
  });

  test("computes Run summary metrics and Share Card lines from a completed Run", () => {
    let run = createRun("advance");
    while (!run.result && run.tick < 60 * 180) {
      run = advanceRun(order(run, "player", "Vanguard"));
    }
    expect(run.result).not.toBeNull();
    const summary = getRunSummary(run);
    expect(summary.seconds).toBeCloseTo(run.tick / 60, 5);
    expect(summary.peakIncome).toBeGreaterThanOrEqual(3);
    expect(["Rush", "Boom", "Turtle"]).toContain(summary.commanderTendency);
    if (run.result === "win") {
      expect(summary.score).toBeGreaterThanOrEqual(1000);
    }

    const metrics = formatShareMetrics(run);
    expect(metrics).toEqual([
      run.result === "win" ? "Victory" : "Defeat",
      `Elapsed time: ${summary.seconds.toFixed(1)} s`,
      `Peak Supply/sec: ${summary.peakIncome}`,
      `Flags held: ${summary.flagsHeld}`,
      `Commander: ${summary.commanderTendency}`,
      `Total score: ${summary.score}`,
    ]);
  });

  test("stays frame-rate deterministic across 60Hz, 120Hz, and 144Hz via createStepper", () => {
    const simulateAtHz = (hz: number) => {
      let run = order(createRun("advance"), "player", "Skirmisher");
      const step = createStepper(() => {
        run = advanceRun(run);
      });
      for (let frame = 0; frame < hz * 3; frame += 1) {
        step(1 / hz);
      }
      return run;
    };

    const at60 = simulateAtHz(60);
    expect(at60.tick).toBe(180);
    expect(simulateAtHz(120)).toEqual(at60);
    expect(simulateAtHz(144)).toEqual(at60);
  });
});

test("Catch Up gives no free units on capture and discounts only the trailing side", () => {
  const run = order(createRun("remix:flags"), "player", "Skirmisher");
  run.commander.nextDecision = 500;
  const next = advance(run, 162);
  expect(next.flags[0].owner).toBe("player");
  expect(next.units).toHaveLength(1);
  expect(getOrderCost(next, "player", "Mill")).toBe(40);
  expect(getOrderCost(next, "enemy", "Mill")).toBe(25);
  expect(getOrderCost(next, "enemy", "Vanguard")).toBe(55);
  next.flags[2].owner = "enemy";
  next.flags[1].owner = "player";
  expect(getOrderCost(next, "enemy", "Mill")).toBe(40);
});

test("Catch Up uses the displayed price for affordability and spending", () => {
  const run = createRun("remix:flags");
  run.flags[2].owner = "enemy";
  run.sides.player.supply = 25;
  expect(order(run, "player", "Mill").sides.player.supply).toBe(0);
  expect(order(run, "player", "Fortify").sides.player.supply).toBe(5);
  expect(canOrder({ ...run, seed: "flags" }, "player", "Fortify")).toBe(false);
});

test("the affordability estimate adjusts when a flag changes income or activates a discount", () => {
  const run = createRun("remix:prices");
  run.sides.player.supply = 10;
  expect(orderWait(run, "player", "Mill")).toBe(10);
  run.flags[0].owner = "enemy";
  expect(orderWait(run, "player", "Mill")).toBe(5);
  run.flags[0].owner = "player";
  expect(orderWait(run, "player", "Mill")).toBe(6);
  run.sides.player.mills = 3;
  expect(orderWait(run, "player", "Mill")).toBe(0);
});

test("unescorted Vanguards in Catch Up need twice as long to claim a flag", () => {
  for (const seed of ["remix:race", "race"]) {
    const run = order(createRun(seed), "player", "Vanguard");
    run.commander.nextDecision = 500;
    run.units[0].position = run.flags[0].position;
    const half = advance(run, 96);
    expect(half.flags[0].owner).toBe(seed === "race" ? "player" : null);
    expect(advance(half, 96).flags[0].owner).toBe("player");
  }
});
