import { createRandom } from "../shared/seed.js";

export const VALLEY_WIDTH = 5;
export const ORDERS_PER_SEASON = 4;

const TERRAIN = [
  ...Array(12).fill("Meadow"),
  ...Array(5).fill("River"),
  ...Array(4).fill("Hill"),
  ...Array(4).fill("Brambles"),
];
const HOLDING_RULES = {
  Farm: { base: 6, bonus: 4 },
  Orchard: { base: 5, bonus: 3 },
  Quarry: { base: 8, bonus: 5 },
  Mill: { bonus: 0.5 },
  Market: { bonus: 0.5 },
  Hearth: { bonus: 0.25 },
};
const HOLDINGS = Object.keys(HOLDING_RULES);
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

const ORDER_RULES = {
  Build: {
    allowed: (plot, run, order) => plot?.holding === null && (plot.terrain === "Meadow" || plot.terrain === "Hill")
      && run.draftHand.includes(order.holding),
    apply(run, { plotIndex, holding }) {
      const plot = run.valley[plotIndex];
      const deal = run.deal + 1;
      const replacement = shuffledHoldings(run.seed, deal).find((type) => !run.draftHand.includes(type));
      return {
        deal,
        draftHand: run.draftHand.map((type) => type === holding ? replacement : type),
        valley: run.valley.with(plotIndex, { ...plot, holding: { type: holding, tier: 1 } }),
      };
    },
  },
  Tend: {
    allowed: (plot) => Boolean(plot?.holding && plot.holding.tier < 3),
    apply(run, { plotIndex }) {
      const plot = run.valley[plotIndex];
      const holding = { ...plot.holding, tier: plot.holding.tier + 1 };
      return { valley: run.valley.with(plotIndex, { ...plot, holding }) };
    },
  },
  Clear: {
    allowed: (plot) => plot?.terrain === "Brambles",
    apply: (run, { plotIndex }) => ({
      valley: run.valley.with(plotIndex, { terrain: "Meadow", holding: null }),
      clearBonus: run.clearBonus + CLEAR_BONUS,
    }),
  },
  Redraw: {
    allowed: () => true,
    apply(run) {
      const deal = run.deal + 1;
      return {
        deal,
        draftHand: shuffledHoldings(run.seed, deal).filter((type) => !run.draftHand.includes(type)),
      };
    },
  },
};

export function canApplyOrder(run, order) {
  if (run.harvest || run.orders === 0 || !Object.hasOwn(ORDER_RULES, order.type)) return false;
  const plot = Number.isInteger(order.plotIndex) ? run.valley[order.plotIndex] : undefined;
  return ORDER_RULES[order.type].allowed(plot, run, order);
}

export function applyOrder(run, order) {
  if (!canApplyOrder(run, order)) return run;
  const changes = ORDER_RULES[order.type].apply(run, order);
  const next = { ...run, ...changes, orders: run.orders - 1 };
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

export function holdingEffect(type, tier = 1) {
  const { base = 0, bonus } = HOLDING_RULES[type];
  return { base: base * tier, bonus: bonus * tier };
}

function producerYield(plot, neighbors) {
  const { type, tier } = plot.holding;
  const { base, bonus } = holdingEffect(type, tier);
  switch (type) {
    case "Farm":
      return base + bonus * neighbors.filter(({ terrain }) => terrain === "River").length;
    case "Orchard":
      return base + bonus * neighbors.filter(({ holding }) => isCrop(holding?.type)).length;
    case "Quarry":
      return plot.terrain === "Hill" || neighbors.some(({ terrain }) => terrain === "Hill") ? base + bonus : base;
    default:
      return null;
  }
}

function isCrop(type) {
  return type === "Farm" || type === "Orchard";
}

function multiplierFor(valley, { plotIndex, holding }, producer) {
  if (!holding || Object.hasOwn(HOLDING_RULES[holding.type], "base")) return 1;
  const { type, tier } = holding;
  if (type === "Mill" && !isCrop(producer)) return 1;

  const neighbors = adjacentPlots(valley, plotIndex);
  let { bonus } = holdingEffect(type, tier);
  if (type === "Market") {
    const types = neighbors.flatMap(({ holding }) => holding ? [holding.type] : []);
    bonus *= new Set(types).size;
  }

  // A Hearth scales the adjacent Multiplier's bonus using its own Tier effect.
  // Adjacent Hearths use their own Tier effects without compounding this step.
  for (const neighbor of neighbors) {
    if (neighbor.holding?.type === "Hearth") {
      bonus *= 1 + holdingEffect("Hearth", neighbor.holding.tier).bonus;
    }
  }
  return 1 + bonus;
}

export function calculateHarvest({ valley, season, clearBonus }) {
  const producerResults = [];
  for (const [plotIndex, plot] of valley.entries()) {
    if (!plot.holding) continue;

    const neighbors = adjacentPlots(valley, plotIndex);
    const harvest = producerYield(plot, neighbors);
    if (harvest === null) continue;

    const { type, tier } = plot.holding;
    const dormant = season.name === "Winter" && isCrop(type) && !neighbors.some(({ holding }) => (
      holding?.type === "Hearth" || (holding?.type === "Mill" && type === "Farm")
    ));
    const base = dormant ? 0 : harvest;
    const multiplier = neighbors.reduce((factor, neighbor) => factor * multiplierFor(valley, neighbor, type), 1);
    producerResults.push({ plotIndex, type, tier, base, multiplier, dormant, total: base * multiplier });
  }

  const total = producerResults.reduce((sum, result) => sum + result.total, clearBonus);
  return { producerResults, clearBonus, total, passed: total >= season.quota };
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
