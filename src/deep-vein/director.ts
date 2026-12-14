import { createRandom } from "../kit/seed";
import { stepsPerSecond } from "../kit/timestep";
import { bodies, extractionTicks, type Archetype } from "./rules";

const wave = (Object.keys(bodies) as Archetype[])
  .flatMap(kind => bodies[kind].waveSlots.map(slot => ({ slot, kind })))
  .sort((a, b) => a.slot - b.slot)
  .map(entry => entry.kind);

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
    spawn: null, spawned: 0, delay: 4 * stepsPerSecond,
  };
}

export function stepDirector(current: Director, pressure: number, extraction: number | null): Director {
  const director: Director = { ...current, spawn: null };
  director.intensity = Math.max(0, Math.min(100, current.intensity - 0.2 + pressure));
  if (director.remaining) director.remaining--;
  const duration = (min: number, max: number) =>
    createRandom(`${current.seed}/${current.phase}/${current.cycle}`).nextInt(min, max) * stepsPerSecond;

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
    : director.phase === "Sustain Peak" ? stepsPerSecond : 4 * stepsPerSecond;
  if (extraction === extractionTicks || --director.delay <= 0) {
    director.spawn = wave[director.spawned++ % wave.length];
    director.delay = interval;
  } else {
    director.delay = Math.min(director.delay, interval);
  }
  return director;
}
