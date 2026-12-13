import { deepEqual, equal, notDeepEqual } from "node:assert/strict";
import { test } from "node:test";
import { startRun, applyOrder, calculateHarvest, endSeason, advanceSeason } from "../prototypes/order-ledger/simulation.js";

test("the shared seed reproduces a 5×5 Valley and a Draft Hand of three Holdings", () => {
  const run = startRun("first snow+❄");
  deepEqual(startRun("first snow+❄"), run);
  equal(run.valley.length, 25);
  deepEqual([...new Set(run.valley.map((plot) => plot.terrain))].sort(), [
    "Brambles", "Hill", "Meadow", "River",
  ]);
  equal(run.draftHand.length, 3);
  equal(new Set(run.draftHand).size, 3);
  equal(run.orders, 4);
  notDeepEqual(startRun("another seed").valley, run.valley);
});

test("Build and Tend spend the same Orders and stop at Tier 3", () => {
  const run = startRun("work the Valley");
  const plotIndex = run.valley.findIndex((plot) => plot.terrain === "Meadow");
  const river = run.valley.findIndex((plot) => plot.terrain === "River");
  const [holding] = run.draftHand;
  const build = { type: "Build", plotIndex, holding };
  const tend = { type: "Tend", plotIndex };

  equal(applyOrder(run, { ...build, plotIndex: river }), run);
  equal(applyOrder(run, { ...build, holding: "Castle" }), run);
  equal(applyOrder(run, tend), run);

  const built = applyOrder(run, build);
  equal(built.orders, 3);
  deepEqual(built.valley[plotIndex].holding, { type: holding, tier: 1 });
  equal(built.draftHand.length, 3);
  equal(built.draftHand.includes(holding), false);
  equal(run.valley[plotIndex].holding, null);
  equal(applyOrder(built, { ...build, holding: built.draftHand[0] }), built);

  const tended = applyOrder(built, tend);
  const maxTier = applyOrder(tended, tend);
  equal(tended.valley[plotIndex].holding.tier, 2);
  equal(maxTier.valley[plotIndex].holding.tier, 3);
  equal(maxTier.orders, 1);
  equal(applyOrder(maxTier, tend), maxTier);
});

test("Clear grants 10 Harvest and Redraw deterministically deals fresh Holdings", () => {
  const run = startRun("clear the Valley");
  const plotIndex = run.valley.findIndex((plot) => plot.terrain === "Brambles");
  const clear = { type: "Clear", plotIndex };
  const redraw = { type: "Redraw" };
  const cleared = applyOrder(run, clear);

  equal(cleared.orders, 3);
  deepEqual(cleared.valley[plotIndex], { terrain: "Meadow", holding: null });
  equal(cleared.clearBonus, 10);
  equal(applyOrder(cleared, clear), cleared);

  const redrawn = applyOrder(cleared, redraw);
  equal(redrawn.orders, 2);
  equal(redrawn.draftHand.length, 3);
  equal(redrawn.draftHand.some((holding) => run.draftHand.includes(holding)), false);
  deepEqual(applyOrder(cleared, redraw), redrawn);
  deepEqual(redrawn.valley, cleared.valley);
});

function harvestFrom(plots, season = "Spring") {
  const run = startRun("Harvest examples");
  const valley = run.valley.map((_, index) => ({ terrain: "Meadow", holding: null, ...plots[index] }));
  return calculateHarvest({ ...run, valley, season: { ...run.season, name: season } });
}

const holding = (type, tier = 1) => ({ holding: { type, tier } });
const harvestAt = (harvest, plotIndex) => harvest.producerResults.find((entry) => entry.plotIndex === plotIndex).total;

test("Producers score their terrain and Holding neighbors at their Tier", () => {
  const harvest = harvestFrom({
    0: holding("Farm", 2), 1: { terrain: "River" }, 5: { terrain: "River" },
    6: holding("Farm"), 7: holding("Orchard"), 8: holding("Farm"), 12: holding("Orchard"),
    10: holding("Quarry"),
    15: { ...holding("Quarry"), terrain: "Hill" },
    23: { terrain: "Hill" }, 24: holding("Quarry", 3),
  });
  equal(harvestAt(harvest, 0), 28);
  equal(harvestAt(harvest, 7), 14);
  equal(harvestAt(harvest, 15), 13);
  equal(harvestAt(harvest, 24), 39);
  equal(harvestAt(harvest, 10), 13);
  equal(harvestFrom({ 10: holding("Quarry") }).total, 8);
});

test("Mill, Market, and Hearth stack orthogonally with Tier and distinct Holding types", () => {
  const harvest = harvestFrom({
    6: holding("Orchard"), 7: holding("Mill", 2),
    10: holding("Orchard"), 11: holding("Market", 2), 12: holding("Farm", 2), 13: holding("Hearth", 3),
    16: holding("Quarry"), 17: { terrain: "River" }, 19: holding("Quarry"),
  });
  equal(harvestAt(harvest, 12), 280); // (6 + 4) × 2 × 2 × 4 × 1.75
  equal(harvestAt(harvest, 16), 32); // Market boosts Quarry too.
  equal(harvestAt(harvest, 19), 8); // Diagonal Hearth gives no boost.
});

test("Winter makes Farms and Orchards dormant unless warmed and leaves Quarry active", () => {
  const harvest = harvestFrom({
    0: holding("Farm"), 3: holding("Mill"), 4: holding("Farm"),
    6: holding("Orchard"), 7: holding("Hearth"), 12: holding("Farm"),
    14: holding("Orchard"), 19: holding("Mill"),
    23: { terrain: "Hill" }, 24: holding("Quarry"),
  }, "Winter");
  equal(harvestAt(harvest, 0), 0);
  equal(harvestAt(harvest, 4), 9);
  equal(harvestAt(harvest, 6), 6.25);
  equal(harvestAt(harvest, 12), 7.5);
  equal(harvestAt(harvest, 14), 0);
  equal(harvestAt(harvest, 24), 13);
  equal(harvest.total, 35.75);
});

test("a Hearth beside a Mill boosts the Mill's bonus without a recursive chain", () => {
  const plots = { 0: holding("Farm"), 1: holding("Mill") };
  equal(harvestFrom(plots).total, 9);
  equal(harvestFrom({ ...plots, 2: holding("Hearth") }).total, 9.75);
  equal(harvestFrom({ ...plots, 2: holding("Hearth"), 3: holding("Hearth") }).total, 9.75);
});

test("the fourth Order closes the Season and its surplus cannot pay the next Quota", () => {
  let run = startRun("work the Valley");
  for (const [plotIndex, plot] of run.valley.entries()) {
    if (plot.terrain === "Brambles") run = applyOrder(run, { type: "Clear", plotIndex });
  }
  equal(run.orders, 0);
  equal(run.harvest.total, 40);
  equal(run.harvest.passed, true);

  run = advanceSeason(run);
  equal(run.orders, 4);
  equal(run.season.quota, 40);
  const plotIndex = run.valley.findIndex((plot) => plot.terrain === "Hill");
  run = applyOrder(run, { type: "Build", holding: "Quarry", plotIndex });
  run = applyOrder(run, { type: "Tend", plotIndex });
  run = applyOrder(run, { type: "Tend", plotIndex });
  run = applyOrder(run, { type: "Redraw" });
  equal(run.harvest.total, 39);
  equal(run.harvest.passed, false);
  equal(advanceSeason(run), run);
  equal(applyOrder(run, { type: "Redraw" }), run);
});

test("ending a Season early seals the Harvest and an exact Quota passes", () => {
  let run = startRun("early Harvest");
  equal(advanceSeason(run), run);
  const brambles = run.valley.flatMap((plot, index) => plot.terrain === "Brambles" ? [index] : []);
  for (const plotIndex of brambles.slice(0, 3)) run = applyOrder(run, { type: "Clear", plotIndex });
  equal(run.orders, 1);
  equal(run.harvest, null);

  run = endSeason(run);
  equal(run.harvest.total, 30);
  equal(run.harvest.passed, true);
  equal(endSeason(run), run);
  equal(applyOrder(run, { type: "Clear", plotIndex: brambles[3] }), run);
});
