import { expect, test } from "vitest";
import {
  breakdownLines, cascadeLine, cascadeValue, charterSwapPrompt, describeHolding, draftHandPrompt, EARLY_HARVEST_STATUS,
  orderStatus, plotLabel, plotName, plotSummary, seasonChanges, seasonOpening, seasonReached, shareMetrics,
} from "./describe";
import { CHARTERS } from "./charters";
import { applyOrder, calculateHarvest, endSeason, seasonAt, startRun } from "./simulation";
import { holding, onMeadows, plotsOf, type PlotOverrides } from "./test-helpers";

const runWith = (plots: PlotOverrides) => onMeadows(startRun("ledger-demo"), plots);

test("a new Season shows changed yields and boosts on their own Plots, including dormancy", () => {
  const run = runWith({ 1: holding("Farm"), 2: holding("Market"), 20: holding("Quarry") });
  const summer = calculateHarvest({ ...run, season: seasonAt(2) });
  const winter = calculateHarvest({ ...run, season: seasonAt(4) });
  expect(seasonChanges(summer, winter)).toEqual([
    { plotIndex: 1, from: 10.5, to: 0, multiplier: false },
    { plotIndex: 2, from: 1.75, to: 1, multiplier: true },
  ]);
});

test("Plots are named by column letter and row number", () => {
  expect([0, 6, 12, 24].map(plotName)).toEqual(["Plot A1", "Plot B2", "Plot C3", "Plot E5"]);
});

test("each Holding states its effect at its Tier", () => {
  expect(describeHolding("Farm")).toBe("6 + 4 per River");
  expect(describeHolding("Orchard")).toBe("5 + 3 per Farm or Orchard");
  expect(describeHolding("Quarry")).toBe("8 + 5 near Hill");
  expect(describeHolding("Mill", 2)).toBe("×2 Farm & Orchard");
  expect(describeHolding("Market")).toBe("+0.5× per neighbor type");
  expect(describeHolding("Hearth")).toBe("×1.25 & Winter warmth");
  expect(describeHolding("Hearth", 2)).toBe("×1.5 & Winter warmth");
});

test("a Plot's label names its terrain, Holding, Tier and dormancy", () => {
  const run = runWith({ 6: { terrain: "Hill", ...holding("Quarry", 2) }, 7: holding("Farm") });
  expect(plotLabel(run.valley[0], 0, false)).toBe("Plot A1, Meadow");
  expect(plotLabel(run.valley[6], 6, false)).toBe("Plot B2, Hill, Quarry, Tier 2");
  expect(plotLabel(run.valley[7], 7, true)).toBe("Plot C2, Meadow, Farm, Tier 1, dormant");
});

test("inspecting a Plot says what it holds or what the player can do there", () => {
  const run = runWith({
    0: holding("Hearth", 2), 1: { terrain: "Brambles" }, 2: { terrain: "River" }, 3: { terrain: "Hill" },
  });
  expect(plotSummary(run, 0)).toBe("Hearth, Tier 2. ×1.5 & Winter warmth.");
  expect(plotSummary(run, 1)).toBe("Clear these Brambles for +10 Harvest.");
  expect(plotSummary(run, 2)).toBe("This River boosts Harvest for adjacent Farms.");
  expect(plotSummary(run, 3)).toBe("Choose a Holding to build on this Hill. Quarries gain Harvest here.");
  expect(plotSummary(run, 4)).toBe("Choose a Holding to build on this Meadow.");
});

test("the status line reports each Order as it is spent", () => {
  const run = runWith({ 6: { terrain: "Hill" }, 7: holding("Quarry", 2), 8: { terrain: "Brambles" } });
  expect(orderStatus(run, { type: "Build", plotIndex: 6, holding: "Quarry" })).toBe("Built Quarry on Plot B2.");
  expect(orderStatus(run, { type: "Tend", plotIndex: 7 })).toBe("Tended Quarry to Tier 3.");
  expect(orderStatus(run, { type: "Clear", plotIndex: 8 })).toBe("Plot D2 cleared. +10 Harvest.");
  expect(orderStatus(run, { type: "Redraw" })).toBe("Draft Hand redrawn.");

  const landGrant = CHARTERS.filter(({ id }) => id === "clear-bonus");
  expect(orderStatus({ ...run, charters: landGrant }, { type: "Clear", plotIndex: 8 })).toBe("Plot D2 cleared. +15 Harvest.");
});

test("picking a Holding from the Draft Hand says where it can be built", () => {
  expect(draftHandPrompt("Mill")).toBe("Build Mill on a free Meadow or Hill.");
  expect(draftHandPrompt(null)).toBe("Choose a Holding or inspect a Plot.");
});

test("the status line marks an early Harvest, the next Season and a full set of Charters", () => {
  expect(EARLY_HARVEST_STATUS).toBe("Season ended.");
  expect(seasonOpening(seasonAt(2))).toBe("Summer begins. Choose a Holding or inspect a Plot.");
  expect(charterSwapPrompt(CHARTERS[0])).toBe("Choose which Charter to replace with River Rights.");
});

test("the Harvest Cascade reads each step as its Holding, Plot and value", () => {
  const { steps } = calculateHarvest(runWith({
    0: holding("Farm"), 1: holding("Mill"), 2: holding("Hearth"), 10: holding("Quarry"), 24: holding("Market"),
  }));
  expect(steps.map(cascadeLine)).toEqual([
    "Farm · Plot A1 · +14.625 (×1.625)",
    "Mill · Plot B1 · ×1.625",
    "Hearth · Plot C1 · ×1.25 Multiplier bonus",
    "Quarry · Plot A3 · +8",
    "Market · Plot E5 · No boost",
  ]);
});

test("a Hearth that boosts a Producer and a Multiplier shows both", () => {
  const { steps } = calculateHarvest(runWith({ 0: holding("Farm"), 1: holding("Hearth"), 6: holding("Mill"), 5: holding("Farm") }));
  expect(cascadeValue(steps[1])).toBe("×1.25 & ×1.25 Multiplier bonus");
});

test("a dormant crop and cleared Brambles read plainly in the Cascade", () => {
  let run = startRun("ledger-demo");
  const [first, second] = plotsOf(run, "Brambles");
  run = applyOrder(run, { type: "Clear", plotIndex: first });
  run = applyOrder(run, { type: "Clear", plotIndex: second });
  run = applyOrder(run, { type: "Build", plotIndex: second, holding: "Quarry" });
  const cleared = endSeason(run).harvest!;
  expect(cleared.steps.map(cascadeLine)).toEqual([
    "Cleared Brambles · Plot B1 · +10 Clear",
    "Quarry · Plot C2 · +13 · +10 Clear",
  ]);

  const winter = runWith({ 0: holding("Farm") });
  const dormant = calculateHarvest({ ...winter, season: { ...winter.season, name: "Winter" } });
  expect(dormant.steps.map(cascadeValue)).toEqual(["Dormant"]);
});

test("the Harvest breakdown lists Holdings, then cleared Brambles, or says nothing was harvested", () => {
  let run = startRun("ledger-demo");
  const [brambles] = plotsOf(run, "Brambles");
  run = applyOrder(run, { type: "Clear", plotIndex: brambles });
  run = applyOrder(run, { type: "Build", plotIndex: 6, holding: "Quarry" });
  expect(breakdownLines(endSeason(run).harvest!)).toEqual([
    ["Quarry · Plot B2 · Tier 1", "+13"],
    ["Cleared Brambles", "+10"],
  ]);
  expect(breakdownLines(endSeason(startRun("ledger-demo")).harvest!)).toEqual([["No Producers or cleared Brambles", "0"]]);
});

test("the Share Card reports Cumulative Harvest and the Season reached", () => {
  const run = endSeason({ ...runWith({ 0: holding("Quarry", 3) }), cumulativeHarvest: 38.25 });
  expect(seasonReached(run.season)).toBe("1 (Year 1 Spring)");
  expect(shareMetrics(run)).toEqual(["Cumulative Harvest: 62.25", "Season reached: 1 (Year 1 Spring)"]);
  expect(seasonReached({ ...run.season, number: 10, year: 3, name: "Summer" })).toBe("10 (Year 3 Summer)");
});
