import { nameOf, squadOf, type Encounter, type SquadRole, type UnitName } from "./encounter";

/** What a command would do to one of the player's own squad units. */
export interface FriendlyHarm {
  role: SquadRole;
  unit: UnitName;
  /** HP the unit would lose. A unit neutralized loses all it had. */
  amount: number;
  down: boolean;
}

/**
 * The Friendly Fire in a command: every squad unit the command would hurt or neutralize, however it
 * comes about. A shot or Bash into an ally, a Bump from a unit shoved into one, a push or Pull into a
 * pit or fire, a Swap onto fire and a move into fire all count. Commands are pure, so `after` is the
 * command's own preview.
 */
export function friendlyHarm(before: Encounter, after: Encounter): FriendlyHarm[] {
  return squadOf(before).flatMap(unit => {
    const left = squadOf(after).find(each => each.id === unit.id)?.hp ?? 0;
    const amount = unit.hp - left;
    return amount > 0 ? [{ role: unit.id, unit: nameOf(unit), amount, down: left === 0 }] : [];
  });
}

/** The confirmation's question, such as "This hits your Vanguard for 2. Confirm?" */
export function friendlyFireQuestion(harm: FriendlyHarm[]) {
  const parts = harm.map(({ unit, amount, down }) =>
    down ? `neutralizes your ${unit}` : `hits your ${unit} for ${amount}`);
  const listed = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  return `This ${listed}. Confirm?`;
}
