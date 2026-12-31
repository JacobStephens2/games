import { createRandom } from "../kit/seed";
import { stepsPerSecond } from "../kit/timestep";

export type Ore = "iron-ore" | "copper-ore" | "coal";
export type RecipeId = "iron-plate" | "copper-wire" | "circuit" | "power-core";
export type Item = Ore | RecipeId;
/** How many of each Item: a Recipe's inputs, a Contract's quotas, a Processor's stock or the Hub's tally. */
export type ItemCounts = Partial<Record<Item, number>>;
/** Each Item in a count with how many of it there are. */
export const entries = (counts: ItemCounts) => Object.entries(counts) as [Item, number][];
export type Dir = "north" | "east" | "south" | "west";

/** A grid position, counted in tiles from the top-left corner. */
export interface Tile { x: number; y: number }
/** A step between tiles. */
export interface Vector { x: number; y: number }
export interface Vein extends Tile { ore: Ore; amount: number }

export interface GameMap {
  width: number;
  height: number;
  /** Top-left tile of the 2×2 Hub. */
  hub: Tile;
  veins: Vein[];
  /** Tiles nothing can be built on. */
  obstacles: Tile[];
}

export const dirs: readonly Dir[] = ["north", "east", "south", "west"];
export const vectors: Record<Dir, Vector> = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 },
};

export const hubSize = 2;

export function inBounds(grid: { width: number; height: number }, { x, y }: Tile) {
  return x >= 0 && x < grid.width && y >= 0 && y < grid.height;
}

/** One Ore Vein cluster grows in each quadrant, so every Seed surrounds the Hub. */
const clusterOres: readonly Ore[] = ["iron-ore", "iron-ore", "copper-ore", "coal"];

export function generateMap(seed: string): GameMap {
  const random = createRandom(seed);
  const width = 24;
  const height = 16;
  const hub = { x: width / 2 - 1, y: height / 2 - 1 };
  // Keep one clear tile around the Hub so every side can take a Belt.
  const nearHub = ({ x, y }: Tile) =>
    x >= hub.x - 1 && x <= hub.x + hubSize && y >= hub.y - 1 && y <= hub.y + hubSize;

  const veins: Vein[] = [];
  const taken = new Set<number>();
  const quadrants = random.shuffle([[-1, -1], [1, -1], [1, 1], [-1, 1]]);
  clusterOres.forEach((ore, i) => {
    const [side, rise] = quadrants[i];
    const cluster = [{
      x: side < 0 ? random.nextInt(3, 8) : random.nextInt(15, 20),
      y: rise < 0 ? random.nextInt(2, 4) : random.nextInt(11, 13),
    }];
    taken.add(cluster[0].y * width + cluster[0].x);
    const size = random.nextInt(5, 7);
    while (cluster.length < size) {
      const from = random.pick(cluster);
      const step = vectors[random.pick(dirs)];
      const next = { x: from.x + step.x, y: from.y + step.y };
      const index = next.y * width + next.x;
      if (!inBounds({ width, height }, next) || taken.has(index) || nearHub(next)) continue;
      taken.add(index);
      cluster.push(next);
    }
    for (const tile of cluster) veins.push({ ...tile, ore, amount: random.nextInt(48, 80) });
  });

  // Lone Obstacles, off the grid's edge and never touching each other, cannot close a vein off.
  const obstacles: Tile[] = [];
  const count = random.nextInt(6, 10);
  while (obstacles.length < count) {
    const tile = { x: random.nextInt(1, width - 2), y: random.nextInt(1, height - 2) };
    const touching = obstacles.some(other => Math.abs(other.x - tile.x) <= 1 && Math.abs(other.y - tile.y) <= 1);
    if (!taken.has(tile.y * width + tile.x) && !nearHub(tile) && !touching) obstacles.push(tile);
  }
  return { width, height, hub, veins, obstacles };
}

/** A building that pushes Items out. `waited` counts the ticks its Item has been ready with nowhere to go. */
interface Pusher { dir: Dir; waited: number }
interface Extractor extends Pusher { kind: "extractor"; progress: number; output: Item | null }
/** `entered` is the direction the item was travelling when it came onto the Belt. */
interface Belt extends Pusher { kind: "belt"; item: Item | null; progress: number; entered: Dir }
/** `turn` is the side, counted clockwise from its left, that gets the next item. */
interface Splitter extends Pusher { kind: "splitter"; item: Item | null; progress: number; turn: number }
/** `progress` counts work into the current craft, which began when the input was consumed. */
interface Processor extends Pusher {
  kind: "processor";
  recipe: RecipeId;
  stock: ItemCounts;
  crafting: boolean;
  progress: number;
  output: Item | null;
}
/** `fuel` is the Coal waiting in the tank and `burning` the ticks left on the Coal alight. Its `dir` changes nothing. */
interface Beacon { kind: "beacon"; dir: Dir; fuel: number; burning: number }
export type Building = Extractor | Belt | Splitter | Processor | Beacon;
export type BuildingKind = Building["kind"];

/** The selected building and facing. Only a Processor uses the selected Recipe. */
export interface Brush { kind: BuildingKind; dir: Dir; recipe: RecipeId }

type Build = Brush & { action: "place" | "replace" | "refit" };

export interface Run {
  width: number;
  height: number;
  hub: Tile;
  /** Indexed by `y * width + x`, like `buildings`. */
  veins: (Vein | null)[];
  obstacles: boolean[];
  buildings: (Building | null)[];
  contracts: readonly Contract[];
  /** Index into `contracts` of the Contract the Hub is counting toward. */
  contractIndex: number;
  /** The current Contract's start tick, or null while the player plans their first build. */
  contractStart: number | null;
  /** What the Hub has counted toward the current Contract. */
  counted: ItemCounts;
  /** Every Item the Hub has taken this Run, counted or not. */
  delivered: ItemCounts;
  /** Milestones reached while setting up Iron Plate production, even if the line changes later. */
  ironPlateMilestones: { extractorPlaced: boolean; oreReceived: boolean; recipeSet: boolean };
  /** The Hub's latest delivery: what it was, when it landed, and whether it was wasted on a Contract that did not count it. */
  lastDelivery: { item: Item; tick: number; wasted: boolean } | null;
  /** The latest tick a Contract counted an Item, or zero before the first counted delivery. */
  lastCountedDeliveryTick: number;
  /** Fixed steps played since the first build. The clock stops when the Run ends. */
  tick: number;
  /** A Run is lost when a Contract falls due unfilled or the ore left cannot cover the Contracts. */
  status: "running" | "victory" | "timeout" | "exhausted";
  /** Ore the Seed laid in the veins, which the scorecard measures what is left against. */
  oreLaid: number;
  /** Set when ore leaves the Run for good, so the next step checks what is left against the Contracts. */
  oreSpent: boolean;
  /** Tile indices in the sequence buildings step. Cleared whenever the layout changes. */
  stepOrder: number[] | null;
  /** Milestones that cannot be recovered from the current layout alone. */
  tutorial: { rotatedBelt: boolean; demolished: boolean; beltedPlateToHub: boolean } | null;
}

export const extractTicks = stepsPerSecond;
export const beltTicks = 15;

/** Each Recipe is keyed by the Item it crafts. */
export interface Recipe { inputs: ItemCounts; ticks: number }
export const recipes: Record<RecipeId, Recipe> = {
  "iron-plate": { inputs: { "iron-ore": 1 }, ticks: 90 },
  "copper-wire": { inputs: { "copper-ore": 1 }, ticks: 60 },
  circuit: { inputs: { "iron-plate": 1, "copper-wire": 2 }, ticks: 120 },
  "power-core": { inputs: { circuit: 1, "iron-plate": 1, coal: 2 }, ticks: 180 },
};
export const recipeIds = Object.keys(recipes) as RecipeId[];

/** `seconds` is how long the Hub has to fill every quota, counted from when the Contract begins. */
export interface Contract { title: string; quotas: ItemCounts; seconds: number }
export const contracts: readonly Contract[] = [
  { title: "Contract 1", quotas: { "iron-plate": 72 }, seconds: 150 },
  { title: "Contract 2", quotas: { "copper-wire": 36, circuit: 18 }, seconds: 165 },
  { title: "Contract 3", quotas: { "power-core": 18 }, seconds: 165 },
];

export const rushOrders: readonly Contract[] = [
  { title: "Contract 1", quotas: { "iron-plate": 24, "copper-wire": 24 }, seconds: 90 },
  { title: "Contract 2", quotas: { circuit: 12 }, seconds: 90 },
  { title: "Contract 3", quotas: { "power-core": 10 }, seconds: 90 },
];

export const currentContract = (run: Run) => run.contracts[run.contractIndex];
export const contractFilled = (run: Run) =>
  entries(currentContract(run).quotas).every(([item, quota]) => (run.counted[item] ?? 0) >= quota);
/** Ticks until the current Contract falls due. */
export function ticksLeft(run: Run) {
  const elapsed = run.contractStart === null ? 0 : run.tick - run.contractStart;
  return currentContract(run).seconds * stepsPerSecond - elapsed;
}

/**
 * A lit Overclock Beacon multiplies the work rate of every Extractor and Processor within `radius` tiles,
 * diagonals included. It burns one Coal from its tank every `burnTicks`, whether or not they have work.
 */
export const overclock = { radius: 1, multiplier: 2, fuel: "coal" as Item, burnTicks: 4 * stepsPerSecond, tank: 3 };

/** How long the Item at a building's exit has been held up. */
export type Congestion = "clear" | "congested" | "stalled";
/** An Item ready to leave reads as congested, and then as stalled, once it has waited this many ticks. */
const congestedTicks = stepsPerSecond / 2;
const stalledTicks = 4 * stepsPerSecond;

/** A Processor holds this many crafts' worth of each input before it turns more away. */
const stockedCrafts = 2;

export function createRun(map: GameMap, contractSet: readonly Contract[] = contracts): Run {
  const tiles = map.width * map.height;
  const veins: (Vein | null)[] = Array(tiles).fill(null);
  for (const vein of map.veins) veins[vein.y * map.width + vein.x] = { ...vein };
  const obstacles: boolean[] = Array(tiles).fill(false);
  for (const obstacle of map.obstacles) obstacles[obstacle.y * map.width + obstacle.x] = true;
  return {
    width: map.width,
    height: map.height,
    hub: { ...map.hub },
    veins,
    obstacles,
    buildings: Array(tiles).fill(null),
    contracts: contractSet,
    contractIndex: 0,
    contractStart: null,
    counted: {},
    delivered: {},
    ironPlateMilestones: { extractorPlaced: false, oreReceived: false, recipeSet: false },
    lastDelivery: null,
    lastCountedDeliveryTick: 0,
    tick: 0,
    status: "running",
    oreLaid: map.veins.reduce((sum, vein) => sum + vein.amount, 0),
    oreSpent: true,
    stepOrder: null,
    tutorial: null,
  };
}

const tutorialContracts: readonly Contract[] = [
  { title: "Contract 1", quotas: { "iron-plate": 3 }, seconds: Infinity },
];
export const tutorialSeed = "beltline-tutorial";

export function createTutorialRun(): Run {
  const map = generateMap(tutorialSeed);
  // Leave three clear tiles east of the Iron Ore Vein for Belt → Processor → Belt.
  map.veins.push(
    { x: 7, y: 7, ore: "iron-ore", amount: 60 },
    { x: 10, y: 5, ore: "copper-ore", amount: 60 },
    { x: 14, y: 8, ore: "coal", amount: 60 },
  );
  const run = createRun(map, tutorialContracts);
  run.tutorial = { rotatedBelt: false, demolished: false, beltedPlateToHub: false };
  return run;
}

function indexOf(run: Run, tile: Tile) {
  return inBounds(run, tile) ? tile.y * run.width + tile.x : -1;
}

/** The tile at an index into `run.buildings` or `run.veins`. */
export const tileAt = (run: Run, index: number): Tile => ({ x: index % run.width, y: Math.floor(index / run.width) });

function neighbor(run: Run, index: number, dir: Dir) {
  const { x, y } = tileAt(run, index);
  return indexOf(run, { x: x + vectors[dir].x, y: y + vectors[dir].y });
}

export const veinAt = (run: Run, tile: Tile) => run.veins[indexOf(run, tile)] ?? null;
export const buildingAt = (run: Run, tile: Tile) => run.buildings[indexOf(run, tile)] ?? null;
export const isObstacle = (run: Run, tile: Tile) => run.obstacles[indexOf(run, tile)] ?? false;

export function onHub(run: Run, { x, y }: Tile) {
  return x >= run.hub.x && x < run.hub.x + hubSize && y >= run.hub.y && y < run.hub.y + hubSize;
}

/** `dir` after a number of clockwise quarter turns. */
export const turned = (dir: Dir, quarterTurns: number) => dirs[(dirs.indexOf(dir) + quarterTurns) % 4];
export const opposite = (dir: Dir) => turned(dir, 2);

const create = {
  extractor: dir => ({ kind: "extractor", dir, waited: 0, progress: 0, output: null }),
  belt: dir => ({ kind: "belt", dir, waited: 0, item: null, progress: 0, entered: dir }),
  splitter: dir => ({ kind: "splitter", dir, waited: 0, item: null, progress: 0, turn: 0 }),
  processor: (dir, recipe) => ({
    kind: "processor", dir, waited: 0, recipe, stock: {}, crafting: false, progress: 0, output: null,
  }),
  beacon: dir => ({ kind: "beacon", dir, fuel: 0, burning: 0 }),
} satisfies { [Kind in BuildingKind]: (dir: Dir, recipe: RecipeId) => Extract<Building, { kind: Kind }> };

function canPlace(run: Run, kind: BuildingKind, tile: Tile) {
  const index = indexOf(run, tile);
  if (index < 0 || onHub(run, tile) || run.obstacles[index] || run.buildings[index]) return false;
  return kind !== "extractor" || run.veins[index] !== null;
}

/** Installs a new building, recording the Iron Plate setup milestones it fulfils. */
function installBuilding(run: Run, index: number, building: Building) {
  run.buildings[index] = building;
  if (building.kind === "extractor" && run.veins[index]?.ore === "iron-ore") run.ironPlateMilestones.extractorPlaced = true;
  if (building.kind === "processor" && building.recipe === "iron-plate") run.ironPlateMilestones.recipeSet = true;
}

function place(run: Run, tile: Tile, building: Building) {
  installBuilding(run, indexOf(run, tile), building);
  run.contractStart ??= run.tick;
  run.stepOrder = null;
}

/** What a click would build. Replacements and refits face down the existing line. */
export function previewBuild(run: Run, tile: Tile, brush: Brush): Build | null {
  const current = buildingAt(run, tile);
  if (!current) return canPlace(run, brush.kind, tile) ? { ...brush, action: "place" } : null;
  if (current.kind === "belt" && (brush.kind === "processor" || brush.kind === "splitter" || brush.kind === "beacon")) {
    return { ...brush, action: "replace", dir: current.dir };
  }
  if (current.kind === "processor" && brush.kind === "processor" && current.recipe !== brush.recipe) {
    return { ...brush, action: "refit", dir: current.dir };
  }
  return null;
}

/** Decide again at click time: the building under the brush may have changed since hover. */
export function build(run: Run, tile: Tile, brush: Brush) {
  const result = previewBuild(run, tile, brush);
  if (!result) return null;
  if (result.action === "refit") {
    setRecipe(run, tile, result.recipe);
  } else {
    place(run, tile, create[result.kind](result.dir, result.recipe));
    if (result.action === "replace") run.oreSpent = true;
  }
  return result;
}

/** Refits the Processor on a tile for another Recipe. It starts empty, so whatever it held is lost. */
export function setRecipe(run: Run, tile: Tile, recipe: RecipeId) {
  const index = indexOf(run, tile);
  const building = run.buildings[index];
  if (building?.kind !== "processor") return false;
  if (building.recipe === recipe) return true;
  installBuilding(run, index, create.processor(building.dir, recipe));
  run.oreSpent = true;
  return true;
}

export function rotate(run: Run, tile: Tile) {
  const building = buildingAt(run, tile);
  if (!building) return false;
  building.dir = turned(building.dir, 1);
  run.stepOrder = null;
  if (run.tutorial && building.kind === "belt") run.tutorial.rotatedBelt = true;
  return true;
}

export function demolish(run: Run, tile: Tile) {
  const index = indexOf(run, tile);
  if (!run.buildings[index]) return false;
  run.buildings[index] = null;
  run.stepOrder = null;
  run.oreSpent = true;
  if (run.tutorial) run.tutorial.demolished = true;
  return true;
}

/**
 * Lays Belts tile by tile from one drag sample to the next, across first and then down.
 * Each tile the drag leaves turns to face the tile it enters, which is what makes corners.
 * Returns how many new Belts it laid.
 */
export function paintBelt(run: Run, from: Tile, to: Tile) {
  let placed = 0;
  let tile = from;
  while (tile.x !== to.x || tile.y !== to.y) {
    const dir: Dir = tile.x !== to.x ? (to.x > tile.x ? "east" : "west") : to.y > tile.y ? "south" : "north";
    const next = { x: tile.x + vectors[dir].x, y: tile.y + vectors[dir].y };
    for (const laid of [tile, next]) {
      const building = buildingAt(run, laid);
      if (building?.kind === "belt") building.dir = dir;
      else if (canPlace(run, "belt", laid)) {
        place(run, laid, create.belt(dir));
        placed++;
      }
    }
    tile = next;
  }
  run.stepOrder = null;
  return placed;
}

/** The sides a building pushes items out of. A Splitter lists them clockwise from its left. */
export function outputs(building: Building) {
  if (building.kind === "beacon") return [];
  return building.kind === "splitter" ? [3, 0, 1].map(turns => turned(building.dir, turns)) : [building.dir];
}

/** The adjacent building can accept input on this face if it does not push out through it. */
function inputAt(run: Run, index: number, dir: Dir) {
  const building = run.buildings[index];
  return building && !outputs(building).includes(opposite(dir)) ? building : null;
}

export function hasBeltToProcessor(run: Run) {
  return run.buildings.some((building, index) => building?.kind === "belt" &&
    inputAt(run, neighbor(run, index, building.dir), building.dir)?.kind === "processor");
}

/** Downstream buildings step first, so a full run of Belts advances together like a train. */
function computeStepOrder(run: Run) {
  const order: number[] = [];
  const seen = new Set<number>();
  function visit(index: number) {
    const building = run.buildings[index];
    if (!building || seen.has(index)) return;
    seen.add(index);
    for (const dir of outputs(building)) visit(neighbor(run, index, dir));
    order.push(index);
  }
  run.buildings.forEach((_, index) => visit(index));
  return order;
}

function nearLitBeacon(run: Run, { x, y }: Tile) {
  for (let dy = -overclock.radius; dy <= overclock.radius; dy++) {
    for (let dx = -overclock.radius; dx <= overclock.radius; dx++) {
      const building = buildingAt(run, { x: x + dx, y: y + dy });
      if (building?.kind === "beacon" && building.burning > 0) return true;
    }
  }
  return false;
}

/** Whether the tile holds an Extractor or Processor within reach of a lit Overclock Beacon. Nothing else gains from one. */
export function boosted(run: Run, tile: Tile) {
  const kind = buildingAt(run, tile)?.kind;
  return (kind === "extractor" || kind === "processor") && nearLitBeacon(run, tile);
}

/** How much work an Extractor or Processor at an index does in a tick. */
const workRate = (run: Run, index: number) => boosted(run, tileAt(run, index)) ? overclock.multiplier : 1;

export function congestion(building: Building): Congestion {
  if (building.kind === "beacon" || building.waited < congestedTicks) return "clear";
  return building.waited < stalledTicks ? "congested" : "stalled";
}

/** The Hub takes every Item, and counts it only while the current Contract still wants more of it. */
function deliver(run: Run, item: Item) {
  run.delivered[item] = (run.delivered[item] ?? 0) + 1;
  const { quotas } = currentContract(run);
  const counted = run.counted[item] ?? 0;
  const wasted = counted >= (quotas[item] ?? 0);
  run.lastDelivery = { item, tick: run.tick, wasted };
  if (wasted) {
    run.oreSpent = true;
    return;
  }
  run.lastCountedDeliveryTick = run.tick;
  run.counted[item] = counted + 1;
  if (!contractFilled(run)) return;
  if (run.contractIndex === run.contracts.length - 1) {
    // Keep the practice factory running so the player can finish the other steps in any order.
    if (!run.tutorial) run.status = "victory";
    return;
  }
  run.contractIndex++;
  run.contractStart = run.tick;
  run.counted = {};
}

/** Hands an item to whatever lies `dir` of the tile and reports whether it was taken. */
function offer(run: Run, from: number, dir: Dir, item: Item) {
  const to = neighbor(run, from, dir);
  if (to < 0) return false;
  if (onHub(run, tileAt(run, to))) {
    if (run.tutorial && item === "iron-plate" && run.buildings[from]?.kind === "belt") {
      run.tutorial.beltedPlateToHub = true;
    }
    deliver(run, item);
    return true;
  }
  const target = inputAt(run, to, dir);
  if (!target) return false;
  switch (target.kind) {
    case "belt":
      if (target.item) return false;
      Object.assign(target, { item, progress: 0, entered: dir });
      return true;
    case "splitter":
      // A Splitter takes items through its back only.
      if (target.item || target.dir !== dir) return false;
      Object.assign(target, { item, progress: 0 });
      return true;
    case "processor": {
      const needed = recipes[target.recipe].inputs[item];
      const held = target.stock[item] ?? 0;
      if (!needed || held >= needed * stockedCrafts) return false;
      target.stock[item] = held + 1;
      if (item === "iron-ore") run.ironPlateMilestones.oreReceived = true;
      return true;
    }
    case "beacon":
      if (item !== overclock.fuel || target.fuel >= overclock.tank) return false;
      target.fuel++;
      // Coal in the tank will burn, so the Contracts can no longer count on it.
      run.oreSpent = true;
      return true;
    default:
      return false;
  }
}

/** Offers the Item at a building's exit to the tile `dir` of it, and counts the ticks it has been turned away. */
function push(run: Run, from: number, building: Pusher, dir: Dir, item: Item) {
  const taken = offer(run, from, dir, item);
  building.waited = taken ? 0 : building.waited + 1;
  return taken;
}

function stepProcessor(run: Run, index: number, processor: Processor) {
  const recipe = recipes[processor.recipe];
  const inputs = entries(recipe.inputs);
  if (!processor.crafting && inputs.every(([item, count]) => (processor.stock[item] ?? 0) >= count)) {
    for (const [item, count] of inputs) processor.stock[item]! -= count;
    processor.crafting = true;
    processor.progress = 0;
  }
  if (processor.crafting) processor.progress += workRate(run, index);
  if (processor.crafting && processor.progress >= recipe.ticks && !processor.output) {
    processor.crafting = false;
    processor.output = processor.recipe;
  }
  if (processor.output && push(run, index, processor, processor.dir, processor.output)) processor.output = null;
}

type OreCount = Record<Ore, number>;
const noOre = (): OreCount => ({ "iron-ore": 0, "copper-ore": 0, coal: 0 });

function addOre(total: OreCount, ore: OreCount, times: number) {
  for (const kind of Object.keys(ore) as Ore[]) total[kind] += ore[kind] * times;
}

const oreCosts = new Map<Item, OreCount>();
/** The ore that goes into one of an Item, traced back through its Recipe. */
function oreCost(item: Item): OreCount {
  let cost = oreCosts.get(item);
  if (cost) return cost;
  cost = noOre();
  if (item in recipes) {
    for (const [input, count] of entries(recipes[item as RecipeId].inputs)) {
      addOre(cost, oreCost(input), count);
    }
  } else {
    cost[item as Ore] = 1;
  }
  oreCosts.set(item, cost);
  return cost;
}

/** The Items a building holds, each with how many of it. */
export function held(building: Building): [Item, number][] {
  switch (building.kind) {
    case "extractor":
      return building.output ? [[building.output, 1]] : [];
    case "belt":
    case "splitter":
      return building.item ? [[building.item, 1]] : [];
    case "processor": {
      const items = entries(building.stock);
      // A craft under way has consumed its inputs, which are worth the Item they are becoming.
      const crafted = Number(building.crafting) + Number(building.output !== null);
      if (crafted) items.push([building.recipe, crafted]);
      return items;
    }
    case "beacon":
      return [];
  }
}

/** Whether the ore in the veins and in the factory can still fill this Contract and every later one. */
function canFillContracts(run: Run) {
  const needed = noOre();
  run.contracts.slice(run.contractIndex).forEach((contract, ahead) => {
    for (const [item, quota] of entries(contract.quotas)) {
      addOre(needed, oreCost(item), quota - (ahead === 0 ? run.counted[item] ?? 0 : 0));
    }
  });
  const left = noOre();
  for (const vein of run.veins) if (vein) left[vein.ore] += vein.amount;
  for (const building of run.buildings) {
    if (building) for (const [item, count] of held(building)) addOre(left, oreCost(item), count);
  }
  return (Object.keys(needed) as Ore[]).every(ore => left[ore] >= needed[ore]);
}

export function step(run: Run) {
  if (run.status !== "running") return;
  const started = run.contractStart !== null;
  if (started) {
    run.tick++;
    stepBuildings(run);
    if (run.status !== "running") return;
  }
  if (run.oreSpent) {
    run.oreSpent = false;
    if (!run.tutorial && !canFillContracts(run)) run.status = "exhausted";
  }
  if (started && run.status === "running" && ticksLeft(run) <= 0) run.status = "timeout";
}

/** A Run's Scorecard: Contracts cleared, simulated seconds played and the share of the Seed's ore still in the veins. */
export function scorecard(run: Run) {
  const oreLeft = run.veins.reduce((sum, vein) => sum + (vein?.amount ?? 0), 0);
  return {
    cleared: run.status === "victory" ? run.contracts.length : run.contractIndex,
    seconds: run.tick / stepsPerSecond,
    oreLeft: run.oreLaid ? oreLeft / run.oreLaid : 0,
  };
}

function stepBuildings(run: Run) {
  run.stepOrder ??= computeStepOrder(run);
  for (const index of run.stepOrder) {
    if (run.status !== "running") return;
    const building = run.buildings[index]!;
    switch (building.kind) {
      case "extractor": {
        const vein = run.veins[index]!;
        if (!building.output && vein.amount > 0 && (building.progress += workRate(run, index)) >= extractTicks) {
          vein.amount--;
          building.progress = 0;
          building.output = vein.ore;
        }
        if (building.output && push(run, index, building, building.dir, building.output)) building.output = null;
        break;
      }
      case "belt":
        if (!building.item) break;
        if (building.progress < beltTicks) building.progress++;
        if (building.progress >= beltTicks && push(run, index, building, building.dir, building.item)) building.item = null;
        break;
      case "splitter": {
        if (!building.item) break;
        if (building.progress < beltTicks) building.progress++;
        if (building.progress < beltTicks) break;
        const sides = outputs(building);
        for (let i = 0; i < sides.length && building.item; i++) {
          const side = (building.turn + i) % sides.length;
          if (!offer(run, index, sides[side], building.item)) continue;
          building.item = null;
          building.turn = (side + 1) % sides.length;
        }
        building.waited = building.item ? building.waited + 1 : 0;
        break;
      }
      case "processor":
        stepProcessor(run, index, building);
        break;
      case "beacon":
        if (building.burning > 0) building.burning--;
        if (building.burning === 0 && building.fuel > 0) {
          building.fuel--;
          building.burning = overclock.burnTicks;
        }
        break;
    }
  }
}
