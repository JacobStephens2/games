import { FIXED_DT } from "./rules";
import { createSkirmish, stepSkirmish } from "./simulation";

/**
 * Advance a Skirmish by whole fixed ticks, one `stepSkirmish` call per tick.
 * Multi-second test advances use this form so `state.events` holds only the
 * last tick's events, matching production stepping in `main.ts`.
 */
export function advanceSeconds(state: ReturnType<typeof createSkirmish>, seconds: number) {
  const ticks = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < ticks; i++) stepSkirmish(state, FIXED_DT);
}
