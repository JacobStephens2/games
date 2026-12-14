import {
  abilityTargets, forecastIntents, isWon, moveUnit, reachableTiles, squadOf, squadRoles, swarmOf, useAbility,
} from "../../src/breach-line/encounter.ts";

const squadNames = Object.values(squadRoles).map(role => role.name);
const hpOf = units => units.reduce((total, unit) => total + unit.hp, 0);

/** How good a board is for the squad once the Intents now showing have resolved. */
function worth(encounter) {
  if (encounter.outcome) return isWon(encounter.outcome) ? 1e4 : -1e4;
  let value = encounter.gridIntegrity * 14
    + hpOf(squadOf(encounter)) * 3 + squadOf(encounter).length * 6
    - hpOf(swarmOf(encounter)) * 2 - swarmOf(encounter).length * 5;
  for (const event of forecastIntents(encounter).flatMap(intent => intent.events)) {
    if (event.type === "hit" && event.target === "Relay Node") value -= 14;
    else if (event.type === "hit" && squadNames.includes(event.target)) value -= event.amount * 3;
    else if (event.type === "hit" && event.target !== "Cover") value += event.amount * 2;
    else if (event.type === "down") value += squadNames.includes(event.unit) ? -6 : 5;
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
  for (const role of Object.keys(squadRoles)) {
    if (encounter.outcome) break;
    const command = bestCommand(encounter, role);
    if (!command.role) continue;
    commands.push(command);
    encounter = command.after;
  }
  return { commands, encounter };
}
