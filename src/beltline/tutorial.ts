import { type Run } from "./sim";

/** Where a new player stands on the way from ore to the first counted Item. */
export type TutorialStep = "extract" | "belt" | "process" | "deliver" | "done";

/** The tutorial's coaching for each step, in the order a first Run meets them. */
export const tutorialText: Record<TutorialStep, string> = {
  extract: "1/4 · Pick Extractor (1) and click an Iron Ore Vein, the blue-grey tiles. It mines ore out of the side it faces; R turns it.",
  belt: "2/4 · Pick Belt (2) and drag from the Extractor's face toward the Hub. Raw ore is no use to the Hub yet.",
  process: "3/4 · Pick Processor (4) with Iron Plate chosen on the left, and click a Belt in the line. It takes that Belt's place and turns ore into plates.",
  deliver: "4/4 · Keep the line running into the Hub: each Iron Plate it takes counts toward the Contract.",
  done: "",
};

/** Reads the step from the factory itself, so it moves on however the player gets there. */
export function tutorialStep(run: Run): TutorialStep {
  if (Object.keys(run.counted).length > 0 || run.contractIndex > 0) return "done";
  const built = run.buildings.filter(building => building !== null);
  if (built.some(building => building.kind === "processor")) return "deliver";
  if (built.some(building => building.kind === "belt")) return "process";
  if (built.some(building => building.kind === "extractor")) return "belt";
  return "extract";
}
