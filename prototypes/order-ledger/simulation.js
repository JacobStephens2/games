import { createRandom } from "../shared/seed.js";
import { CHARTER_SLOTS, charterEffects, dealCharters } from "./charters.js";

export const VALLEY_WIDTH = 5;
export const ORDERS_PER_SEASON = 4;
export const VICTORY_SEASON = 8;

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
const SPRING_CROP_BONUS = 0.5;
const SUMMER_TRADE_BONUS = 0.5;
const SEASON_RULES = {
  Spring: { modifier: `Farms & Orchards +${SPRING_CROP_BONUS * 100}%.`, cropFactor: 1 + SPRING_CROP_BONUS },
  Summer: { modifier: `River & Market bonuses +${SUMMER_TRADE_BONUS * 100}%.`, tradeFactor: 1 + SUMMER_TRADE_BONUS },
  Autumn: { modifier: "Tier 2+ Holdings score twice.", repeatTended: true },
  Winter: { modifier: "Dormant crops need an adjacent Hearth (or Mill for Farms).", dormantCrops: true },
};
const SEASONS = Object.keys(SEASON_RULES);
const DRAFT_SIZE = 3;
export const CLEAR_BONUS = 10;

export function seasonAt(number) {
  const name = SEASONS[(number - 1) % SEASONS.length];
  return {
    number,
    name,
    year: Math.ceil(number / SEASONS.length),
    quota: 30 + (number - 1) * 10,
    modifier: SEASON_RULES[name].modifier,
  };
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
    clearedBrambles: [],
    harvest: null,
    cumulativeHarvest: 0,
    charters: [],
    charterDraft: [],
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
    apply(run, { plotIndex }) {
      const bonus = clearHarvestBonus(run);
      return {
        valley: run.valley.with(plotIndex, { terrain: "Meadow", holding: null }),
        clearBonus: run.clearBonus + bonus,
        clearedBrambles: [...run.clearedBrambles, { plotIndex, bonus }],
      };
    },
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

export function clearHarvestBonus({ charters = [] }) {
  return CLEAR_BONUS + (charterEffects(charters).clear ?? 0);
}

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

function producerYield(plot, neighbors, { tradeFactor, effects }) {
  const { type, tier } = plot.holding;
  const { base, bonus } = holdingEffect(type, tier);
  switch (type) {
    case "Farm":
      return base + (bonus + (effects.river ?? 0)) * tradeFactor * neighbors.filter(({ terrain }) => terrain === "River").length;
    case "Orchard":
      return base + (bonus + (effects.orchard ?? 0)) * neighbors.filter(({ holding }) => isCrop(holding?.type)).length;
    case "Quarry":
      return plot.terrain === "Hill" || neighbors.some(({ terrain }) => terrain === "Hill")
        ? base + bonus + (effects.quarry ?? 0)
        : base;
    default:
      return null;
  }
}

function isCrop(type) {
  return type === "Farm" || type === "Orchard";
}

function scoringTimes({ repeatTended }, tier) {
  return repeatTended && tier >= 2 ? 2 : 1;
}

function multiplierAt(valley, plotIndex, holding, { seasonRule, tradeFactor, effects }) {
  const { type, tier } = holding;
  const neighbors = adjacentPlots(valley, plotIndex);
  let { bonus } = holdingEffect(type, tier);
  bonus += effects[type.toLowerCase()] ?? 0;
  if (type === "Market") {
    const types = neighbors.flatMap(({ holding }) => holding ? [holding.type] : []);
    bonus *= new Set(types).size * tradeFactor;
  }

  // A Hearth scales the adjacent Multiplier's bonus using its own Tier effect.
  const hearths = neighbors.filter(({ holding }) => holding?.type === "Hearth").map(({ plotIndex: hearthIndex, holding: hearth }) => {
    const hearthBonus = holdingEffect("Hearth", hearth.tier).bonus + (effects.hearth ?? 0);
    return { plotIndex: hearthIndex, factor: (1 + hearthBonus) ** scoringTimes(seasonRule, hearth.tier) };
  });
  for (const hearth of hearths) bonus *= hearth.factor;
  return {
    kind: "Multiplier", plotIndex, type, tier,
    factor: (1 + bonus) ** scoringTimes(seasonRule, tier),
    applies: false,
    bonusFactor: null,
    hearths,
  };
}

export function calculateHarvest({ valley, season, clearBonus, clearedBrambles = [], charters = [] }) {
  const seasonRule = SEASON_RULES[season.name];
  const effects = charterEffects(charters);
  const tradeFactor = seasonRule.tradeFactor ? seasonRule.tradeFactor + (effects.summer ?? 0) : 1;
  const cropFactor = seasonRule.cropFactor ? seasonRule.cropFactor + (effects.spring ?? 0) : 1;
  const scoring = { seasonRule, tradeFactor, effects };
  const multipliers = new Map();
  const producerResults = [];
  for (const [plotIndex, { holding }] of valley.entries()) {
    if (holding && !Object.hasOwn(HOLDING_RULES[holding.type], "base")) {
      multipliers.set(plotIndex, multiplierAt(valley, plotIndex, holding, scoring));
    }
  }
  for (const [plotIndex, plot] of valley.entries()) {
    if (!plot.holding || multipliers.has(plotIndex)) continue;

    const neighbors = adjacentPlots(valley, plotIndex);
    const harvest = producerYield(plot, neighbors, scoring);

    const { type, tier } = plot.holding;
    const dormant = seasonRule.dormantCrops === true && !effects.winterCrops && isCrop(type) && !neighbors.some(({ holding }) => (
      holding?.type === "Hearth" || (holding?.type === "Mill" && type === "Farm")
    ));
    const tendedBonus = tier >= 2 ? effects.tended ?? 0 : 0;
    const meadowBonus = plot.terrain === "Meadow" ? effects.meadow ?? 0 : 0;
    const growth = isCrop(type) ? cropFactor : 1;
    const base = dormant ? 0 : (harvest + tendedBonus + meadowBonus) * growth * scoringTimes(seasonRule, tier);
    let multiplier = 1;
    if (!dormant) {
      for (const { plotIndex } of neighbors) {
        const boost = multipliers.get(plotIndex);
        if (!boost || (boost.type === "Mill" && !isCrop(type))) continue;
        multiplier *= boost.factor;
        boost.applies = true;
        for (const hearth of boost.hearths) multipliers.get(hearth.plotIndex).bonusFactor = hearth.factor;
      }
    }
    producerResults.push({ kind: "Producer", plotIndex, type, tier, base, multiplier, dormant, total: base * multiplier });
  }

  const holdingResults = new Map([...producerResults, ...multipliers.values()].map((result) => [result.plotIndex, result]));
  const cleared = new Map(clearedBrambles.map(({ plotIndex, bonus }) => [plotIndex, bonus]));
  const steps = valley.flatMap((_, plotIndex) => {
    const holding = holdingResults.get(plotIndex);
    const clearedHarvest = cleared.get(plotIndex) ?? 0;
    if (!holding && !clearedHarvest) return [];
    return [{
      ...holding, kind: holding?.kind ?? "Clear", plotIndex, clearedHarvest,
      harvest: (holding?.total ?? 0) + clearedHarvest,
    }];
  });
  const total = producerResults.reduce((sum, result) => sum + result.total, clearBonus);
  return { steps, producerResults, clearBonus, total, passed: total >= season.quota };
}

export function endSeason(run) {
  if (run.harvest) return run;
  const harvest = calculateHarvest(run);
  return {
    ...run,
    harvest,
    cumulativeHarvest: run.cumulativeHarvest + harvest.total,
    charterDraft: harvest.passed && run.season.number !== VICTORY_SEASON ? dealCharters(run) : [],
  };
}

export function advanceSeason(run, { charterId, replaceSlot } = {}) {
  if (!run.harvest?.passed) return run;

  let charters = run.charters;
  if (run.season.number !== VICTORY_SEASON) {
    const charter = run.charterDraft.find(({ id }) => id === charterId);
    if (!charter) return run;
    if (charters.length < CHARTER_SLOTS) {
      charters = [...charters, charter];
    } else {
      if (!Number.isInteger(replaceSlot) || replaceSlot < 0 || replaceSlot >= CHARTER_SLOTS) return run;
      charters = charters.with(replaceSlot, charter);
    }
  }

  const deal = run.deal + 1;
  return {
    ...run,
    deal,
    draftHand: shuffledHoldings(run.seed, deal).slice(0, DRAFT_SIZE),
    season: seasonAt(run.season.number + 1),
    orders: ORDERS_PER_SEASON,
    clearBonus: 0,
    clearedBrambles: [],
    harvest: null,
    charters,
    charterDraft: [],
  };
}
