import { expect, test } from "vitest";
import { CHARTERS, type Charter } from "./charters";
import {
  advanceSeason, applyOrder, calculateHarvest, endSeason, outcomeOf, seasonAt, startRun,
  type HoldingType, type Order, type Plot, type Run, type SeasonName,
} from "./simulation";
import { holding, onMeadows, plotsOf, type PlotOverrides } from "./test-helpers";

function charter(id: string): Charter {
  const found = CHARTERS.find(candidate => candidate.id === id);
  if (!found) throw new Error(`No Charter ${id}`);
  return found;
}

function harvestFrom(plots: PlotOverrides, season: SeasonName = "Spring", charterIds: string[] = []) {
  const run = onMeadows(startRun("Harvest examples"), plots);
  return calculateHarvest({ ...run, season: { ...run.season, name: season }, charters: charterIds.map(charter) });
}

function harvestAt(harvest: ReturnType<typeof calculateHarvest>, plotIndex: number) {
  return harvest.producerResults.find(entry => entry.plotIndex === plotIndex)!.total;
}

/** A Charter that boosts none of the Quarries these Runs harvest, so their Harvest stays fixed. */
function neutralCharter(run: Run) {
  return run.charterDraft.find(({ id }) => id !== "hill-quarries" && id !== "tended-producers")!;
}

test("the same Seed reproduces a 5×5 Valley and a Draft Hand of three Holdings", () => {
  const run = startRun("first snow+❄");
  expect(startRun("first snow+❄")).toEqual(run);
  expect(run.valley).toHaveLength(25);
  expect([...new Set(run.valley.map(plot => plot.terrain))].sort()).toEqual(["Brambles", "Hill", "Meadow", "River"]);
  expect(run.draftHand).toHaveLength(3);
  expect(new Set(run.draftHand).size).toBe(3);
  expect(run.orders).toBe(4);
  expect(startRun("another seed").valley).not.toEqual(run.valley);
});

test("a Seed deals the Valley and Draft Hand players have already shared", () => {
  const run = startRun("ledger-demo");
  expect(run.valley.map(plot => plot.terrain[0]).join("")).toBe("MBRMMMHBHRHHMRRMMMMRMBMBM");
  expect(run.draftHand).toEqual(["Hearth", "Orchard", "Quarry"]);
});

test("Build and Tend spend the same Orders and stop at Tier 3", () => {
  const run = startRun("work the Valley");
  const [plotIndex] = plotsOf(run, "Meadow");
  const [river] = plotsOf(run, "River");
  const [type] = run.draftHand;
  const build: Order = { type: "Build", plotIndex, holding: type };
  const tend: Order = { type: "Tend", plotIndex };

  expect(applyOrder(run, { ...build, plotIndex: river })).toBe(run);
  expect(applyOrder(run, { ...build, holding: "Castle" as HoldingType })).toBe(run);
  expect(applyOrder(run, tend)).toBe(run);

  const built = applyOrder(run, build);
  expect(built.orders).toBe(3);
  expect(built.valley[plotIndex].holding).toEqual({ type, tier: 1 });
  expect(built.draftHand).toHaveLength(3);
  expect(built.draftHand).not.toContain(type);
  expect(run.valley[plotIndex].holding).toBeNull();
  expect(applyOrder(built, { ...build, holding: built.draftHand[0] })).toBe(built);

  const tended = applyOrder(built, tend);
  const maxTier = applyOrder(tended, tend);
  expect(tended.valley[plotIndex].holding!.tier).toBe(2);
  expect(maxTier.valley[plotIndex].holding!.tier).toBe(3);
  expect(maxTier.orders).toBe(1);
  expect(applyOrder(maxTier, tend)).toBe(maxTier);
});

test("Clear grants 10 Harvest and Redraw deterministically deals fresh Holdings", () => {
  const run = startRun("clear the Valley");
  const [plotIndex] = plotsOf(run, "Brambles");
  const clear: Order = { type: "Clear", plotIndex };
  const redraw: Order = { type: "Redraw" };
  const cleared = applyOrder(run, clear);

  expect(cleared.orders).toBe(3);
  expect(cleared.valley[plotIndex]).toEqual({ terrain: "Meadow", holding: null });
  expect(calculateHarvest(cleared).clearBonus).toBe(10);
  expect(applyOrder(cleared, clear)).toBe(cleared);

  const redrawn = applyOrder(cleared, redraw);
  expect(redrawn.orders).toBe(2);
  expect(redrawn.draftHand).toHaveLength(3);
  expect(redrawn.draftHand.some(type => run.draftHand.includes(type))).toBe(false);
  expect(applyOrder(cleared, redraw)).toEqual(redrawn);
  expect(redrawn.valley).toEqual(cleared.valley);
});

test("Producers harvest their terrain and Holding neighbors at their Tier", () => {
  const harvest = harvestFrom({
    0: holding("Farm", 2), 1: { terrain: "River" }, 5: { terrain: "River" },
    6: holding("Farm"), 7: holding("Orchard"), 8: holding("Farm"), 12: holding("Orchard"),
    10: holding("Quarry"),
    15: { ...holding("Quarry"), terrain: "Hill" },
    23: { terrain: "Hill" }, 24: holding("Quarry", 3),
  });
  expect(harvestAt(harvest, 0)).toBe(42);
  expect(harvestAt(harvest, 7)).toBe(21);
  expect(harvestAt(harvest, 15)).toBe(13);
  expect(harvestAt(harvest, 24)).toBe(39);
  expect(harvestAt(harvest, 10)).toBe(13);
  expect(harvestFrom({ 10: holding("Quarry") }).total).toBe(8);
});

test("Mill, Market, and Hearth stack orthogonally with Tier and distinct Holding types", () => {
  const harvest = harvestFrom({
    6: holding("Orchard"), 7: holding("Mill", 2),
    10: holding("Orchard"), 11: holding("Market", 2), 12: holding("Farm", 2), 13: holding("Hearth", 3),
    16: holding("Quarry"), 17: { terrain: "River" }, 19: holding("Quarry"),
  });
  expect(harvestAt(harvest, 12)).toBe(420); // (6 + 4) × 2 × 1.5 × 2 × 4 × 1.75
  expect(harvestAt(harvest, 16)).toBe(32); // Market boosts Quarry too.
  expect(harvestAt(harvest, 19)).toBe(8); // Diagonal Hearth gives no boost.
});

test("adjacency is orthogonal and never wraps around the Valley's edge", () => {
  const farmWith = (farm: number, mill: number) => harvestFrom({ [farm]: holding("Farm"), [mill]: holding("Mill") }).total;
  expect(farmWith(12, 7)).toBe(13.5); // 6 × 1.5 × 1.5 from the Mill above.
  expect(farmWith(12, 6)).toBe(9); // A diagonal Mill is no neighbor.
  expect(farmWith(4, 5)).toBe(9); // E1 and A2 sit on different rows.
  expect(farmWith(5, 4)).toBe(9);
  expect(farmWith(20, 24)).toBe(9); // Opposite ends of the last row.
});

test("Spring grows crops, Summer boosts River and Market bonuses, and Autumn repeats Tier 2+ Holdings", () => {
  const plots: PlotOverrides = {
    0: holding("Farm", 2), 1: { terrain: "River" }, 5: holding("Market", 2),
    6: holding("Quarry"), 15: holding("Orchard"),
  };
  expect(harvestFrom(plots, "Spring").total).toBe(121.5);
  expect(harvestFrom(plots, "Summer").total).toBe(133);
  expect(harvestFrom(plots, "Autumn").total).toBe(437);
});

test("Winter makes Farms and Orchards dormant unless warmed and leaves Quarry active", () => {
  const harvest = harvestFrom({
    0: holding("Farm"), 3: holding("Mill"), 4: holding("Farm"),
    6: holding("Orchard"), 7: holding("Hearth"), 12: holding("Farm"),
    14: holding("Orchard"), 19: holding("Mill"),
    23: { terrain: "Hill" }, 24: holding("Quarry"),
  }, "Winter");
  expect(harvestAt(harvest, 0)).toBe(0);
  expect(harvestAt(harvest, 4)).toBe(9);
  expect(harvestAt(harvest, 6)).toBe(6.25);
  expect(harvestAt(harvest, 12)).toBe(7.5);
  expect(harvestAt(harvest, 14)).toBe(0);
  expect(harvestAt(harvest, 24)).toBe(13);
  expect(harvest.total).toBe(35.75);
});

test("a Hearth beside a Mill boosts the Mill's bonus without a recursive chain", () => {
  const plots: PlotOverrides = { 0: holding("Farm"), 1: holding("Mill") };
  expect(harvestFrom(plots).total).toBe(13.5);
  expect(harvestFrom({ ...plots, 2: holding("Hearth") }).total).toBe(14.625);
  expect(harvestFrom({ ...plots, 2: holding("Hearth"), 3: holding("Hearth") }).total).toBe(14.625);
});

test("Harvest Cascade lists Holdings in Valley order and shows the Multiplier that boosts a Producer", () => {
  const harvest = harvestFrom({ 0: holding("Farm"), 1: holding("Mill"), 2: holding("Hearth"), 24: holding("Market") });
  expect(harvest.steps).toMatchObject([
    { plotIndex: 0, kind: "Producer", type: "Farm", total: 14.625, harvest: 14.625 },
    { plotIndex: 1, kind: "Multiplier", type: "Mill", factor: 1.625, applies: true, harvest: 0 },
    { plotIndex: 2, kind: "Multiplier", type: "Hearth", bonusFactor: 1.25, harvest: 0 },
    { plotIndex: 24, kind: "Multiplier", type: "Market", applies: false, harvest: 0 },
  ]);
});

test("a Plot cleared and built on in the same Season animates once with both contributions", () => {
  let run = startRun("ledger-demo");
  const [plotIndex] = plotsOf(run, "Brambles");
  run = applyOrder(run, { type: "Clear", plotIndex });
  run = applyOrder(run, { type: "Build", holding: "Quarry", plotIndex });
  const { steps, total } = endSeason(run).harvest!;
  expect(steps).toMatchObject([{ kind: "Producer", clearedHarvest: 10, harvest: 23 }]);
  expect(total).toBe(23);
});

test("the fourth Order closes the Season and its surplus cannot pay the next Quota", () => {
  let run = startRun("work the Valley");
  for (const plotIndex of plotsOf(run, "Brambles")) run = applyOrder(run, { type: "Clear", plotIndex });
  expect(run.orders).toBe(0);
  expect(run.harvest).toMatchObject({ total: 40, passed: true });

  run = advanceSeason(run, { charterId: neutralCharter(run).id });
  expect(run.orders).toBe(4);
  expect(run.season.quota).toBe(50);
  const [plotIndex] = plotsOf(run, "Hill");
  run = applyOrder(run, { type: "Build", holding: "Quarry", plotIndex });
  run = applyOrder(run, { type: "Tend", plotIndex });
  run = applyOrder(run, { type: "Tend", plotIndex });
  run = applyOrder(run, { type: "Redraw" });
  expect(run.harvest).toMatchObject({ total: 39, passed: false });
  expect(advanceSeason(run)).toBe(run);
  expect(applyOrder(run, { type: "Redraw" })).toBe(run);
});

test("a cleared Quota offers three seeded Charters and a full set requires an explicit swap", () => {
  const clearQuota = (seed: string) => {
    const run = startRun(seed);
    return endSeason({ ...run, valley: run.valley.map((): Plot => ({ terrain: "Hill", ...holding("Quarry", 3) })) });
  };
  let run = clearQuota("Charter draft");
  expect(run.charterDraft).toEqual(clearQuota("Charter draft").charterDraft);
  expect(run.charters).toHaveLength(0);
  expect(run.charterDraft).toHaveLength(3);
  expect(new Set(run.charterDraft.map(({ id }) => id)).size).toBe(3);
  expect(advanceSeason(run)).toBe(run);
  expect(advanceSeason(run, { charterId: "not offered" })).toBe(run);

  const pool = new Set<string>();
  for (let seed = 0; seed < 32; seed += 1) {
    for (const { id } of clearQuota(`Charter pool ${seed}`).charterDraft) pool.add(id);
  }
  expect(pool.size).toBe(12);

  for (let season = 1; season <= 4; season += 1) {
    const [offered] = run.charterDraft;
    run = endSeason(advanceSeason(run, { charterId: offered.id }));
    expect(run.charters).toHaveLength(season);
    expect(run.charters.at(-1)!.id).toBe(offered.id);
    expect(run.charterDraft.some(({ id }) => run.charters.some(active => active.id === id))).toBe(false);
  }
  const charterId = run.charterDraft[0].id;
  expect(advanceSeason(run, { charterId })).toBe(run);
  expect(advanceSeason(run, { charterId, replaceSlot: 4 })).toBe(run);
  const swapped = advanceSeason(run, { charterId, replaceSlot: 1 });
  expect(swapped.charters.map(({ id }) => id)).toEqual([
    run.charters[0].id, charterId, run.charters[2].id, run.charters[3].id,
  ]);
  expect(swapped.season.number).toBe(6);
});

test("the drafted Land Grant changes Clear Harvest beginning the next Season", () => {
  let run = startRun("ledger-demo");
  const brambles = plotsOf(run, "Brambles");
  for (const plotIndex of brambles.slice(0, 3)) run = applyOrder(run, { type: "Clear", plotIndex });
  run = endSeason(run);
  expect(run.harvest!.total).toBe(30);
  run = advanceSeason(run, { charterId: "clear-bonus" });
  run = applyOrder(run, { type: "Clear", plotIndex: brambles[3] });
  const harvest = endSeason(run).harvest!;
  expect(harvest.steps[0].harvest).toBe(15);
  expect(harvest.clearBonus).toBe(15);
  expect(harvest.total).toBe(15);
});

test("each of the 12 Charters changes the Harvest by its stated amount", () => {
  const farmByRiver: PlotOverrides = { 0: holding("Farm"), 1: { terrain: "River" } };
  const farmByMill: PlotOverrides = { 0: holding("Farm"), 1: holding("Mill") };
  const examples: [id: string, plots: PlotOverrides, season: SeasonName, without: number, withCharter: number][] = [
    ["river-farms", farmByRiver, "Autumn", 10, 12], // 6 + (4 + 2)
    ["orchard-neighbors", { 0: holding("Orchard"), 1: holding("Farm") }, "Autumn", 14, 16], // 6 + 5 + (3 + 2)
    ["hill-quarries", { 0: { ...holding("Quarry"), terrain: "Hill" } }, "Spring", 13, 17], // 8 + 5 + 4
    ["hill-quarries", { 0: holding("Quarry") }, "Spring", 8, 8], // No Hill, no bonus.
    ["mill-bonus", farmByMill, "Autumn", 9, 10.5], // 6 × (1 + 0.5 + 0.25)
    ["market-bonus", { 0: holding("Quarry"), 1: holding("Market") }, "Spring", 12, 14], // 8 × (1 + 0.75)
    ["hearth-bonus", { 0: holding("Quarry"), 1: holding("Hearth") }, "Spring", 10, 12], // 8 × (1 + 0.5)
    ["hearth-bonus", { ...farmByMill, 2: holding("Hearth") }, "Autumn", 9.75, 10.5], // 6 × (1 + 0.5 × 1.5)
    ["winter-crops", { 0: holding("Farm"), 1: holding("Orchard") }, "Winter", 0, 14], // 6 + 5 + 3
    ["tended-producers", { 0: holding("Quarry", 2) }, "Spring", 16, 20], // 8 × 2 + 4
    ["tended-producers", { 0: holding("Quarry") }, "Spring", 8, 8], // Tier 1 is not tended.
    ["spring-crops", { 0: holding("Farm") }, "Spring", 9, 12], // 6 × (1.5 + 0.5)
    ["summer-trade", farmByRiver, "Summer", 12, 14], // 6 + 4 × (1.5 + 0.5)
    ["meadow-producers", { 0: holding("Quarry") }, "Spring", 8, 11], // 8 + 3
    ["meadow-producers", { 0: { ...holding("Quarry"), terrain: "Hill" } }, "Spring", 13, 13], // Not a Meadow.
  ];
  expect(new Set([...examples.map(([id]) => id), "clear-bonus"])).toEqual(new Set(CHARTERS.map(({ id }) => id)));
  expect(CHARTERS).toHaveLength(12);
  for (const [id, plots, season, without, withCharter] of examples) {
    expect(harvestFrom(plots, season).total, `${id} without`).toBe(without);
    expect(harvestFrom(plots, season, [id]).total, `${id} with`).toBe(withCharter);
  }
});

test("a Season's rule text reflects the Charters that change it", () => {
  expect(seasonAt(1).modifier).toBe("Farms & Orchards +50%.");
  expect(seasonAt(5, [charter("spring-crops")]).modifier).toBe("Farms & Orchards +100%.");
  expect(seasonAt(2).modifier).toBe("River & Market bonuses +50%.");
  expect(seasonAt(2, [charter("summer-trade")]).modifier).toBe("River & Market bonuses +100%.");
  expect(seasonAt(3).modifier).toBe("Tier 2+ Holdings score twice.");
  expect(seasonAt(4).modifier).toBe("Dormant: adjacent Hearth, or Mill for Farms.");
  expect(seasonAt(4, [charter("winter-crops")]).modifier).toBe("Frost Cloth keeps crops active.");
});

test("eight escalating Quotas lead to Victory and optional Endless Seasons with Cumulative Harvest", () => {
  let run = startRun("Two years");
  run = {
    ...run,
    // Quarries and Markets in a checkerboard out-harvest every Quota here.
    valley: run.valley.map((_, index): Plot => ({ terrain: "Hill", ...holding(index % 2 ? "Market" : "Quarry", 3) })),
  };
  const quotas = [30, 50, 100, 170, 310, 570, 1020, 1840, 3310];
  const seasons = ["Spring", "Summer", "Autumn", "Winter", "Spring", "Summer", "Autumn", "Winter", "Spring"];
  let cumulative = 0;
  for (const [index, quota] of quotas.entries()) {
    expect(run.season).toMatchObject({ number: index + 1, name: seasons[index], quota });
    run = endSeason(run);
    expect(run.harvest!.passed).toBe(true);
    expect(outcomeOf(run)).toBe(index === 7 ? "Victory" : "Quota met");
    cumulative += run.harvest!.total;
    expect(run.cumulativeHarvest).toBe(cumulative);
    expect(endSeason(run)).toBe(run);
    if (index === 7) {
      expect(run.season.year).toBe(2);
      expect(run.charterDraft).toHaveLength(3);
      expect(advanceSeason(run)).toBe(run);
      const { id } = neutralCharter(run);
      expect(advanceSeason(run, { charterId: id })).toBe(run);
      run = advanceSeason(run, { charterId: id, replaceSlot: 0 });
      expect(run.charters[0].id).toBe(id);
      expect(run.season.year).toBe(3);
    } else if (index < 7) {
      run = advanceSeason(run, { charterId: neutralCharter(run).id, replaceSlot: index >= 4 ? 0 : undefined });
    }
  }
  run = advanceSeason(run, { charterId: run.charterDraft[0].id, replaceSlot: 0 });
  const valley = run.valley.map((_, index): Plot => ({ terrain: index === 0 ? "Brambles" : "Meadow", holding: null }));
  run = endSeason(applyOrder({ ...run, valley }, { type: "Clear", plotIndex: 0 }));
  expect(run.harvest!.passed).toBe(false);
  expect(outcomeOf(run)).toBe("Quota missed");
  expect(run.cumulativeHarvest).toBe(cumulative + run.harvest!.total);
  expect(run.charterDraft).toEqual([]);
  expect(advanceSeason(run)).toBe(run);
});

test("ending a Season early seals the Harvest and an exact Quota passes", () => {
  let run = startRun("early Harvest");
  expect(outcomeOf(run)).toBeNull();
  expect(advanceSeason(run)).toBe(run);
  const brambles = plotsOf(run, "Brambles");
  for (const plotIndex of brambles.slice(0, 3)) run = applyOrder(run, { type: "Clear", plotIndex });
  expect(run.orders).toBe(1);
  expect(run.harvest).toBeNull();

  run = endSeason(run);
  expect(run.harvest).toMatchObject({ total: 30, passed: true });
  expect(endSeason(run)).toBe(run);
  expect(applyOrder(run, { type: "Clear", plotIndex: brambles[3] })).toBe(run);
});

test("the first deal always offers a producer without duplicate cards", () => {
  for (let i = 0; i < 100; i++) {
    const { draftHand } = startRun("trial-" + i);
    expect(new Set(draftHand).size).toBe(3);
    expect(draftHand.some(type => ["Farm", "Orchard", "Quarry"].includes(type))).toBe(true);
  }
});

test("Wild Growth rewards clearing and building in the same season", () => {
  const run = startRun("remix:field");
  const plotIndex = run.valley.findIndex(plot => plot.terrain === "Brambles");
  const cleared = applyOrder(run, { type: "Clear", plotIndex });
  expect(cleared.orders).toBe(4);
  const second = applyOrder(cleared, { type: "Clear", plotIndex: plotsOf(cleared, "Brambles")[0] });
  expect(second.orders).toBe(3);
  const built = applyOrder(cleared, { type: "Build", holding: run.draftHand[0], plotIndex });
  expect(built.valley[plotIndex].holding?.tier).toBe(2);
  expect(built.orders).toBe(3);
});
