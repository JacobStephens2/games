/** What a Perk adds to the squad's abilities and stats. */
export interface Bonus {
  /** Tiles Shield Bash pushes beyond the first. */
  push: number;
  /** Line Shot damage. */
  shot: number;
  /** Reach of Swap, Pull and Deploy Cover, in tiles. */
  range: number;
  /** Tiles every squad unit moves. */
  move: number;
  /** HP every squad unit has. */
  hp: number;
  /** Deploy Cover charges each Encounter. */
  coverCharges: number;
}

/** The Perk table. A new Perk is a new row: its Bonus is all the Encounter reads. */
export const perks = {
  "breaching-bash": { name: "Breaching Bash", effect: "Shield Bash pushes its target 2 tiles.", bonus: { push: 1 } },
  "armor-plating": { name: "Armor Plating", effect: "Every squad unit gains 1 HP.", bonus: { hp: 1 } },
  "cover-charge": { name: "Cover Charge", effect: "Deploy Cover gets 1 more charge each Encounter.", bonus: { coverCharges: 1 } },
  "extended-range": { name: "Extended Range", effect: "Swap, Pull and Deploy Cover reach 1 tile further.", bonus: { range: 1 } },
  "overcharged-rounds": { name: "Overcharged Rounds", effect: "Line Shot deals 1 more damage.", bonus: { shot: 1 } },
  "servo-legs": { name: "Servo Legs", effect: "Every squad unit moves 1 tile further.", bonus: { move: 1 } },
} as const satisfies Record<string, { name: string; effect: string; bonus: Partial<Bonus> }>;
export type PerkId = keyof typeof perks;
export const perkIds = Object.keys(perks) as PerkId[];
/** Perks by name, as the page and the Share Card list them. */
export const perkNames = (owned: readonly PerkId[]) => owned.map(id => perks[id].name).join(", ");

/** The total a set of Perks adds to one stat. */
export function bonusOf(owned: readonly PerkId[], stat: keyof Bonus): number {
  return owned.reduce((total, id) => total + ((perks[id].bonus as Partial<Bonus>)[stat] ?? 0), 0);
}
