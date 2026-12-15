import type { Holding, HoldingType, Plot, Run } from "./simulation";

export type PlotOverrides = Record<number, Partial<Plot>>;

/** A Holding to spread into a Plot override. */
export const holding = (type: HoldingType, tier = 1): { holding: Holding } => ({ holding: { type, tier } });

/** The Run on an empty all-Meadow Valley, with the given Plots overridden. */
export function onMeadows(run: Run, plots: PlotOverrides): Run {
  return { ...run, valley: run.valley.map((_, index): Plot => ({ terrain: "Meadow", holding: null, ...plots[index] })) };
}

/** The indexes of a Run's Plots of one terrain, in Valley order. */
export function plotsOf(run: Run, terrain: Plot["terrain"]) {
  return run.valley.flatMap((plot, index) => plot.terrain === terrain ? [index] : []);
}
