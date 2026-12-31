import { expect, test } from "vitest";
import { createRandom } from "../kit/seed";
import {
  advanceSeason, applyOrder, calculateHarvest, canApplyOrder, outcomeOf, startRun,
  type HoldingType, type Order, type Run,
} from "./simulation";

/** Picks the next Order of an open Season. */
type Bot = (run: Run) => Order;

const redraw: Order = { type: "Redraw" };

function ordersFor(run: Run, types: readonly HoldingType[] = run.draftHand): Order[] {
  const orders = run.valley.flatMap((_, plotIndex): Order[] => [
    { type: "Tend", plotIndex },
    { type: "Clear", plotIndex },
    ...run.draftHand.filter(type => types.includes(type)).map((holding): Order => ({ type: "Build", plotIndex, holding })),
  ]);
  return [...orders, redraw].filter(order => canApplyOrder(run, order));
}

const harvestAfter = (run: Run, order: Order) => {
  const next = applyOrder(run, order);
  return (next.harvest ?? calculateHarvest(next)).total;
};

/** Spends each Order where it adds the most Harvest now, as the gain badges suggest. */
const followGains: Bot = run =>
  ordersFor(run).reduce((best, order) => harvestAfter(run, order) > harvestAfter(run, best) ? order : best);

/** Builds one kind of Holding on its best Plot, tends it to Tier 3, then builds another. */
const buildOnly = (type: HoldingType): Bot => run => {
  const tend = ordersFor(run).find(order => order.type === "Tend");
  if (tend) return tend;
  const builds = ordersFor(run, [type]).filter(order => order.type === "Build");
  return builds.length
    ? builds.reduce((best, order) => harvestAfter(run, order) > harvestAfter(run, best) ? order : best)
    : redraw;
};

/** Follows the gains, but spends about this share of Orders on anything legal. */
const distracted = (seed: string, share: number): Bot => {
  const random = createRandom(`${seed}:bot`);
  return run => random.nextFloat() < share ? random.pick(ordersFor(run)) : followGains(run);
};

/** Plays a Run to Victory or a missed Quota, always drafting the first Charter offered. */
function wins(seed: string, bot: Bot) {
  let run = startRun(seed);
  for (;;) {
    while (!run.harvest) run = applyOrder(run, bot(run));
    const outcome = outcomeOf(run);
    if (outcome !== "Quota met") return outcome === "Victory";
    run = advanceSeason(run, { charterId: run.charterDraft[0].id, replaceSlot: 0 });
  }
}

const RUNS = 200;
/** The share of Runs a bot wins, half of them in Wild Growth. */
function winRate(botFor: (seed: string) => Bot) {
  const seeds = Array.from({ length: RUNS }, (_, i) => `${i % 2 ? "remix:" : ""}balance-${i}`);
  return seeds.filter(seed => wins(seed, botFor(seed))).length / RUNS;
}

test("no single kind of Producer can win a Run", () => {
  for (const type of ["Farm", "Orchard", "Quarry"] as const) expect(winRate(() => buildOnly(type)), `${type} only`).toBe(0);
});

test("careful play wins most Runs, distracted play wins fewer and random play almost none", () => {
  const careful = winRate(() => followGains);
  const casual = winRate(seed => distracted(seed, 0.25));
  const random = winRate(seed => distracted(seed, 1));
  expect(careful).toBeGreaterThan(0.6);
  expect(careful).toBeLessThan(0.9);
  expect(casual).toBeGreaterThan(0.4);
  expect(casual).toBeLessThan(careful);
  expect(random).toBeLessThan(0.05);
}, 30_000);
