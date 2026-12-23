import { contractFilled, currentContract, hasBeltToProcessor, held, type Run } from "./sim";

const hasCountedDelivery = (run: Run) => Object.keys(run.counted).length > 0 || run.contractIndex > 0;

/** The optional coaching in a first real Run ends as soon as the Hub counts a delivery. */
export const firstRunSteps = [
  {
    label: "Place an Extractor",
    hint: "Pick Extractor (1) and click an Iron Ore Vein, the blue-grey tiles. It mines ore out of the side it faces; R turns it.",
    isComplete: (run: Run) => hasCountedDelivery(run) || run.buildings.some(building => building?.kind === "extractor"),
  },
  {
    label: "Lay a Belt",
    hint: "Pick Belt (2) and drag from the Extractor's face toward the Hub. Raw ore is no use to the Hub yet.",
    isComplete: (run: Run) => hasCountedDelivery(run) || run.buildings.some(building => building?.kind === "belt"),
  },
  {
    label: "Place a Processor",
    hint: "Pick Processor (4) with Iron Plate chosen on the left, and click a Belt in the line. It takes that Belt's place and turns ore into plates.",
    isComplete: (run: Run) => hasCountedDelivery(run) || run.buildings.some(building => building?.kind === "processor"),
  },
  {
    label: "Deliver a Contract Item",
    hint: "Keep the line running into the Hub: each Iron Plate it takes counts toward the Contract.",
    isComplete: hasCountedDelivery,
  },
];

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
