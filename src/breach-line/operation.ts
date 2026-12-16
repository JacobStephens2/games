import { isRemix } from "../kit/remix";
import { createRandom } from "../kit/seed";
import { createEncounter, isWon, squadOf, swarmOf, type Encounter } from "./encounter";
import { bonusOf, perkIds, type PerkId } from "./perks";

/** The swarm each Encounter of an Operation faces, in order. */
const swarmSizes = [3, 4, 5];
export const encounterCount = swarmSizes.length;
const draftSize = 3;

export interface Operation {
  seed: string;
  /** Which Encounter is in play, counting from 1. */
  encounterNumber: number;
  /** The Encounter in play. It holds what the Operation carries: Grid Integrity, the squad and its Perks. */
  encounter: Encounter;
  /** The Perk Draft: the Perks on offer once an Encounter is won, until the squad drafts one. */
  offer: PerkId[] | null;
  /** Tallies from the Encounters already won. */
  past: { turnsUsed: number; neutralized: number };
  outcome: "victory" | "defeat" | null;
}

/** How the Run stands: what the result dialog and the Share Card report. */
export interface Scorecard {
  outcome: Operation["outcome"];
  encountersWon: number;
  gridIntegrity: number;
  turnsUsed: number;
  neutralized: number;
  /** Every swarm unit dealt so far, the Encounter in play included. */
  swarmFaced: number;
  perks: PerkId[];
}

// Each Encounter's terrain and each Perk Draft's offers draw from their own stream, so neither depends on how
// the last Encounter was played. The swarm's opening Intents do: it reacts to where the surviving squad deploys.
const encounterSeed = (seed: string, encounterNumber: number) => `${seed}#${encounterNumber}`;
const draftSeed = (seed: string, encounterNumber: number) => `${seed}#draft-${encounterNumber}`;

export function createOperation(seed: string): Operation {
  return {
    seed, encounterNumber: 1, offer: null, outcome: null, past: { turnsUsed: 0, neutralized: 0 },
    encounter: createEncounter(encounterSeed(seed, 1), {
      swarmSize: swarmSizes[0],
      ...(isRemix(seed) ? { gridIntegrity: 3, perks: ["servo-legs", "breaching-bash"] } : {}),
    }),
  };
}

/**
 * The Operation after a command changed its Encounter. A won Encounter opens the Perk Draft, or wins the
 * Operation if it was the last. A lost one loses the Operation.
 */
export function progress(operation: Operation, encounter: Encounter): Operation {
  const next = { ...operation, encounter };
  if (!encounter.outcome) return next;
  if (!isWon(encounter.outcome)) return { ...next, outcome: "defeat" };
  if (operation.encounterNumber === encounterCount) return { ...next, outcome: "victory" };
  const unowned = perkIds.filter(perk => !encounter.perks.includes(perk));
  const shuffled = createRandom(draftSeed(operation.seed, operation.encounterNumber)).shuffle(unowned);
  return { ...next, offer: shuffled.slice(0, draftSize) };
}

export function scorecard({ encounter, encounterNumber, past, outcome }: Operation): Scorecard {
  const won = encounter.outcome !== null && isWon(encounter.outcome);
  return {
    outcome,
    encountersWon: won ? encounterNumber : encounterNumber - 1,
    gridIntegrity: encounter.gridIntegrity,
    turnsUsed: past.turnsUsed + encounter.turn,
    neutralized: past.neutralized + swarmSizes[encounterNumber - 1] - swarmOf(encounter).length,
    swarmFaced: swarmSizes.slice(0, encounterNumber).reduce((total, size) => total + size, 0),
    perks: encounter.perks,
  };
}

/** Drafts one of the Perks on offer and starts the next Encounter with what the squad carries out of this one. */
export function draftPerk(operation: Operation, perk: PerkId): Operation {
  if (!operation.offer?.includes(perk)) throw new RangeError(`${perk} is not on offer`);
  const { turnsUsed, neutralized } = scorecard(operation);
  const encounterNumber = operation.encounterNumber + 1;
  // A Perk that raises full HP patches up the units it is fitted to.
  const patched = bonusOf([perk], "hp");
  return {
    ...operation, encounterNumber, offer: null, past: { turnsUsed, neutralized },
    encounter: createEncounter(encounterSeed(operation.seed, encounterNumber), {
      gridIntegrity: operation.encounter.gridIntegrity,
      swarmSize: swarmSizes[encounterNumber - 1],
      squad: Object.fromEntries(squadOf(operation.encounter).map(unit => [unit.role, unit.hp + patched])),
      perks: [...operation.encounter.perks, perk],
    }),
  };
}
