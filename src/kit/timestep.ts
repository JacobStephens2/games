/** Fixed simulation steps in a second. A Genre Slice counts its ticks against this. */
export const stepsPerSecond = 60;
/** Longest frame the stepper counts, so a background tab does not replay minutes at once. */
export const maxFrameSeconds = 0.25;

/**
 * Turns wall-clock frames into fixed steps. `speed` runs the simulation faster than real time,
 * such as a 2× toggle; it multiplies after the frame clamp, so a slow frame keeps the speed-up.
 */
export function createStepper(step: (dt: number) => void) {
  let pending = 0;
  return (elapsedSeconds: number, speed = 1) => {
    if (!(elapsedSeconds > 0)) return;
    pending += Math.min(elapsedSeconds, maxFrameSeconds) * stepsPerSecond * speed;
    // Allow for roundoff when fractional ticks add up to just below a whole tick.
    const ticks = Math.floor(pending + 1e-10);
    pending -= ticks;
    for (let i = 0; i < ticks; i++) step(1 / stepsPerSecond);
  };
}
