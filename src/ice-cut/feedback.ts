import { insideIce, type Point } from "./geometry";
import { predatorBonus, type Run } from "./simulation";

export interface Reward { text: string; predator: boolean }
export interface CaptureFeedback { rewards: Reward[]; splashes: Point[]; shatter: Point[] | null }

// Describe what one simulation step captured, for the reward tags and the
// splash and shatter effects. Returns null when the step captured nothing.
export function captureFeedback(before: Run, after: Run): CaptureFeedback | null {
  if (after.pondNumber !== before.pondNumber || after.cleared <= before.cleared) return null;
  const chunk = Number((after.cleared - before.cleared).toFixed(1));
  const caught = after.fishCaught - before.fishCaught;
  const trapped = before.predators.filter(predator => !insideIce(after.ice, predator));
  const rewards: Reward[] = [];
  const fishScore = after.score - before.score - trapped.length * predatorBonus;
  if (caught) rewards.push({ text: `${caught} Golden Fish × ${chunk}%  +${fishScore}`, predator: false });
  if (after.lives > before.lives) rewards.push({ text: "+1 Life", predator: false });
  for (const kind of ["Pike", "Muskie"] as const) {
    const count = trapped.filter(predator => predator.kind === kind).length;
    if (count) rewards.push({ text: `${count} ${kind} trapped  +${count * predatorBonus}`, predator: true });
  }
  return {
    rewards,
    splashes: trapped.map(({ x, y }) => ({ x, y })),
    shatter: after.phase === "playing" ? null : before.ice,
  };
}
