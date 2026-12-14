import { createRandom } from "../kit/seed";
import { extractionTicks, ticksPerSecond } from "./rules";

export type Archetype = "Runner" | "Spitter" | "Charger";
const wave: Archetype[] = ["Runner", "Spitter", "Runner", "Charger"];

interface Director {
  seed: string;
  phase: "Build Up" | "Sustain Peak" | "Peak Fade" | "Relax";
  remaining: number;
  intensity: number;
  cycle: number;
  spawned: number;
  delay: number;
  spawn: Archetype | null;
}

export function createDirector(seed: string): Director {
  return {
    seed, phase: "Build Up", remaining: 0, intensity: 0, cycle: 0,
    spawn: null, spawned: 0, delay: 4 * ticksPerSecond,
  };
}

export function stepDirector(current: Director, pressure: number, extraction: number | null): Director {
  const director: Director = { ...current, spawn: null };
  director.intensity = Math.max(0, Math.min(100, current.intensity - 0.2 + pressure));
  if (director.remaining) director.remaining--;
  const duration = (min: number, max: number) =>
    createRandom(`${current.seed}/${current.phase}/${current.cycle}`).nextInt(min, max) * ticksPerSecond;

  switch (current.phase) {
    case "Build Up":
      if (director.intensity >= 75) {
        director.phase = "Sustain Peak";
        director.remaining = duration(3, 5);
      }
      break;
    case "Sustain Peak":
      if (!director.remaining) director.phase = "Peak Fade";
      break;
    case "Peak Fade":
      if (director.intensity <= 20) {
        director.phase = "Relax";
        director.remaining = duration(30, 45);
      }
      break;
    case "Relax":
      if (!director.remaining) {
        director.phase = "Build Up";
        director.cycle++;
      }
  }
  const chasing = extraction !== null;
  if (!chasing && (director.phase === "Peak Fade" || director.phase === "Relax")) return director;
  const interval = chasing ? Math.round(32 + extraction / 40)
    : director.phase === "Sustain Peak" ? ticksPerSecond : 4 * ticksPerSecond;
  if (extraction === extractionTicks || --director.delay <= 0) {
    director.spawn = wave[director.spawned++ % wave.length];
    director.delay = interval;
  } else {
    director.delay = Math.min(director.delay, interval);
  }
  return director;
}
