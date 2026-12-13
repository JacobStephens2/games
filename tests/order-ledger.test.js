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
  equal(calculateHarvest(cleared).clearBonus, 10);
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
  equal(harvestAt(harvest, 0), 42);
  equal(harvestAt(harvest, 7), 21);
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
  equal(harvestAt(harvest, 12), 420); // (6 + 4) × 2 × 1.5 × 2 × 4 × 1.75
  equal(harvestAt(harvest, 16), 32); // Market boosts Quarry too.
  equal(harvestAt(harvest, 19), 8); // Diagonal Hearth gives no boost.
});

test("Spring grows crops, Summer boosts River and Market bonuses, and Autumn repeats Tier 2+ Holdings", () => {
  const plots = {
    0: holding("Farm", 2), 1: { terrain: "River" }, 5: holding("Market", 2),
    6: holding("Quarry"), 15: holding("Orchard"),
  };
  equal(harvestFrom(plots, "Spring").total, 121.5);
  equal(harvestFrom(plots, "Summer").total, 133);
  equal(harvestFrom(plots, "Autumn").total, 437);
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
  equal(harvestFrom(plots).total, 13.5);
  equal(harvestFrom({ ...plots, 2: holding("Hearth") }).total, 14.625);
  equal(harvestFrom({ ...plots, 2: holding("Hearth"), 3: holding("Hearth") }).total, 14.625);
});

test("Harvest Cascade lists Holdings in Valley order and shows the Multiplier that boosts a Producer", () => {
  const harvest = harvestFrom({ 0: holding("Farm"), 1: holding("Mill"), 2: holding("Hearth"), 24: holding("Market") });
  deepEqual(harvest.steps.map(({ plotIndex, type }) => [plotIndex, type]), [
    [0, "Farm"], [1, "Mill"], [2, "Hearth"], [24, "Market"],
  ]);
  equal(harvest.steps[0].total, 14.625);
  equal(harvest.steps[1].factor, 1.625);
  equal(harvest.steps[1].applies, true);
  equal(harvest.steps[2].bonusFactor, 1.25);
  equal(harvest.steps[3].applies, false);
});

test("a Plot cleared and built on in the same Season animates once with both contributions", () => {
  let run = startRun("ledger-demo");
  const plotIndex = run.valley.findIndex(({ terrain }) => terrain === "Brambles");
  run = applyOrder(run, { type: "Clear", plotIndex });
  run = applyOrder(run, { type: "Build", holding: "Quarry", plotIndex });
  const { steps, total } = endSeason(run).harvest;
  equal(steps.length, 1);
  equal(steps[0].kind, "Producer");
  equal(steps[0].clearedHarvest, 10);
  equal(steps[0].harvest, 23);
  equal(total, 23);
});

test("the fourth Order closes the Season and its surplus cannot pay the next Quota", () => {
  let run = startRun("work the Valley");
  for (const [plotIndex, plot] of run.valley.entries()) {
    if (plot.terrain === "Brambles") run = applyOrder(run, { type: "Clear", plotIndex });
  }
  equal(run.orders, 0);
  equal(run.harvest.total, 40);
  equal(run.harvest.passed, true);

  run = advanceSeason(run, { charterId: run.charterDraft.find(({ id }) => id !== "hill-quarries" && id !== "tended-producers").id });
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

test("a cleared Quota offers three seeded Charters and a full set requires an explicit swap", () => {
  const clearQuota = (seed) => {
    let run = startRun(seed);
    run = { ...run, valley: run.valley.map(() => ({ terrain: "Hill", ...holding("Quarry", 3) })) };
    return endSeason(run);
  };
  let run = clearQuota("Charter draft");
  deepEqual(run.charterDraft, clearQuota("Charter draft").charterDraft);
  equal(run.charters.length, 0);
  equal(run.charterDraft.length, 3);
  equal(new Set(run.charterDraft.map(({ id }) => id)).size, 3);
  equal(advanceSeason(run), run);
  equal(advanceSeason(run, { charterId: "not offered" }), run);

  const pool = new Set();
  for (let seed = 0; seed < 32; seed += 1) {
    for (const { id } of clearQuota(`Charter pool ${seed}`).charterDraft) pool.add(id);
  }
  equal(pool.size, 12);

  for (let season = 1; season <= 4; season += 1) {
    const [charter] = run.charterDraft;
    run = endSeason(advanceSeason(run, { charterId: charter.id }));
    equal(run.charters.length, season);
    equal(run.charters.at(-1).id, charter.id);
    equal(run.charterDraft.some(({ id }) => run.charters.some((active) => active.id === id)), false);
  }
  const [offered] = run.charterDraft;
  const charterId = offered.id;
  equal(advanceSeason(run, { charterId }), run);
  equal(advanceSeason(run, { charterId, replaceSlot: 4 }), run);
  const swapped = advanceSeason(run, { charterId, replaceSlot: 1 });
  deepEqual(swapped.charters.map(({ id }) => id), [
    run.charters[0].id, charterId, run.charters[2].id, run.charters[3].id,
  ]);
  equal(swapped.season.number, 6);
});

test("the drafted Land Grant changes Clear Harvest beginning the next Season", () => {
  let run = startRun("ledger-demo");
  const brambles = run.valley.flatMap(({ terrain }, index) => terrain === "Brambles" ? [index] : []);
  for (const plotIndex of brambles.slice(0, 3)) run = applyOrder(run, { type: "Clear", plotIndex });
  run = endSeason(run);
  equal(run.harvest.total, 30);
  run = advanceSeason(run, { charterId: "clear-bonus" });
  run = applyOrder(run, { type: "Clear", plotIndex: brambles[3] });
  const { harvest } = endSeason(run);
  equal(harvest.steps[0].harvest, 15);
  equal(harvest.clearBonus, 15);
  equal(harvest.total, 15);
});

test("eight escalating Quotas lead to Victory and optional Endless Seasons with Cumulative Harvest", () => {
  let run = startRun("Two years");
  run = {
    ...run,
    valley: run.valley.map((_, index) => index < 4
      ? { terrain: "Hill", ...holding("Quarry", 3) }
      : { terrain: "Meadow", holding: null }),
  };
  const quotas = [30, 40, 50, 60, 70, 80, 90, 100, 110];
  const seasons = ["Spring", "Summer", "Autumn", "Winter", "Spring", "Summer", "Autumn", "Winter", "Spring"];
  const cumulative = [156, 312, 624, 780, 936, 1092, 1404, 1560, 1716];
  for (const [index, quota] of quotas.entries()) {
    equal(run.season.number, index + 1);
    equal(run.season.name, seasons[index]);
    equal(run.season.quota, quota);
    run = endSeason(run);
    equal(run.harvest.passed, true);
    equal(run.cumulativeHarvest, cumulative[index]);
    equal(endSeason(run), run);
    if (index === 7) {
      equal(run.season.year, 2);
      equal(run.charterDraft.length, 3);
      equal(advanceSeason(run), run);
      const charter = run.charterDraft.find(({ id }) => id !== "hill-quarries" && id !== "tended-producers");
      equal(advanceSeason(run, { charterId: charter.id }), run);
      run = advanceSeason(run, { charterId: charter.id, replaceSlot: 0 });
      equal(run.charters[0].id, charter.id);
      equal(run.season.year, 3);
    } else if (index < 7) {
      const charter = run.charterDraft.find(({ id }) => id !== "hill-quarries" && id !== "tended-producers");
      run = advanceSeason(run, { charterId: charter.id, replaceSlot: index >= 4 ? 0 : undefined });
    }
  }
  run = advanceSeason(run, { charterId: run.charterDraft[0].id, replaceSlot: 0 });
  const valley = run.valley.map((_, index) => ({ terrain: index === 0 ? "Brambles" : "Meadow", holding: null }));
  run = endSeason(applyOrder({ ...run, valley }, { type: "Clear", plotIndex: 0 }));
  equal(run.harvest.passed, false);
  equal(run.cumulativeHarvest, 1726);
  deepEqual(run.charterDraft, []);
  equal(advanceSeason(run), run);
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
