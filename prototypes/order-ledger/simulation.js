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
const CROP_TYPES = Object.freeze(["Farm", "Orchard"]);
const HOLDING_RULES = {
  Farm: { base: 6, bonus: 4, terrain: "River" },
  Orchard: { base: 5, bonus: 3, targets: CROP_TYPES },
  Quarry: { base: 8, bonus: 5, terrain: "Hill" },
  Mill: { bonus: 0.5, targets: CROP_TYPES },
  Market: { bonus: 0.5 },
  Hearth: { bonus: 0.25 },
};
const HOLDINGS = Object.keys(HOLDING_RULES);
const SEASON_RULES = {
  Spring: {
    cropFactor: 1.5,
    modifier: ({ cropFactor }) => `Farms & Orchards +${(cropFactor - 1) * 100}%.`,
  },
  Summer: {
    tradeFactor: 1.5,
    modifier: ({ tradeFactor }) => `River & Market bonuses +${(tradeFactor - 1) * 100}%.`,
  },
  Autumn: { repeatTended: true, modifier: () => "Tier 2+ Holdings score twice." },
  Winter: {
    dormantCrops: true,
    modifier: ({ dormantCrops }) => dormantCrops
      ? "Dormant: adjacent Hearth, or Mill for Farms."
      : "Frost Cloth keeps crops active.",
  },
};
const SEASONS = Object.keys(SEASON_RULES);
const DRAFT_SIZE = 3;
export const CLEAR_BONUS = 10;

function effectiveSeasonRule(name, effects) {
  const rule = SEASON_RULES[name];
  return {
    ...rule,
    cropFactor: rule.cropFactor ? rule.cropFactor + (effects.spring ?? 0) : 1,
    tradeFactor: rule.tradeFactor ? rule.tradeFactor + (effects.summer ?? 0) : 1,
    dormantCrops: rule.dormantCrops === true && !effects.winterCrops,
  };
}

export function seasonAt(number, charters = []) {
  const name = SEASONS[(number - 1) % SEASONS.length];
  const rule = effectiveSeasonRule(name, charterEffects(charters));
  return {
    number,
    name,
    year: Math.ceil(number / SEASONS.length),
    quota: 30 + (number - 1) * 10,
    modifier: rule.modifier(rule),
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
  const { base = 0, bonus, ...adjacency } = HOLDING_RULES[type];
  return { base: base * tier, bonus: bonus * tier, ...adjacency };
}

function producerYield(plot, neighbors, { tradeFactor, effects }) {
  const { type, tier } = plot.holding;
  const { base, bonus, terrain, targets } = holdingEffect(type, tier);
  switch (type) {
    case "Farm":
      return base + (bonus + (effects.river ?? 0)) * tradeFactor * neighbors.filter((plot) => plot.terrain === terrain).length;
    case "Orchard":
      return base + (bonus + (effects.orchard ?? 0)) * neighbors.filter(({ holding }) => targets.includes(holding?.type)).length;
    case "Quarry":
      return plot.terrain === terrain || neighbors.some((plot) => plot.terrain === terrain)
        ? base + bonus + (effects.quarry ?? 0)
        : base;
    default:
      return null;
  }
}

function isCrop(type) {
  return CROP_TYPES.includes(type);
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

export function calculateHarvest({ valley, season, clearedBrambles = [], charters = [] }) {
  const effects = charterEffects(charters);
  const seasonRule = effectiveSeasonRule(season.name, effects);
  const { tradeFactor, cropFactor } = seasonRule;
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
    const dormant = seasonRule.dormantCrops && isCrop(type) && !neighbors.some(({ holding }) => (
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
        if (!boost) continue;
        const { targets } = HOLDING_RULES[boost.type];
        if (targets && !targets.includes(type)) continue;
        multiplier *= boost.factor;
        boost.applies = true;
        for (const hearth of boost.hearths) multipliers.get(hearth.plotIndex).bonusFactor = hearth.factor;
      }
    }
    producerResults.push({ kind: "Producer", plotIndex, type, tier, base, multiplier, dormant, total: base * multiplier });
  }

  const holdingResults = new Map([...producerResults, ...multipliers.values()].map((result) => [result.plotIndex, result]));
  const cleared = new Map(clearedBrambles.map(({ plotIndex, bonus }) => [plotIndex, bonus]));
  const clearBonus = [...cleared.values()].reduce((sum, bonus) => sum + bonus, 0);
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
    charterDraft: harvest.passed ? dealCharters(run) : [],
  };
}

export function advanceSeason(run, { charterId, replaceSlot } = {}) {
  if (!run.harvest?.passed) return run;

  const charter = run.charterDraft.find(({ id }) => id === charterId);
  if (!charter) return run;

  let charters;
  if (run.charters.length < CHARTER_SLOTS) {
    charters = [...run.charters, charter];
  } else {
    if (!Number.isInteger(replaceSlot) || replaceSlot < 0 || replaceSlot >= CHARTER_SLOTS) return run;
    charters = run.charters.with(replaceSlot, charter);
  }

  const deal = run.deal + 1;
  return {
    ...run,
    deal,
    draftHand: shuffledHoldings(run.seed, deal).slice(0, DRAFT_SIZE),
    season: seasonAt(run.season.number + 1, charters),
    orders: ORDERS_PER_SEASON,
    clearedBrambles: [],
    harvest: null,
    charters,
    charterDraft: [],
  };
}
