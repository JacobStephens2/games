/** Fixed simulation steps in a second. A Genre Slice counts its ticks against this. */
export const stepsPerSecond = 60;
const maxFrameSeconds = 0.25;

export function createStepper(step: (dt: number) => void) {
  let pending = 0;
  return (elapsedSeconds: number) => {
    if (!(elapsedSeconds > 0)) return;
    pending += Math.min(elapsedSeconds, maxFrameSeconds) * stepsPerSecond;
    // Allow for roundoff when fractional ticks add up to just below a whole tick.
    const ticks = Math.floor(pending + 1e-10);
    pending -= ticks;
    for (let i = 0; i < ticks; i++) step(1 / stepsPerSecond);
  };
}
