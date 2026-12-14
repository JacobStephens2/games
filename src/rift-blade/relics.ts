import type { Point, Run } from "./simulation";

const blinkBaseRadius = 20;
const blinkRadiusPerStack = 20;
const recallBaseRadius = 45;
const recallRadiusPerStack = 25;
const cuttingRadiusPerStack = 6;

type Bonus = "extraBlades" | "extraReach" | "blinkRadius" | "frostSlow";

type RelicDefinition = Partial<Record<Bonus, (stacks: number) => number>> & {
  description: string;
  color: string;
  path: string;
  onRoundStart?(run: Run, stacks: number): void;
  onDashTick?(run: Run, from: Point, stacks: number): void;
  onFirstRecall?(run: Run, blade: Point, stacks: number): void;
};

// The Seed shuffles these names in declaration order.
export const relicDetails = {
  "Multi-Blade": {
    extraBlades: stacks => stacks,
    description: "Throw one extra blade in a fan.",
    color: "#f9a2ff",
    path: "M0 2h9v2h3v6h-2V6H7V4H0zM0 7h6v2h2v6H6v-4H4V9H0zM12 0h4v6h-2V2h-2z",
  },
  "Blink-to-Blade": {
    blinkRadius: stacks => blinkBaseRadius + blinkRadiusPerStack * stacks,
    description: "Dash to your blade. Each stack widens the landing strike.",
    color: "#99f8d5",
    path: "M0 3h4v2h2v2h2v2H6v2H4v2H0l5-5zM12 0l1 6 3 2-3 2-1 6-1-6-3-2 3-2z",
  },
  "Frost Trail": {
    frostSlow: stacks => stacks,
    onDashTick(run, from) {
      run.frost = { from: run.frost?.from ?? from, to: run.player };
    },
    description: "Dash leaves a slowing trail until recharged. Stacks slow rivals further.",
    color: "#80eaff",
    path: "M7 0h2v3l3-2v2L9 6v1h2l3-3v3h2v2h-2v3l-3-3H9v1l3 3v2l-3-2v3H7v-3l-3 2v-2l3-3V9H5l-3 3V9H0V7h2V4l3 3h2V6L4 3V1l3 2z",
  },
  "Explosive Recall": {
    onFirstRecall(run, blade, stacks) {
      run.blasts.push({ at: blade, radius: recallBaseRadius + recallRadiusPerStack * stacks });
    },
    description: "Each blade explodes on first recall. Stacks widen the blast.",
    color: "#ffb080",
    path: "M8 0l2 5 5-3-3 5 4 2-5 1 3 5-6-3-3 4v-5l-5 2 4-5-4-3 6 1zM7 7v3h3V7z",
  },
  "Guard Shield": {
    onRoundStart(run, stacks) {
      run.shields += stacks;
    },
    description: "Block one extra rival blade each round.",
    color: "#ffe387",
    path: "M1 3h4V2h2V1h2v1h2v1h4v7h-2v2h-2v2H9v1H7v-1H5v-2H3v-2H1zM8 4v9l5-5V5z",
  },
  "Giant Blade": {
    extraReach: stacks => cuttingRadiusPerStack * stacks,
    description: "Widen the cutting edge of every blade you throw.",
    color: "#ff9ad5",
    path: "M0 1h11v2h3v3h2v10h-2v-3h-2v-3H9V8H6V6H3V4H0zM0 10h5v2H0zM3 14h4v2H3z",
  },
} satisfies Record<string, RelicDefinition>;

export type Relic = keyof typeof relicDetails;
export const relics = Object.keys(relicDetails) as Relic[];

export function forEachRelic(run: Run, apply: (relic: RelicDefinition, stacks: number) => void) {
  for (const name of relics) {
    const stacks = run.relics[name];
    if (stacks) apply(relicDetails[name], stacks);
  }
}

export function relicBonus(run: Run, bonus: Bonus) {
  let total = 0;
  forEachRelic(run, (relic, stacks) => {
    total += relic[bonus]?.(stacks) ?? 0;
  });
  return total;
}
