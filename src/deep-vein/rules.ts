// One stepRun call per Slice Kit tick. All simulation timers count ticks.
export const ticksPerSecond = 60;
export const extractionTicks = 60 * ticksPerSecond;
export const urgentTicks = 10 * ticksPerSecond;
export const eyeHeight = 1.65;
export const maxShield = 50;
export const reloadTicks = 90;
export const weapons = {
  carbine: { name: "Pulse Carbine", capacity: 24, cooldown: 9 },
  scattergun: { name: "Scattergun", capacity: 6, cooldown: 42 },
};
export type Weapon = keyof typeof weapons;

export const bodies = {
  Runner: { height: 1.7, radius: 0.52, health: 50, armor: 0 },
  Spitter: { height: 2.1, radius: 0.55, health: 70, armor: 0 },
  Charger: { height: 2.3, radius: 0.82, health: 120, armor: 0.4 },
};
