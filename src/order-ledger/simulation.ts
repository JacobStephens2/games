import { isRemix } from "../kit/remix";
import { createRandom } from "../kit/seed";
import { CHARTER_SLOTS, charterEffects, dealCharters, type Charter, type CharterEffects } from "./charters";

export const VALLEY_WIDTH = 5;
export const ORDERS_PER_SEASON = 4;
export const VICTORY_SEASON = 8;
export const CLEAR_BONUS = 10;
export const DRAFT_HAND_SIZE = 3;
const MAX_TIER = 3;

export type Terrain = "Meadow" | "River" | "Hill" | "Brambles";
export type ProducerType = "Farm" | "Orchard" | "Quarry";
export type MultiplierType = "Mill" | "Market" | "Hearth";
export type HoldingType = ProducerType | MultiplierType;
export type SeasonName = "Spring" | "Summer" | "Autumn" | "Winter";
export type Outcome = "Victory" | "Quota met" | "Quota missed";

export interface Holding {
  type: HoldingType;
  tier: number;
}

export interface Plot {
  terrain: Terrain;
  holding: Holding | null;
}

export interface Season {
  number: number;
  name: SeasonName;
  year: number;
  quota: number;
  /** The Season's rule as the player reads it, after the active Charters change it. */
  modifier: string;
}

export type Order =
  | { type: "Build"; plotIndex: number; holding: HoldingType }
  | { type: "Tend"; plotIndex: number }
  | { type: "Clear"; plotIndex: number }
  | { type: "Redraw" };

export interface ProducerResult {
  kind: "Producer";
  plotIndex: number;
  type: ProducerType;
  tier: number;
  base: number;
  multiplier: number;
  dormant: boolean;
  total: number;
}

interface HearthBoost {
  plotIndex: number;
  factor: number;
}

export interface MultiplierResult {
  kind: "Multiplier";
  plotIndex: number;
  type: MultiplierType;
  tier: number;
  factor: number;
  /** Whether an adjacent Producer took this Multiplier's factor. */
  applies: boolean;
  /** For a Hearth, how far it scaled an adjacent Multiplier that applied. */
  bonusFactor: number | null;
  hearths: HearthBoost[];
}

/** One Plot's turn in the Harvest Cascade, with the Harvest it adds to the running total. */
export type CascadeStep = (ProducerResult | MultiplierResult | { kind: "Clear"; plotIndex: number }) & {
  clearedHarvest: number;
  harvest: number;
};

export interface Harvest {
  steps: CascadeStep[];
  producerResults: ProducerResult[];
  clearBonus: number;
  total: number;
  passed: boolean;
}

export interface Run {
  seed: string;
  valley: readonly Plot[];
  draftHand: readonly HoldingType[];
  /** How many Draft Hands the Run has dealt, so each deal draws its own stream of the Seed. */
  deal: number;
  season: Season;
  orders: number;
  clearedBrambles: readonly { plotIndex: number; bonus: number }[];
  harvest: Harvest | null;
  cumulativeHarvest: number;
  charters: readonly Charter[];
  charterDraft: readonly Charter[];
}

interface ProducerRule {
  base: number;
  bonus: number;
  /** The terrain whose neighbors earn the bonus. */
  terrain?: Terrain;
  /** The neighboring Holding types that earn the bonus. */
  targets?: readonly HoldingType[];
}

interface MultiplierRule {
  base?: never;
  terrain?: never;
  bonus: number;
  /** The Producers it boosts. A Multiplier without any boosts every Producer. */
  targets?: readonly ProducerType[];
  /** The Charter effect that raises its bonus. */
  charter: "mill" | "market" | "hearth";
}

const repeat = <T>(value: T, count: number): T[] => Array.from({ length: count }, () => value);
const replaceAt = <T>(items: readonly T[], index: number, item: T) => items.map((kept, at) => at === index ? item : kept);

const TERRAIN: readonly Terrain[] = [
  ...repeat<Terrain>("Meadow", 12),
  ...repeat<Terrain>("River", 5),
  ...repeat<Terrain>("Hill", 4),
  ...repeat<Terrain>("Brambles", 4),
];
const CROP_TYPES: readonly ProducerType[] = ["Farm", "Orchard"];
const PRODUCER_RULES: Record<ProducerType, ProducerRule> = {
  Farm: { base: 6, bonus: 4, terrain: "River" },
  Orchard: { base: 5, bonus: 3, targets: CROP_TYPES },
  Quarry: { base: 8, bonus: 5, terrain: "Hill" },
};
const MULTIPLIER_RULES: Record<MultiplierType, MultiplierRule> = {
  Mill: { bonus: 0.5, targets: CROP_TYPES, charter: "mill" },
  Market: { bonus: 0.5, charter: "market" },
  Hearth: { bonus: 0.25, charter: "hearth" },
};
// The Seed shuffles this list for every Draft Hand, so its order is part of every shared Seed.
const HOLDINGS = [...Object.keys(PRODUCER_RULES), ...Object.keys(MULTIPLIER_RULES)] as HoldingType[];
export const isProducer = (type: HoldingType): type is ProducerType => Object.hasOwn(PRODUCER_RULES, type);
const SEASONS: readonly SeasonName[] = ["Spring", "Summer", "Autumn", "Winter"];

interface SeasonRule {
  cropFactor: number;
  tradeFactor: number;
  repeatTended: boolean;
  dormantCrops: boolean;
  modifier: string;
}

function seasonRule(name: SeasonName, effects: CharterEffects): SeasonRule {
  const plain = { cropFactor: 1, tradeFactor: 1, repeatTended: false, dormantCrops: false };
  switch (name) {
    case "Spring": {
      const cropFactor = 1.5 + (effects.spring ?? 0);
      return { ...plain, cropFactor, modifier: `Farms & Orchards +${(cropFactor - 1) * 100}%.` };
    }
    case "Summer": {
      const tradeFactor = 1.5 + (effects.summer ?? 0);
      return { ...plain, tradeFactor, modifier: `River & Market bonuses +${(tradeFactor - 1) * 100}%.` };
    }
    case "Autumn":
      return { ...plain, repeatTended: true, modifier: "Tier 2+ Holdings score twice." };
    case "Winter": {
      const dormantCrops = !effects.winterCrops;
      const modifier = dormantCrops ? "Dormant: adjacent Hearth, or Mill for Farms." : "Frost Cloth keeps crops active.";
      return { ...plain, dormantCrops, modifier };
    }
  }
}

/**
 * Harvests multiply as Holdings combine, so Quotas multiply too: 30, 50, 100, 170, 310, 570, 1020, 1840.
 * A straight climb let one kind of Producer win every Run. balance.test.ts holds the win rates.
 */
const quotaAt = (number: number) => Math.round(3 * 1.8 ** (number - 1)) * 10;

export function seasonAt(number: number, charters: readonly Charter[] = []): Season {
  const name = SEASONS[(number - 1) % SEASONS.length];
  return {
    number,
    name,
    year: Math.ceil(number / SEASONS.length),
    quota: quotaAt(number),
    modifier: seasonRule(name, charterEffects(charters)).modifier,
  };
}

function shuffledHoldings(seed: string, deal: number) {
  return createRandom(JSON.stringify([seed, "Draft Hand", deal])).shuffle(HOLDINGS);
}

export function startRun(seed: string): Run {
  const deck = shuffledHoldings(seed, 0);
  const draftHand = deck.slice(0, DRAFT_HAND_SIZE);
  // Every opening needs something the player can score with before adding multipliers.
  if (!draftHand.some(isProducer)) draftHand[DRAFT_HAND_SIZE - 1] = deck.find(isProducer)!;
  return {
    seed,
    valley: createRandom(seed).shuffle(TERRAIN).map(terrain => ({ terrain, holding: null })),
    draftHand,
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

export function clearHarvestBonus({ charters }: Pick<Run, "charters">) {
  return CLEAR_BONUS + (charterEffects(charters).clear ?? 0);
}

export function canApplyOrder(run: Run, order: Order): boolean {
  if (run.harvest || run.orders === 0) return false;
  if (order.type === "Redraw") return true;
  const plot = run.valley[order.plotIndex];
  if (!plot) return false;
  switch (order.type) {
    case "Build":
      return plot.holding === null && (plot.terrain === "Meadow" || plot.terrain === "Hill")
        && run.draftHand.includes(order.holding);
    case "Tend":
      return plot.holding !== null && plot.holding.tier < MAX_TIER;
    case "Clear":
      return plot.terrain === "Brambles";
  }
}

function orderChanges(run: Run, order: Order): Partial<Run> {
  const deal = run.deal + 1;
  switch (order.type) {
    case "Build": {
      // The built Holding leaves the Draft Hand for the next one the Seed deals.
      const replacement = shuffledHoldings(run.seed, deal).find(type => !run.draftHand.includes(type))!;
      const plot = run.valley[order.plotIndex];
      const fertile = isRemix(run.seed) && run.clearedBrambles.some(clear => clear.plotIndex === order.plotIndex);
      return {
        deal,
        draftHand: run.draftHand.map(type => type === order.holding ? replacement : type),
        valley: replaceAt(run.valley, order.plotIndex, { ...plot, holding: { type: order.holding, tier: fertile ? 2 : 1 } }),
      };
    }
    case "Tend": {
      const plot = run.valley[order.plotIndex];
      const holding = { ...plot.holding!, tier: plot.holding!.tier + 1 };
      return { valley: replaceAt(run.valley, order.plotIndex, { ...plot, holding }) };
    }
    case "Clear":
      return {
        valley: replaceAt(run.valley, order.plotIndex, { terrain: "Meadow", holding: null }),
        clearedBrambles: [...run.clearedBrambles, { plotIndex: order.plotIndex, bonus: clearHarvestBonus(run) }],
      };
    case "Redraw":
      return { deal, draftHand: shuffledHoldings(run.seed, deal).filter(type => !run.draftHand.includes(type)) };
  }
}

export function freeClear(run: Run) {
  return isRemix(run.seed) && run.clearedBrambles.length === 0;
}

/** A refused Order returns the same Run. Spending the last Order closes the Season. */
export function applyOrder(run: Run, order: Order): Run {
  if (!canApplyOrder(run, order)) return run;
  const cost = order.type === "Clear" && freeClear(run) ? 0 : 1;
  const next = { ...run, ...orderChanges(run, order), orders: run.orders - cost };
  return next.orders === 0 ? endSeason(next) : next;
}

type Neighbor = Plot & { plotIndex: number };

function adjacentPlots(valley: readonly Plot[], index: number): Neighbor[] {
  const column = index % VALLEY_WIDTH;
  const neighbors = [];
  if (index >= VALLEY_WIDTH) neighbors.push(index - VALLEY_WIDTH);
  if (column > 0) neighbors.push(index - 1);
  if (column < VALLEY_WIDTH - 1) neighbors.push(index + 1);
  if (index < valley.length - VALLEY_WIDTH) neighbors.push(index + VALLEY_WIDTH);
  return neighbors.map(plotIndex => ({ ...valley[plotIndex], plotIndex }));
}

/** A Holding's base Harvest and adjacency bonus at a Tier, before Seasons and Charters. */
export function holdingEffect(type: HoldingType, tier = 1) {
  const rule: ProducerRule | MultiplierRule = isProducer(type) ? PRODUCER_RULES[type] : MULTIPLIER_RULES[type];
  const targets: readonly HoldingType[] = rule.targets ?? [];
  return { base: (rule.base ?? 0) * tier, bonus: rule.bonus * tier, terrain: rule.terrain ?? null, targets };
}

/** What a Harvest reads besides the Valley: the Season's rule and the active Charters' effects. */
interface HarvestTerms {
  rule: SeasonRule;
  effects: CharterEffects;
}

function producerYield(type: ProducerType, tier: number, ground: Terrain, neighbors: Neighbor[], { rule, effects }: HarvestTerms) {
  const { base, bonus, terrain, targets } = holdingEffect(type, tier);
  switch (type) {
    case "Farm":
      return base + (bonus + (effects.river ?? 0)) * rule.tradeFactor
        * neighbors.filter(neighbor => neighbor.terrain === terrain).length;
    case "Orchard":
      return base + (bonus + (effects.orchard ?? 0))
        * neighbors.filter(({ holding }) => holding && targets.includes(holding.type)).length;
    case "Quarry":
      return ground === terrain || neighbors.some(neighbor => neighbor.terrain === terrain)
        ? base + bonus + (effects.quarry ?? 0)
        : base;
  }
}

const isCrop = (type: ProducerType) => CROP_TYPES.includes(type);
/** Autumn harvests a tended Holding twice. */
const harvestTimes = ({ repeatTended }: SeasonRule, tier: number) => repeatTended && tier >= 2 ? 2 : 1;

function multiplierAt(valley: readonly Plot[], plotIndex: number, type: MultiplierType, tier: number, terms: HarvestTerms): MultiplierResult {
  const { rule, effects } = terms;
  const neighbors = adjacentPlots(valley, plotIndex);
  let bonus = holdingEffect(type, tier).bonus + (effects[MULTIPLIER_RULES[type].charter] ?? 0);
  if (type === "Market") {
    const types = neighbors.flatMap(({ holding }) => holding ? [holding.type] : []);
    bonus *= new Set(types).size * rule.tradeFactor;
  }

  // A Hearth scales the adjacent Multiplier's bonus using its own Tier effect.
  const hearths = neighbors.flatMap(({ plotIndex: hearthIndex, holding: hearth }) => {
    if (hearth?.type !== "Hearth") return [];
    const hearthBonus = holdingEffect("Hearth", hearth.tier).bonus + (effects.hearth ?? 0);
    return [{ plotIndex: hearthIndex, factor: (1 + hearthBonus) ** harvestTimes(rule, hearth.tier) }];
  });
  for (const hearth of hearths) bonus *= hearth.factor;
  return {
    kind: "Multiplier", plotIndex, type, tier,
    factor: (1 + bonus) ** harvestTimes(rule, tier),
    applies: false,
    bonusFactor: null,
    hearths,
  };
}

export function calculateHarvest({ valley, season, clearedBrambles, charters }: Pick<Run, "valley" | "season" | "clearedBrambles" | "charters">): Harvest {
  const effects = charterEffects(charters);
  const rule = seasonRule(season.name, effects);
  const terms = { rule, effects };
  const multipliers = new Map<number, MultiplierResult>();
  const producerResults: ProducerResult[] = [];
  for (const [plotIndex, { holding }] of valley.entries()) {
    if (!holding) continue;
    const { type, tier } = holding;
    if (!isProducer(type)) multipliers.set(plotIndex, multiplierAt(valley, plotIndex, type, tier, terms));
  }
  for (const [plotIndex, plot] of valley.entries()) {
    if (!plot.holding) continue;
    const { type, tier } = plot.holding;
    if (!isProducer(type)) continue;

    const neighbors = adjacentPlots(valley, plotIndex);
    const dormant = rule.dormantCrops && isCrop(type) && !neighbors.some(neighbor => (
      neighbor.holding?.type === "Hearth" || (neighbor.holding?.type === "Mill" && type === "Farm")
    ));
    const tendedBonus = tier >= 2 ? effects.tended ?? 0 : 0;
    const meadowBonus = plot.terrain === "Meadow" ? effects.meadow ?? 0 : 0;
    const growth = isCrop(type) ? rule.cropFactor : 1;
    const base = dormant
      ? 0
      : (producerYield(type, tier, plot.terrain, neighbors, terms) + tendedBonus + meadowBonus) * growth * harvestTimes(rule, tier);
    let multiplier = 1;
    if (!dormant) {
      for (const neighbor of neighbors) {
        const boost = multipliers.get(neighbor.plotIndex);
        if (!boost) continue;
        const { targets } = MULTIPLIER_RULES[boost.type];
        if (targets && !targets.includes(type)) continue;
        multiplier *= boost.factor;
        boost.applies = true;
        for (const hearth of boost.hearths) multipliers.get(hearth.plotIndex)!.bonusFactor = hearth.factor;
      }
    }
    producerResults.push({ kind: "Producer", plotIndex, type, tier, base, multiplier, dormant, total: base * multiplier });
  }

  const holdingResults = new Map([...producerResults, ...multipliers.values()].map(result => [result.plotIndex, result]));
  const cleared = new Map(clearedBrambles.map(({ plotIndex, bonus }) => [plotIndex, bonus]));
  const clearBonus = [...cleared.values()].reduce((sum, bonus) => sum + bonus, 0);
  const steps = valley.flatMap((_, plotIndex): CascadeStep[] => {
    const result = holdingResults.get(plotIndex);
    const clearedHarvest = cleared.get(plotIndex) ?? 0;
    if (!result) return clearedHarvest ? [{ kind: "Clear", plotIndex, clearedHarvest, harvest: clearedHarvest }] : [];
    const yielded = result.kind === "Producer" ? result.total : 0;
    return [{ ...result, clearedHarvest, harvest: yielded + clearedHarvest }];
  });
  const total = producerResults.reduce((sum, result) => sum + result.total, clearBonus);
  return { steps, producerResults, clearBonus, total, passed: total >= season.quota };
}

/** Seals the Season's Harvest. A met Quota deals the Charter Draft that opens the next Season. */
export function endSeason(run: Run): Run {
  if (run.harvest) return run;
  const harvest = calculateHarvest(run);
  return {
    ...run,
    harvest,
    cumulativeHarvest: run.cumulativeHarvest + harvest.total,
    charterDraft: harvest.passed ? dealCharters(run.seed, run.season.number, run.charters) : [],
  };
}

/** How the sealed Season ended, or null while Orders remain. Victory is the eighth Quota met. */
export function outcomeOf({ harvest, season }: Pick<Run, "harvest" | "season">): Outcome | null {
  if (!harvest) return null;
  if (!harvest.passed) return "Quota missed";
  return season.number === VICTORY_SEASON ? "Victory" : "Quota met";
}

/** Drafts an offered Charter and opens the next Season. A full set needs the slot to replace. */
export function advanceSeason(run: Run, { charterId, replaceSlot }: { charterId?: string; replaceSlot?: number } = {}): Run {
  if (!run.harvest?.passed) return run;

  const charter = run.charterDraft.find(({ id }) => id === charterId);
  if (!charter) return run;

  let charters: readonly Charter[];
  if (run.charters.length < CHARTER_SLOTS) {
    charters = [...run.charters, charter];
  } else {
    if (replaceSlot === undefined || !Number.isInteger(replaceSlot) || replaceSlot < 0 || replaceSlot >= CHARTER_SLOTS) return run;
    charters = replaceAt(run.charters, replaceSlot, charter);
  }

  const deal = run.deal + 1;
  return {
    ...run,
    deal,
    draftHand: shuffledHoldings(run.seed, deal).slice(0, DRAFT_HAND_SIZE),
    season: seasonAt(run.season.number + 1, charters),
    orders: ORDERS_PER_SEASON,
    clearedBrambles: [],
    harvest: null,
    charters,
    charterDraft: [],
  };
}
