import { createRandom } from "../shared/seed.js";

export const CHARTER_SLOTS = 4;

function defineCharter(id, name, effect, value, describe) {
  return { id, name, description: describe(value), effects: { [effect]: value } };
}

const CHARTERS = [
  defineCharter("river-farms", "River Rights", "river", 2,
    (bonus) => `Farms gain +${bonus} per adjacent River.`),
  defineCharter("orchard-neighbors", "Orchard Guild", "orchard", 2,
    (bonus) => `Orchards gain +${bonus} per adjacent Farm or Orchard.`),
  defineCharter("hill-quarries", "Stonemasons", "quarry", 4,
    (bonus) => `Quarries gain +${bonus} on or beside a Hill.`),
  defineCharter("mill-bonus", "Millwrights", "mill", 0.25,
    (bonus) => `Mills gain +${bonus}× to Farms & Orchards.`),
  defineCharter("market-bonus", "Trade Route", "market", 0.25,
    (bonus) => `Markets gain +${bonus}× per adjacent Holding type.`),
  defineCharter("hearth-bonus", "Common Hearth", "hearth", 0.25,
    (bonus) => `Hearths gain +${bonus}× to neighbors.`),
  defineCharter("clear-bonus", "Land Grant", "clear", 5,
    (bonus) => `Clear gives +${bonus} extra Harvest.`),
  defineCharter("winter-crops", "Frost Cloth", "winterCrops", true,
    () => "Farms & Orchards stay active in Winter."),
  defineCharter("tended-producers", "Deep Roots", "tended", 4,
    (bonus) => `Tier 2+ Producers gain +${bonus} base Harvest.`),
  defineCharter("spring-crops", "Early Rains", "spring", 0.5,
    (bonus) => `Spring crop bonus rises by ${bonus * 100} percentage points.`),
  defineCharter("summer-trade", "Long Summer", "summer", 0.5,
    (bonus) => `Summer River & Market bonuses rise by ${bonus * 100} percentage points.`),
  defineCharter("meadow-producers", "Homestead", "meadow", 3,
    (bonus) => `Producers on Meadows gain +${bonus} base Harvest.`),
];

export function dealCharters({ seed, season, charters }) {
  const active = new Set(charters.map(({ id }) => id));
  const available = CHARTERS.filter(({ id }) => !active.has(id));
  return createRandom(JSON.stringify([seed, "Charter", season.number])).shuffle(available).slice(0, 3)
    .map(({ effects, ...charter }) => ({ ...charter, effects: { ...effects } }));
}

export function charterEffects(charters) {
  return Object.assign({}, ...charters.map(({ effects }) => effects));
}
