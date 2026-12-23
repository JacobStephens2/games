import { contractFilled, currentContract, hasBeltToProcessor, held, type Run } from "./sim";

export const practiceSteps = [
  {
    label: "Place an Extractor on Iron Ore (1)",
    hint: "Place an east-facing Extractor on the Iron Ore Vein west of the Hub.",
    isComplete: (run: Run) => run.buildings.some((building, index) =>
      building?.kind === "extractor" && run.veins[index]?.ore === "iron-ore"),
  },
  {
    label: "Belt to a Processor (2, 4)",
    hint: "Lay a Belt east from the Extractor, then place a Processor with one tile to spare before the Hub.",
    isComplete: hasBeltToProcessor,
  },
  {
    label: "Choose the Iron Plate Recipe",
    hint: "Choose Iron Plate in Recipes and click the Processor to apply it.",
    isComplete: (run: Run) => run.buildings.some(building =>
      building?.kind === "processor" && building.recipe === "iron-plate"),
  },
  {
    label: "Belt Iron Plates to the Hub",
    hint: "Put a Belt between the Processor and the Hub. If the Processor touches the Hub, rebuild it one tile back.",
    isComplete: (run: Run) => run.tutorial?.beltedPlateToHub === true,
  },
  {
    label: "Rotate a Belt with R",
    hint: "Place a spare Belt away from the working line. Point at it and press R.",
    isComplete: (run: Run) => run.tutorial?.rotatedBelt === true,
  },
  {
    label: "Demolish a building with right-click",
    hint: "Right-click the spare Belt to demolish it.",
    isComplete: (run: Run) => run.tutorial?.demolished === true,
  },
  {
    label: "Fill the first Contract",
    hint: "Let the line run until the Hub counts every Iron Plate the Contract asks for.",
    isComplete: contractFilled,
  },
];

export const firstRunSteps = [
  { label: "Extractor on Iron Ore", isComplete: (run: Run) => run.ironPlateMilestones.extractorPlaced },
  { label: "Belt it to a Processor", isComplete: (run: Run) => run.ironPlateMilestones.oreReceived },
  { label: "Processor on Iron Plate", isComplete: (run: Run) => run.ironPlateMilestones.recipeSet },
  { label: "Belt plates to the Hub", isComplete: (run: Run) => (run.delivered["iron-plate"] ?? 0) > 0 },
];

/** Where a new player stands on the way from ore to the first counted Item. */
export type TutorialStep = "extract" | "belt" | "process" | "feed" | "deliver" | "done";

/** The tutorial's coaching for each step, in the order a first Run meets them. */
export const tutorialText: Record<TutorialStep, string> = {
  extract: "1/4 · Pick Extractor (1) and click an Iron Ore Vein, the blue-grey tiles. It mines ore out of the side it faces; R turns it.",
  belt: "2/4 · Pick Belt (2) and drag from the Extractor's face toward the Hub. Raw ore is no use to the Hub yet.",
  process: "3/4 · Pick Processor (4) with the Iron Plate Recipe, and click a Belt in the line. It takes that Belt's place and turns ore into plates.",
  feed: "2/4 · Lay Belts from the Extractor's output to the Iron Plate Processor. R turns a building to face its output.",
  deliver: "4/4 · Keep the line running into the Hub: each Iron Plate it takes counts toward the Contract.",
  done: "",
};

/** Reads the step from the factory itself, so it moves on however the player gets there. */
export function tutorialStep(run: Run): TutorialStep {
  if (Object.keys(run.counted).length > 0 || run.contractIndex > 0) return "done";
  const extractingIron = run.buildings.some((building, index) =>
    building?.kind === "extractor" && run.veins[index]?.ore === "iron-ore");
  if (!extractingIron) return "extract";
  let hasPlateProcessor = false;
  for (const building of run.buildings) {
    if (building?.kind !== "processor" || building.recipe !== "iron-plate") continue;
    if (building.stock["iron-ore"] || building.crafting || building.output) return "deliver";
    hasPlateProcessor = true;
  }
  if (hasPlateProcessor) return "feed";
  return run.buildings.some(building => building?.kind === "belt") ? "process" : "belt";
}

/** Even a perfect delivery line can run dry before the first deadline. Count its stock in transit too. */
export function expansionHint(run: Run): string {
  if (run.contractIndex || run.status !== "running" || !run.counted["iron-plate"]) return "";
  const quotas = currentContract(run).quotas;
  if (quotas["copper-wire"] && !run.counted["copper-wire"]) return "Iron is flowing. Run Copper Ore through a Copper Wire Processor to the Hub.";
  let plates = run.counted["iron-plate"];
  for (const [index, building] of run.buildings.entries()) {
    if (!building) continue;
    const vein = run.veins[index];
    if (building.kind === "extractor" && vein?.ore === "iron-ore") plates += vein.amount;
    for (const [item, count] of held(building)) {
      if (item === "iron-ore" || item === "iron-plate") plates += count;
    }
  }
  const short = (quotas["iron-plate"] ?? 0) - plates;
  if (short <= 0) return "";
  return `Short by ${short} ${short === 1 ? "plate" : "plates"}. Start a second line from another Iron Ore Vein.`;
}
