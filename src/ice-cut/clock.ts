import { createStepper, maxFrameSeconds, stepsPerSecond } from "../kit/timestep";
import { advanceRun, createRun, type Input, type Run } from "./simulation";

export function createRunClock(seed: string, start: number, onStep?: (before: Run, after: Run) => void) {
  const samples: { time: number; input: Input }[] = [];
  let lastFrame = start;
  let epoch = start;
  let ticks = 0;
  let tickEnd = start;
  let inputs: Input[] = [];
  let before = createRun(seed);
  let run = before;

  function collectInputs() {
    while (samples.length && samples[0].time < tickEnd) inputs.push(samples.shift()!.input);
  }

  const step = createStepper(dt => {
    // Keep the most recent tick reversible for one tick. A coalesced sample
    // can predate the last animation frame. Publish audio and UI only once.
    if (ticks && samples.length && samples[0].time < tickEnd) {
      collectInputs();
      run = advanceRun(before, dt, inputs);
    }
    if (before !== run) onStep?.(before, run);
    before = run;
    tickEnd = epoch + ++ticks * 1000 / stepsPerSecond;
    inputs = [];
    collectInputs();
    run = advanceRun(before, dt, inputs);
  });

  return (now: number, input?: Input) => {
    if (input) {
      samples.push({ time: now, input });
    } else if (now > lastFrame) {
      // Only a frame spends the stepper's 250 ms budget. Skip the excess
      // wall time in the input timeline as well as in the simulation.
      const elapsed = now - lastFrame;
      epoch += Math.max(0, elapsed - maxFrameSeconds * 1000);
      step(elapsed / 1000);
      lastFrame = now;
    }
    return run;
  };
}
