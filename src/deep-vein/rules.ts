// One stepRun call per Slice Kit tick. All simulation timers count ticks.
import { stepsPerSecond as ticksPerSecond } from "../kit/timestep";

export { ticksPerSecond };
export const extractionTicks = 60 * ticksPerSecond;
export const urgentTicks = 10 * ticksPerSecond;
export const eyeHeight = 1.65;
export const maxHealth = 100;
export const maxShield = 50;
export const reloadTicks = 90;

// Table order sets the starting weapon, number keys and wheel order.
export const weapons = {
  carbine: {
    name: "Pulse Carbine", capacity: 24, cooldown: 9, damage: 25, pellets: 1, spreadYaw: 0, spreadPitch: 0,
    reservePickup: 8, sound: { frequency: 145, seconds: 0.09, accentFrequency: 610 },
  },
  scattergun: {
    name: "Scattergun", capacity: 6, cooldown: 42, damage: 14, pellets: 9, spreadYaw: 0.135, spreadPitch: 0.1,
    reservePickup: 2, sound: { frequency: 75, seconds: 0.18, accentFrequency: 190 },
  },
};
export type Weapon = keyof typeof weapons;
export const weaponOrder = Object.keys(weapons) as Weapon[];

interface Attack {
  range: number;
  damage: number;
  cooldown: number;
}

export interface Charge extends Attack {
  windup: number;
  speed: number;
  reach: number;
}

export interface Body {
  height: number;
  radius: number;
  health: number;
  armor: number;
  speed: number;
  waveSlots: number[];
  melee: Attack;
  acid?: Attack & { speed: number };
  charge?: Charge;
}

const bite = { range: 1.6, damage: 12, cooldown: 60 };
export const bodies = {
  Runner: {
    height: 1.7, radius: 0.52, health: 50, armor: 0, speed: 5, waveSlots: [0, 2], melee: bite,
  },
  Spitter: {
    height: 2.1, radius: 0.55, health: 70, armor: 0, speed: 3, waveSlots: [1], melee: bite,
    acid: { range: 12, damage: 10, speed: 8, cooldown: 135 },
  },
  Charger: {
    height: 2.3, radius: 0.82, health: 120, armor: 0.4, speed: 3, waveSlots: [3], melee: bite,
    charge: { range: 10, damage: 28, windup: 40, speed: 14, reach: 1.5, cooldown: 105 },
  },
} satisfies Record<string, Body>;
export type Archetype = keyof typeof bodies;
