import { createRandom } from "../shared/seed.js";

export const VALLEY_WIDTH = 5;
export const ORDERS_PER_SEASON = 4;

const TERRAIN = [
  ...Array(12).fill("Meadow"),
  ...Array(5).fill("River"),
  ...Array(4).fill("Hill"),
  ...Array(4).fill("Brambles"),
];
const HOLDINGS = ["Farm", "Orchard", "Quarry", "Mill", "Market", "Hearth"];
const SEASONS = ["Spring", "Summer", "Autumn", "Winter"];
const DRAFT_SIZE = 3;
export const CLEAR_BONUS = 10;

function seasonAt(number) {
  return { number, name: SEASONS[(number - 1) % SEASONS.length], quota: 30 + (number - 1) * 10 };
}

function shuffledHoldings(seed, deal) {
  return createRandom(JSON.stringify([seed, "Draft Hand", deal])).shuffle(HOLDINGS);
}

export function startRun(seed) {
  return {
    seed,
    valley: createRandom(seed).shuffle(TERRAIN).map((terrain) => ({ terrain, holding: null })),
    draftHand: shuffledHoldings(seed, 0).slice(0, DRAFT_SIZE),
    deal: 0,
    season: seasonAt(1),
    orders: ORDERS_PER_SEASON,
    clearBonus: 0,
    harvest: null,
  };
}

export function canApplyOrder(run, { type, plotIndex, holding }) {
  if (run.harvest || run.orders === 0) return false;

  const plot = Number.isInteger(plotIndex) ? run.valley[plotIndex] : undefined;
  switch (type) {
    case "Build":
      return plot?.holding === null && (plot.terrain === "Meadow" || plot.terrain === "Hill")
        && run.draftHand.includes(holding);
    case "Tend":
      return Boolean(plot?.holding && plot.holding.tier < 3);
    case "Clear":
      return plot?.terrain === "Brambles";
    case "Redraw":
      return true;
    default:
      return false;
  }
}

export function applyOrder(run, order) {
  if (!canApplyOrder(run, order)) return run;

  const next = { ...run, orders: run.orders - 1 };
  const { plotIndex, holding } = order;
  const plot = run.valley[plotIndex];

  switch (order.type) {
    case "Build": {
      next.valley = run.valley.with(plotIndex, { ...plot, holding: { type: holding, tier: 1 } });
      next.deal += 1;
      const replacement = shuffledHoldings(run.seed, next.deal).find((type) => !run.draftHand.includes(type));
      next.draftHand = run.draftHand.map((type) => type === holding ? replacement : type);
      break;
    }
    case "Tend":
      next.valley = run.valley.with(plotIndex, { ...plot, holding: { ...plot.holding, tier: plot.holding.tier + 1 } });
      break;
    case "Clear":
      next.valley = run.valley.with(plotIndex, { terrain: "Meadow", holding: null });
      next.clearBonus += CLEAR_BONUS;
      break;
    case "Redraw":
      next.deal += 1;
      next.draftHand = shuffledHoldings(run.seed, next.deal).filter((type) => !run.draftHand.includes(type));
      break;
  }

  return next.orders === 0 ? endSeason(next) : next;
}

function adjacentPlots(valley, index) {
  const column = index % VALLEY_WIDTH;
  const neighbors = [];
  if (index >= VALLEY_WIDTH) neighbors.push(index - VALLEY_WIDTH);
  if (column > 0) neighbors.push(index - 1);
  if (column < VALLEY_WIDTH - 1) neighbors.push(index + 1);
  if (index < valley.length - VALLEY_WIDTH) neighbors.push(index + VALLEY_WIDTH);
  return neighbors.map((plotIndex) => ({ ...valley[plotIndex], plotIndex }));
}

function producerYield(plot, neighbors) {
  switch (plot.holding.type) {
    case "Farm":
      return 6 + 4 * neighbors.filter(({ terrain }) => terrain === "River").length;
    case "Orchard":
      return 5 + 3 * neighbors.filter(({ holding }) => isCrop(holding?.type)).length;
    case "Quarry":
      return plot.terrain === "Hill" || neighbors.some(({ terrain }) => terrain === "Hill") ? 13 : 8;
    default:
      return null;
  }
}

function isCrop(type) {
  return type === "Farm" || type === "Orchard";
}

function multiplierFor(valley, neighbor, producer) {
  switch (neighbor.holding?.type) {
    case "Mill":
      return isCrop(producer) ? 1 + 0.5 * neighbor.holding.tier : 1;
    case "Market": {
      const types = adjacentPlots(valley, neighbor.plotIndex).flatMap(({ holding }) => holding ? [holding.type] : []);
      return 1 + 0.5 * neighbor.holding.tier * new Set(types).size;
    }
    case "Hearth":
      return 1 + 0.25 * neighbor.holding.tier;
    default:
      return 1;
  }
}

export function calculateHarvest({ valley, season, clearBonus }) {
  const holdings = [];
  for (const [plotIndex, plot] of valley.entries()) {
    if (!plot.holding) continue;

    const neighbors = adjacentPlots(valley, plotIndex);
    const yieldPerTier = producerYield(plot, neighbors);
    if (yieldPerTier === null) continue;

    const { type, tier } = plot.holding;
    const dormant = season.name === "Winter" && isCrop(type) && !neighbors.some(({ holding }) => (
      holding?.type === "Hearth" || (holding?.type === "Mill" && type === "Farm")
    ));
    const base = dormant ? 0 : yieldPerTier * tier;
    const multiplier = neighbors.reduce((factor, neighbor) => factor * multiplierFor(valley, neighbor, type), 1);
    holdings.push({ plotIndex, type, tier, base, multiplier, dormant, total: base * multiplier });
  }

  const total = holdings.reduce((sum, holding) => sum + holding.total, clearBonus);
  return { holdings, clearBonus, total, passed: total >= season.quota };
}

export function endSeason(run) {
  return run.harvest ? run : { ...run, harvest: calculateHarvest(run) };
}

export function advanceSeason(run) {
  if (!run.harvest?.passed) return run;

  const deal = run.deal + 1;
  return {
    ...run,
    deal,
    draftHand: shuffledHoldings(run.seed, deal).slice(0, DRAFT_SIZE),
    season: seasonAt(run.season.number + 1),
    orders: ORDERS_PER_SEASON,
    clearBonus: 0,
    harvest: null,
  };
}
