// One stepRun call per Slice Kit tick. All simulation timers count ticks.
export const ticksPerSecond = 60;
export const extractionTicks = 60 * ticksPerSecond;
export const urgentTicks = 10 * ticksPerSecond;
export const eyeHeight = 1.65;
export const maxShield = 50;
export const reloadTicks = 90;
export const weapons = {
  carbine: { name: "Pulse Carbine", capacity: 24, cooldown: 9, damage: 25, pellets: 1, spreadYaw: 0, spreadPitch: 0 },
  scattergun: { name: "Scattergun", capacity: 6, cooldown: 42, damage: 14, pellets: 9, spreadYaw: 0.135, spreadPitch: 0.1 },
};
export type Weapon = keyof typeof weapons;

export const bodies = {
  Runner: { height: 1.7, radius: 0.52, health: 50, armor: 0, speed: 5 },
  Spitter: { height: 2.1, radius: 0.55, health: 70, armor: 0, speed: 3 },
  Charger: { height: 2.3, radius: 0.82, health: 120, armor: 0.4, speed: 3 },
};
