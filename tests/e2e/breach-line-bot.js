import {
  abilityTargets, forecastIntents, isWon, moveUnit, reachableTiles, squadOf, squadRoleIds, squadRoles, swarmOf, useAbility,
} from "../../src/breach-line/encounter.ts";

const squadNames = Object.values(squadRoles).map(role => role.name);
const hpOf = units => units.reduce((total, unit) => total + unit.hp, 0);

// What the bot weighs. Grid Integrity outranks the squad, and the squad outranks hurting the swarm.
const gridWeight = 14;
const squadHpWeight = 3;
const squadUnitWeight = 6;
const swarmHpWeight = 2;
const swarmUnitWeight = 5;
/** An Encounter already decided outweighs any board still in play. */
const decided = 1e4;

/** How good a board is for the squad once the Intents now showing have resolved. */
function worth(encounter) {
  if (encounter.outcome) return isWon(encounter.outcome) ? decided : -decided;
  let value = encounter.gridIntegrity * gridWeight
    + hpOf(squadOf(encounter)) * squadHpWeight + squadOf(encounter).length * squadUnitWeight
    - hpOf(swarmOf(encounter)) * swarmHpWeight - swarmOf(encounter).length * swarmUnitWeight;
  for (const event of forecastIntents(encounter).flatMap(intent => intent.events)) {
    if (event.type === "hit" && event.target === "Relay Node") value -= gridWeight;
    else if (event.type === "hit" && squadNames.includes(event.target)) value -= event.amount * squadHpWeight;
    else if (event.type === "hit" && event.target !== "Cover") value += event.amount * swarmHpWeight;
    else if (event.type === "down") value += squadNames.includes(event.unit) ? -squadUnitWeight : swarmUnitWeight;
  }
  return value;
}

/**
 * One squad unit's best move and ability on this board, judged greedily: each unit in turn takes the
 * option that leaves the best board, without looking ahead to the units after it.
 */
function bestCommand(encounter, role) {
  let best = { value: worth(encounter), after: encounter };
  for (const stop of [null, ...reachableTiles(encounter, role)]) {
    const moved = stop ? moveUnit(encounter, role, stop) : encounter;
    const options = [{ stop, after: moved }];
    for (const ability of moved.outcome ? [] : squadRoles[role].abilities) {
      for (const target of abilityTargets(moved, role, ability)) {
        options.push({ stop, ability, target, after: useAbility(moved, role, ability, target) });
      }
    }
    for (const option of options) {
      const value = worth(option.after);
      if (value > best.value) best = { ...option, role, value };
    }
  }
  return best;
}

/** The commands a greedy squad gives this turn, in order, and the Encounter they leave before End Turn. */
export function planTurn(encounter) {
  const commands = [];
  for (const role of squadRoleIds) {
    if (encounter.outcome) break;
    const command = bestCommand(encounter, role);
    if (!command.role) continue;
    commands.push(command);
    encounter = command.after;
  }
  return { commands, encounter };
}
