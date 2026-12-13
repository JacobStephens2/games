import { createRandom } from "../shared/seed.js";

export const CHARTER_SLOTS = 4;

const SPRING_BONUS = 0.5;
const SUMMER_BONUS = 0.5;

const CHARTERS = [
  { id: "river-farms", name: "River Rights", description: "Farms gain +2 per adjacent River.", effects: { river: 2 } },
  { id: "orchard-neighbors", name: "Orchard Guild", description: "Orchards gain +2 per adjacent Farm or Orchard.", effects: { orchard: 2 } },
  { id: "hill-quarries", name: "Stonemasons", description: "Quarries gain +4 on or beside a Hill.", effects: { quarry: 4 } },
  { id: "mill-bonus", name: "Millwrights", description: "Mills gain +0.25× to Farms & Orchards.", effects: { mill: 0.25 } },
  { id: "market-bonus", name: "Trade Route", description: "Markets gain +0.25× per adjacent Holding type.", effects: { market: 0.25 } },
  { id: "hearth-bonus", name: "Common Hearth", description: "Hearths gain +0.25× to neighbors.", effects: { hearth: 0.25 } },
  { id: "clear-bonus", name: "Land Grant", description: "Clear gives +5 extra Harvest.", effects: { clear: 5 } },
  { id: "winter-crops", name: "Frost Cloth", description: "Farms & Orchards stay active in Winter.", effects: { winterCrops: true } },
  { id: "tended-producers", name: "Deep Roots", description: "Tier 2+ Producers gain +4 base Harvest.", effects: { tended: 4 } },
  { id: "spring-crops", name: "Early Rains", description: `Spring crop bonus rises by ${SPRING_BONUS * 100} percentage points.`, effects: { spring: SPRING_BONUS } },
  { id: "summer-trade", name: "Long Summer", description: `Summer River & Market bonuses rise by ${SUMMER_BONUS * 100} percentage points.`, effects: { summer: SUMMER_BONUS } },
  { id: "meadow-producers", name: "Homestead", description: "Producers on Meadows gain +3 base Harvest.", effects: { meadow: 3 } },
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
