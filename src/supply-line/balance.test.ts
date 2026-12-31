import { describe, expect, test } from "vitest";
import { advanceRun, canOrder, createRun, order, TICKS_PER_SECOND, type CommanderTendency, type OrderKind, type Run } from "./simulation";

/** Orders a player gives in turn: the opening once, then the loop for the rest of the Run. */
interface Plan {
  opening?: OrderKind[];
  loop: OrderKind[];
  /** Raises or repairs Fortify whenever it can, ahead of the next order. */
  keepFortified?: boolean;
}

const LIMIT_TICKS = 300 * TICKS_PER_SECOND;

/** Presses the next order at this pace until it is affordable, and moves on when Fortify has no room. */
function wins(seed: string, { opening = [], loop, keepFortified }: Plan, paceTicks: number) {
  let run: Run = createRun(seed);
  let given = 0;
  while (!run.result && run.tick < LIMIT_TICKS) {
    if (run.tick % paceTicks === 0) {
      if (keepFortified && canOrder(run, "player", "Fortify")) run = order(run, "player", "Fortify");
      const next = opening[given] ?? loop[(given - opening.length) % loop.length];
      const ordered = order(run, "player", next);
      if (ordered !== run || (next === "Fortify" && run.sides.player.supply >= 35)) given += 1;
      run = ordered;
    }
    run = advanceRun(run);
  }
  return run.result === "win";
}

/** The share of Runs a plan wins over this many Seeds, against one Commander Tendency or all three. */
function winRate(plan: Plan, { mode = "", tendency, pace = 60, runs = 90 }: {
  mode?: "" | "remix:"; tendency?: CommanderTendency; pace?: number; runs?: number;
} = {}) {
  let won = 0;
  for (let i = 0, played = 0; played < runs; i += 1) {
    const seed = `${mode}balance-${i}`;
    if (tendency && createRun(seed).commander.tendency !== tendency) continue;
    played += 1;
    if (wins(seed, plan, pace)) won += 1;
  }
  return won / runs;
}

const vanguards: Plan = { loop: ["Vanguard"] };
const allFourOrders: Plan = { opening: ["Skirmisher", "Mill"], loop: ["Vanguard", "Vanguard", "Fortify"] };

describe.each([["the original", ""], ["Catch Up", "remix:"]] as const)("Supply Line balance in %s", (_, mode) => {
  test("repeating one order loses most Runs at any pace", () => {
    for (const pace of [1, 60, 180]) expect(winRate(vanguards, { mode, pace }), `Vanguard, pace ${pace}`).toBeLessThan(0.5);
    expect(winRate({ loop: ["Skirmisher"] }, { mode })).toBeLessThan(0.1);
    expect(winRate({ loop: ["Fortify"] }, { mode })).toBe(0);
  }, 30_000);

  test("a plan that uses all four orders wins most Runs", () => {
    expect(winRate(allFourOrders, { mode })).toBeGreaterThan(0.85);
  }, 30_000);
});

test("the counter to a Commander Tendency beats repeating Vanguards against it", () => {
  const counters: Record<CommanderTendency, Plan> = {
    Rush: { loop: ["Vanguard"], keepFortified: true },
    Boom: { opening: ["Skirmisher"], loop: ["Vanguard"] },
    Turtle: { opening: ["Mill", "Mill"], loop: ["Vanguard"] },
  };
  for (const [tendency, plan] of Object.entries(counters) as [CommanderTendency, Plan][]) {
    const margin = winRate(plan, { tendency }) - winRate(vanguards, { tendency });
    expect(margin, tendency).toBeGreaterThan(0.1);
  }
}, 30_000);
