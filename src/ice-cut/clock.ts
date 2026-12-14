import { createStepper } from "../kit/timestep";
import { advanceRun, createRun, type Input, type Run } from "./simulation";

// Drain elapsed ticks before enqueuing each sample. Otherwise a long frame
// can apply an entire drag before the predator has even reached its start.
export function createRunClock(seed: string, start: number, onStep?: (before: Run, after: Run) => void) {
  let run = createRun(seed);
  let last = start;
  const pending: Input[] = [];
  const step = createStepper(dt => {
    const before = run;
    run = advanceRun(run, dt, pending);
    pending.length = 0;
    if (before !== run) onStep?.(before, run);
  });
  return (now: number, input?: Input) => {
    if (now > last) {
      step((now - last) / 1000);
      last = now;
    }
    if (input) pending.push(input);
    return run;
  };
}
