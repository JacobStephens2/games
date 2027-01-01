import { isRemix } from "../kit/remix";
import type { Charter } from "./charters";
import {
  clearHarvestBonus, freeClear, holdingEffect, VALLEY_WIDTH,
  type CascadeStep, type Harvest, type HoldingType, type MultiplierResult, type Order, type Plot, type ProducerResult,
  type Run, type Season, type Terrain,
} from "./simulation";

type HoldingEffect = ReturnType<typeof holdingEffect>;

const HOLDING_DETAILS: Record<HoldingType, (effect: HoldingEffect) => string> = {
  Farm: ({ base, bonus, terrain }) => `${base} + ${bonus} per ${terrain}`,
  Orchard: ({ base, bonus, targets }) => `${base} + ${bonus} per ${targets.join(" or ")}`,
  Quarry: ({ base, bonus, terrain }) => `${base} + ${bonus} near ${terrain}`,
  Mill: ({ bonus, targets }) => `×${1 + bonus} ${targets.join(" & ")}`,
  Market: ({ bonus }) => `+${bonus}× per neighbor type`,
  Hearth: ({ bonus }) => `×${1 + bonus} & Winter warmth`,
};
const TERRAIN_DETAILS: Record<Exclude<Terrain, "Brambles">, string> = {
  Meadow: "Choose a Holding to build on this Meadow.",
  Hill: "Choose a Holding to build on this Hill. Quarries gain Harvest here.",
  River: "This River boosts Harvest for adjacent Farms.",
};
const harvestFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 8 });

/** Harvest as the page prints it: grouped thousands, and fractions only where a Multiplier left one. */
export const formatHarvest = (amount: number) => harvestFormat.format(amount);

export function plotName(index: number) {
  return `Plot ${"ABCDE"[index % VALLEY_WIDTH]}${Math.floor(index / VALLEY_WIDTH) + 1}`;
}

export function describeHolding(type: HoldingType, tier = 1) {
  return HOLDING_DETAILS[type](holdingEffect(type, tier));
}

export function plotLabel({ terrain, holding }: Plot, index: number, dormant: boolean) {
  const place = `${plotName(index)}, ${terrain}`;
  return holding ? `${place}, ${holding.type}, Tier ${holding.tier}${dormant ? ", dormant" : ""}` : place;
}

/** What the status line says when the player inspects a Plot. */
export function plotSummary(run: Run, index: number) {
  const { terrain, holding } = run.valley[index];
  if (holding) return `${holding.type}, Tier ${holding.tier}. ${describeHolding(holding.type, holding.tier)}.`;
  if (terrain === "Brambles") return `Clear these Brambles for +${formatHarvest(clearHarvestBonus(run))} Harvest.${freeClear(run) ? " First Clear is free." : ""}`;
  return TERRAIN_DETAILS[terrain];
}

/** What the status line says once an Order is spent. It reads the Run the Order was spent on. */
export function orderStatus(run: Run, order: Order) {
  switch (order.type) {
    case "Build":
      return `Built ${order.holding} on ${plotName(order.plotIndex)}.`;
    case "Tend": {
      const { holding } = run.valley[order.plotIndex];
      return holding ? `Tended ${holding.type} to Tier ${holding.tier + 1}.` : "";
    }
    case "Clear":
      return `${plotName(order.plotIndex)} cleared. +${formatHarvest(clearHarvestBonus(run))} Harvest.`
        + (isRemix(run.seed) ? " Build here this season for Tier 2." : "");
    case "Redraw":
      return "Draft Hand redrawn.";
  }
}

/** What the status line says when the player picks a Holding from the Draft Hand, or puts it back. */
export function draftHandPrompt(selected: HoldingType | null) {
  return selected ? `Build ${selected} on a free Meadow or Hill.` : "Choose a Holding or inspect a Plot.";
}

/** What the status line says when Harvest now seals a Season with Orders left. */
export const EARLY_HARVEST_STATUS = "Season ended.";

/** What the status line says when a drafted Charter opens the next Season. */
export function seasonOpening({ name }: Season) {
  return `${name} begins. ${draftHandPrompt(null)}`;
}

function holdingOutput(result: ProducerResult | MultiplierResult) {
  if (result.kind === "Producer") return result.total;
  return result.applies ? result.factor : result.bonusFactor ?? 1;
}

/** A draft keeps each Holding in place. Compare its output without one-time Clear rewards. */
export function seasonChanges(previous: Harvest, opening: Harvest) {
  const before = new Map(previous.steps.map(step => [step.plotIndex, step]));
  const changes = [];
  for (const step of opening.steps) {
    const old = before.get(step.plotIndex);
    if (!old || old.kind === "Clear" || step.kind === "Clear") continue;
    const from = holdingOutput(old);
    const to = holdingOutput(step);
    if (from !== to) changes.push({ plotIndex: step.plotIndex, from, to, multiplier: step.kind === "Multiplier" });
  }
  return changes;
}

/** What the Charter draft asks once every Charter slot is full. */
export function charterSwapPrompt({ name }: Charter) {
  return `Choose which Charter to replace with ${name}.`;
}

function holdingValue(result: ProducerResult | MultiplierResult) {
  if (result.kind === "Producer") {
    if (result.dormant) return "Dormant";
    const yielded = `+${formatHarvest(result.total)}`;
    return result.multiplier > 1 ? `${yielded} (×${formatHarvest(result.multiplier)})` : yielded;
  }
  const bonus = result.bonusFactor ? `×${formatHarvest(result.bonusFactor)} Multiplier bonus` : "";
  if (result.applies) return `×${formatHarvest(result.factor)}${bonus ? ` & ${bonus}` : ""}`;
  return bonus || "No boost";
}

/** What a Plot adds or multiplies in the Harvest Cascade, shown in the pop above it. */
export function cascadeValue(step: CascadeStep) {
  const cleared = step.clearedHarvest ? `+${formatHarvest(step.clearedHarvest)} Clear` : "";
  return step.kind === "Clear" ? cleared : [holdingValue(step), cleared].filter(Boolean).join(" · ");
}

export function cascadeLine(step: CascadeStep) {
  const subject = step.kind === "Clear" ? "Cleared Brambles" : step.type;
  return `${subject} · ${plotName(step.plotIndex)} · ${cascadeValue(step)}`;
}

/** The sealed Harvest as label and value pairs: each Holding, then the Brambles cleared this Season. */
export function breakdownLines({ steps, clearBonus }: Harvest): [label: string, value: string][] {
  const lines = steps.flatMap((step): [string, string][] => step.kind === "Clear"
    ? []
    : [[`${step.type} · ${plotName(step.plotIndex)} · Tier ${step.tier}`, holdingValue(step)]]);
  if (clearBonus) lines.push(["Cleared Brambles", `+${formatHarvest(clearBonus)}`]);
  return lines.length ? lines : [["No Producers or cleared Brambles", "0"]];
}

export function seasonReached({ number, year, name }: Season) {
  return `${number} (Year ${year} ${name})`;
}

/** The Share Card's metric lines for a finished Run. */
export function shareMetrics({ cumulativeHarvest, season }: Pick<Run, "cumulativeHarvest" | "season">) {
  return [`Cumulative Harvest: ${formatHarvest(cumulativeHarvest)}`, `Season reached: ${seasonReached(season)}`];
}
