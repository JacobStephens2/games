import { createRandom } from "../kit/seed";

export const CHARTER_SLOTS = 4;
/** How many Charters a met Quota offers. */
export const CHARTER_OFFERS = 3;

/** What a Run's active Charters add to the Harvest rules. An absent key adds nothing. */
export interface CharterEffects {
  river?: number;
  orchard?: number;
  quarry?: number;
  mill?: number;
  market?: number;
  hearth?: number;
  clear?: number;
  winterCrops?: boolean;
  tended?: number;
  spring?: number;
  summer?: number;
  meadow?: number;
}

export interface Charter {
  id: string;
  name: string;
  description: string;
  effects: CharterEffects;
}

function defineCharter<Effect extends keyof CharterEffects>(
  id: string,
  name: string,
  effect: Effect,
  value: NonNullable<CharterEffects[Effect]>,
  describe: (value: NonNullable<CharterEffects[Effect]>) => string,
): Charter {
  return { id, name, description: describe(value), effects: { [effect]: value } };
}

export const CHARTERS: readonly Charter[] = [
  defineCharter("river-farms", "River Rights", "river", 2,
    bonus => `Farms gain +${bonus} per adjacent River.`),
  defineCharter("orchard-neighbors", "Orchard Guild", "orchard", 2,
    bonus => `Orchards gain +${bonus} per adjacent Farm or Orchard.`),
  defineCharter("hill-quarries", "Stonemasons", "quarry", 4,
    bonus => `Quarries gain +${bonus} on or beside a Hill.`),
  defineCharter("mill-bonus", "Millwrights", "mill", 0.25,
    bonus => `Mills gain +${bonus}× to Farms & Orchards.`),
  defineCharter("market-bonus", "Trade Route", "market", 0.25,
    bonus => `Markets gain +${bonus}× per adjacent Holding type.`),
  defineCharter("hearth-bonus", "Common Hearth", "hearth", 0.25,
    bonus => `Hearths gain +${bonus}× to neighbors.`),
  defineCharter("clear-bonus", "Land Grant", "clear", 5,
    bonus => `Clear gives +${bonus} extra Harvest.`),
  defineCharter("winter-crops", "Frost Cloth", "winterCrops", true,
    () => "Farms & Orchards stay active in Winter."),
  defineCharter("tended-producers", "Deep Roots", "tended", 4,
    bonus => `Tier 2+ Producers gain +${bonus} base Harvest.`),
  defineCharter("spring-crops", "Early Rains", "spring", 0.5,
    bonus => `Spring crop bonus rises by ${bonus * 100} percentage points.`),
  defineCharter("summer-trade", "Long Summer", "summer", 0.5,
    bonus => `Summer River & Market bonuses rise by ${bonus * 100} percentage points.`),
  defineCharter("meadow-producers", "Homestead", "meadow", 3,
    bonus => `Producers on Meadows gain +${bonus} base Harvest.`),
];

/** Three Charters the Run does not hold yet, the same for a Seed and Season however it was played. */
export function dealCharters(seed: string, seasonNumber: number, active: readonly Charter[]): Charter[] {
  const held = new Set(active.map(({ id }) => id));
  const available = CHARTERS.filter(({ id }) => !held.has(id));
  return createRandom(JSON.stringify([seed, "Charter", seasonNumber])).shuffle(available).slice(0, CHARTER_OFFERS)
    .map(charter => ({ ...charter, effects: { ...charter.effects } }));
}

export function charterEffects(charters: readonly Charter[]): CharterEffects {
  return Object.assign({}, ...charters.map(({ effects }) => effects));
}
